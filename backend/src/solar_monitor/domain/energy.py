"""Energy accounting: integrate 5-minute power samples into kWh per source.

Each sample stands for the time until the next one (same rule as the grid
intervals): if the next sample is more than ``max_gap_s`` away, it covers one
nominal period only. Sign convention: ``batt_w`` + charging, - discharging.

The splits are estimates from snapshots, not metered values. The inverter's
output load is the house whenever the house is on the inverter:

* Grid off: solar feeds the house first: solar straight to the house is the solar
  power not going into the battery, capped at the load. The battery covers the rest
  (so with no sun, the house is 100 % battery).
* Grid on: the automatic switch keeps the house on the inverter, which runs it on
  solar first; the grid covers the rest of the house. Solar left over charges the
  battery, and the grid adds whatever the panels can't explain.
* Motor (generator) on: the house moves to the motor's own line, so the inverter's
  load is ~0; the motor charges the battery the same way the grid does.
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from dataclasses import asdict, dataclass
from datetime import datetime
from statistics import median

from .grid import NOMINAL_STEP_S, supply_of
from .models import Reading


@dataclass
class EnergyTotals:
    solar_kwh: float = 0.0             # panel output over the readings (same span as the splits)
    house_kwh: float = 0.0             # delivered to the house during cuts (grid off)
    house_from_battery_kwh: float = 0.0
    house_from_solar_kwh: float = 0.0
    # while the grid or the motor is on (whatever runs through the inverter)
    house_ac_kwh: float = 0.0
    house_ac_from_solar_kwh: float = 0.0
    house_from_grid_kwh: float = 0.0
    house_from_motor_kwh: float = 0.0
    charged_kwh: float = 0.0           # into the battery (DC)
    charged_from_solar_kwh: float = 0.0
    charged_from_grid_kwh: float = 0.0
    charged_from_motor_kwh: float = 0.0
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
                  motor_min_hz: float | None = None) -> EnergyTotals:
    t = EnergyTotals()
    for r, dt in spans(readings, start, end, max_gap_s):
        h = dt / 3.6e6  # W·s -> kWh
        bw = battery_w(r)
        pv = max(0.0, r.pv_w or 0.0)
        load = max(0.0, r.load_w or 0.0)
        charge = max(0.0, bw or 0.0)
        t.solar_kwh += pv * h
        if bw is not None and bw < 0:
            t.discharged_kwh += -bw * h
        t.charged_kwh += charge * h
        if r.mode == "grid":
            # Solar runs the house first, then charges the battery; the AC input does the rest.
            pv_house = min(load, pv)
            pv_batt = min(charge, pv - pv_house)
            ac_house, ac_batt = load - pv_house, charge - pv_batt
            t.house_ac_kwh += load * h
            t.house_ac_from_solar_kwh += pv_house * h
            t.charged_from_solar_kwh += pv_batt * h
            if supply_of(r, motor_min_hz) == "motor":
                t.house_from_motor_kwh += ac_house * h
                t.charged_from_motor_kwh += ac_batt * h
            else:
                t.house_from_grid_kwh += ac_house * h
                t.charged_from_grid_kwh += ac_batt * h
        else:
            t.charged_from_solar_kwh += charge * h
            if r.mode == "off_grid" and r.load_w is not None:
                from_solar = min(load, max(0.0, pv - charge))
                t.house_kwh += load * h
                t.house_from_solar_kwh += from_solar * h
                t.house_from_battery_kwh += (load - from_solar) * h
    return t


# ------------------------------------------------------------ time of day
#
# Periods of the local day for "when does the house use the most". Night wraps
# midnight, so on one calendar day it is 00-06 plus 22-24.

PERIODS: dict[str, tuple[int, int]] = {   # name -> (first hour, hour it ends)
    "morning": (6, 12),
    "afternoon": (12, 17),
    "evening": (17, 22),
    "night": (22, 6),
}


def period_of(hour: int) -> str:
    for name, (a, b) in PERIODS.items():
        if (a <= hour < b) if a < b else (hour >= a or hour < b):
            return name
    return "night"


def house_by_period(readings: Sequence[Reading], start: int, end: int, max_gap_s: int, tz,
                    motor_min_hz: float | None = None) -> dict[str, dict[str, float]]:
    """House energy (kWh) and measured time (s) per period of the day. The house is
    measured whenever it runs through the inverter: grid off, or grid on. While the
    motor runs it is on its own line, so that time is left out."""
    out = {name: {"kwh": 0.0, "s": 0} for name in PERIODS}
    for r, dt in spans(readings, start, end, max_gap_s):
        if r.load_w is None or supply_of(r, motor_min_hz) not in ("off", "grid"):
            continue
        o = out[period_of(datetime.fromtimestamp(r.ts, tz).hour)]
        o["kwh"] += max(0.0, r.load_w) * dt / 3.6e6
        o["s"] += dt
    return {k: {"kwh": round(v["kwh"], 3), "s": v["s"]} for k, v in out.items()}


# ---------------------------------------------------------------- wasted solar
#
# When the battery is full and nothing draws the surplus (the house already gets
# what it needs, or it is on the motor's own line), the inverter holds the panels back. That loss is not reported, so it is estimated: the panels could
# have made what they usually make at that time of day when nothing holds them back
# (median of such samples per half-hour over the history window).

FULL_SOC = 98.0
CHARGING_W = 100.0   # above this the battery still takes solar, so nothing is held back
SLOT_S = 1800


def held_back(r: Reading) -> bool:
    bw = battery_w(r)
    return (r.batt_soc or 0) >= FULL_SOC and (bw is None or bw <= CHARGING_W)


def solar_profile(readings: Sequence[Reading], tz) -> dict[int, float]:
    """Half-hour slot of the local day -> median solar W when not held back."""
    by_slot: dict[int, list[float]] = {}
    for r in readings:
        if r.pv_w is None or held_back(r):
            continue
        t = datetime.fromtimestamp(r.ts, tz)
        by_slot.setdefault((t.hour * 3600 + t.minute * 60) // SLOT_S, []).append(max(0.0, r.pv_w))
    return {k: median(v) for k, v in by_slot.items()}


def wasted_solar(readings: Sequence[Reading], start: int, end: int, max_gap_s: int,
                 profile: dict[int, float], tz) -> tuple[float, int]:
    """(estimated kWh the panels could have made but were held back, seconds held back)."""
    kwh, held_s = 0.0, 0
    for r, dt in spans(readings, start, end, max_gap_s):
        if not held_back(r):
            continue
        t = datetime.fromtimestamp(r.ts, tz)
        possible = profile.get((t.hour * 3600 + t.minute * 60) // SLOT_S, 0.0)
        if possible > CHARGING_W:  # daytime only
            held_s += dt
            kwh += max(0.0, possible - max(0.0, r.pv_w or 0.0)) * dt / 3.6e6
    return kwh, held_s
