"""Grid presence: per-sample mode detection and on/off intervals over time.

``mode`` says whether the inverter has AC input ("grid") or runs on solar and
battery ("off_grid"). The AC input is either the grid or the generator (motor);
the generator runs fast (about 51.5-52.8 Hz against the grid's 49.3), so the
input frequency tells them apart: see ``supply_of``.
"""

from __future__ import annotations

import statistics
from collections.abc import Sequence

from .models import Interval, IntervalState, Mode, Reading, Supply

NOMINAL_STEP_S = 300  # cloud sample period


def detect_mode(grid_v: float | None, inverter_mode: str | None, grid_on_min_v: float) -> Mode | None:
    """Grid voltage decides; the inverter's own mode string is the fallback."""
    if grid_v is not None:
        return "grid" if grid_v >= grid_on_min_v else "off_grid"
    if inverter_mode:
        m = inverter_mode.lower()
        if "line" in m:
            return "grid"
        if "battery" in m:
            return "off_grid"
    return None


def supply_of(r: Reading, motor_min_hz: float | None) -> Supply | None:
    """What feeds the inverter's AC input: the grid, the motor, or nothing ("off")."""
    if r.mode == "off_grid":
        return "off"
    if r.mode != "grid":
        return None
    if motor_min_hz is not None and r.grid_hz is not None and r.grid_hz >= motor_min_hz:
        return "motor"
    return "grid"


class GridAnalyzer:
    def __init__(self, max_gap_s: int, step_s: int = NOMINAL_STEP_S, motor_min_hz: float | None = None):
        self.max_gap_s = max_gap_s
        self.step_s = step_s
        self.motor_min_hz = motor_min_hz

    def state(self, r: Reading) -> IntervalState | None:
        """Interval state of one reading: grid, motor or off_grid."""
        s = supply_of(r, self.motor_min_hz)
        return None if s is None else "off_grid" if s == "off" else s

    def intervals(self, readings: Sequence[Reading], start: int, end: int,
                  now: int | None = None) -> list[Interval]:
        """Split [start, end) into grid / motor / off_grid / unknown runs.

        A sample stands for the time until the next one, unless the gap is
        longer than max_gap_s; then it covers one sample period and the rest
        is "unknown". Nothing is claimed past ``now``.
        """
        end = min(end, now) if now else end
        rs = [r for r in readings if r.mode and start - self.max_gap_s <= r.ts < end]
        runs: list[tuple[Interval, list[Reading]]] = []

        def add(state, s: int, e: int, r: Reading | None) -> None:
            s, e = max(s, start), min(e, end)
            if e <= s:
                return
            if runs and runs[-1][0].state == state and runs[-1][0].end == s:
                runs[-1][0].end = e
            else:
                runs.append((Interval(state, s, e), []))
            if r is not None and r.ts >= start:
                runs[-1][1].append(r)

        cursor = start
        for i, r in enumerate(rs):
            if r.ts > cursor:
                add("unknown", cursor, r.ts, None)
            nxt = rs[i + 1].ts if i + 1 < len(rs) else None
            span_end = nxt if nxt is not None and nxt - r.ts <= self.max_gap_s else r.ts + self.step_s
            add(self.state(r), r.ts, span_end, r)
            cursor = max(cursor, span_end)
        if cursor < end:
            add("unknown", cursor, end, None)

        for iv, members in runs:
            socs = [m.batt_soc for m in members if m.batt_soc is not None]
            if socs:
                iv.soc_start, iv.soc_end = socs[0], socs[-1]
            if iv.state == "off_grid":
                loads = [m.load_w for m in members if m.load_w is not None]
                if loads:
                    iv.avg_load_w = round(statistics.fmean(loads))
                    iv.energy_kwh = round(iv.avg_load_w * iv.duration_s / 3.6e6, 3)
        return [iv for iv, _ in runs]

    def current_state_since(self, readings: Sequence[Reading]) -> int | None:
        """Start of the current unbroken grid / motor / off-grid run (readings sorted by ts)."""
        rs = [r for r in readings if r.mode]
        if not rs:
            return None
        state, since = self.state(rs[-1]), rs[-1].ts
        for prev, cur in zip(reversed(rs[:-1]), reversed(rs)):
            if self.state(prev) != state or cur.ts - prev.ts > self.max_gap_s:
                break
            since = prev.ts
        return since
