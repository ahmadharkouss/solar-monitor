"""Energy accounting: integrate 5-minute power samples into kWh per source.

Each sample stands for the time until the next one (same rule as the grid
intervals): if the next sample is more than ``max_gap_s`` away, it covers one
nominal period only. Sign convention: ``batt_w`` + charging, - discharging.

The splits are estimates from snapshots, not metered values:

* House energy is counted only off-grid (with the grid on, the house runs on
  its own line and the inverter's load is ~0).
* Off-grid, the battery's share of the house load is its DC output times the
  inverter efficiency (capped at the load); solar supplies the rest.
* Battery charging on grid: whatever the panels can't explain came from the grid.
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from dataclasses import asdict, dataclass

from .grid import NOMINAL_STEP_S
from .models import Reading


@dataclass
class EnergyTotals:
    house_kwh: float = 0.0             # delivered to the house while off-grid
    house_from_battery_kwh: float = 0.0
    house_from_solar_kwh: float = 0.0
    charged_kwh: float = 0.0           # into the battery (DC)
    charged_from_solar_kwh: float = 0.0
    charged_from_grid_kwh: float = 0.0
    discharged_kwh: float = 0.0        # out of the battery (DC)

    def to_dict(self) -> dict[str, float]:
        return {k: round(v, 3) for k, v in asdict(self).items()}


def battery_w(r: Reading) -> float | None:
    if r.batt_w is not None:
        return r.batt_w
    if r.batt_v is not None and r.batt_a is not None:
        return r.batt_v * r.batt_a
    return None


def spans(readings: Sequence[Reading], start: int, end: int, max_gap_s: int,
          step_s: int = NOMINAL_STEP_S) -> Iterator[tuple[Reading, int]]:
    """(reading, seconds it stands for inside [start, end))."""
    rs = sorted(readings, key=lambda r: r.ts)
    for i, r in enumerate(rs):
        nxt = rs[i + 1].ts if i + 1 < len(rs) else None
        span_end = nxt if nxt is not None and nxt - r.ts <= max_gap_s else r.ts + step_s
        s, e = max(r.ts, start), min(span_end, end)
        if e > s:
            yield r, e - s


def energy_totals(readings: Sequence[Reading], start: int, end: int, max_gap_s: int,
                  inverter_efficiency: float) -> EnergyTotals:
    t = EnergyTotals()
    for r, dt in spans(readings, start, end, max_gap_s):
        h = dt / 3.6e6  # W·s -> kWh
        bw = battery_w(r)
        pv = max(0.0, r.pv_w or 0.0)
        if bw is not None and bw > 0:
            t.charged_kwh += bw * h
            from_grid = max(0.0, bw - pv) if r.mode == "grid" else 0.0
            t.charged_from_grid_kwh += from_grid * h
            t.charged_from_solar_kwh += (bw - from_grid) * h
        elif bw is not None and bw < 0:
            t.discharged_kwh += -bw * h
        if r.mode == "off_grid" and r.load_w is not None:
            load = max(0.0, r.load_w)
            from_batt = min(load, max(0.0, -(bw or 0.0)) * inverter_efficiency)
            t.house_kwh += load * h
            t.house_from_battery_kwh += from_batt * h
            t.house_from_solar_kwh += (load - from_batt) * h
    return t
