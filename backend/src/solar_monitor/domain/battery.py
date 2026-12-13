"""Battery runtime: simple estimates and an hour-by-hour projection."""

from __future__ import annotations

import statistics
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

from .models import Projection, ProjectionPoint, Reading, RuntimeEstimate


def offgrid_loads(readings: Sequence[Reading]) -> list[float]:
    """House load samples (only meaningful while off-grid)."""
    return [r.load_w for r in readings if r.mode == "off_grid" and r.load_w is not None]


@dataclass
class LoadProfile:
    """Typical off-grid load and PV by local hour of day."""

    average_load_w: float | None
    hourly_load_w: dict[int, float]
    hourly_pv_w: dict[int, float]

    @classmethod
    def from_readings(cls, readings: Sequence[Reading], tz: ZoneInfo) -> LoadProfile:
        load_h: dict[int, list[float]] = defaultdict(list)
        pv_h: dict[int, list[float]] = defaultdict(list)
        for r in readings:
            h = datetime.fromtimestamp(r.ts, tz).hour
            if r.mode == "off_grid" and r.load_w is not None:
                load_h[h].append(r.load_w)
            if r.pv_w is not None:
                pv_h[h].append(r.pv_w)
        loads = offgrid_loads(readings)
        return cls(
            average_load_w=statistics.fmean(loads) if loads else None,
            hourly_load_w={h: statistics.median(v) for h, v in load_h.items()},
            hourly_pv_w={h: statistics.median(v) for h, v in pv_h.items()},
        )


class BatteryModel:
    def __init__(self, *, capacity_kwh: float, usable_fraction: float, inverter_efficiency: float,
                 min_load_w: float, max_projection_h: float, tz: ZoneInfo):
        self.capacity_kwh = capacity_kwh
        self.usable_fraction = usable_fraction
        self.eff = inverter_efficiency
        self.min_load_w = min_load_w
        self.max_h = max_projection_h
        self.tz = tz

    @property
    def usable_capacity_kwh(self) -> float:
        return self.capacity_kwh * self.usable_fraction

    def stored_kwh(self, soc: float | None) -> float | None:
        return None if soc is None else soc / 100 * self.capacity_kwh

    def usable_kwh(self, soc: float | None) -> float | None:
        return None if soc is None else soc / 100 * self.usable_capacity_kwh

    def runtime(self, soc: float | None, load_w: float | None, now: int) -> RuntimeEstimate | None:
        """(SOC x capacity x usable fraction) / (load / inverter efficiency)."""
        e = self.usable_kwh(soc)
        if e is None or load_w is None or load_w < self.min_load_w:
            return None
        hours = e * 1000 / (load_w / self.eff)
        return RuntimeEstimate(load_w=round(load_w), hours=round(hours, 2), until=now + int(hours * 3600))

    def project(self, now: int, soc: float | None, profile: LoadProfile,
                step_s: int = 300) -> Projection | None:
        """If the house runs on the battery from ``now``, when is it empty?

        Steps forward using the typical load for each hour (falling back to the
        overall average) and typical PV for that hour (0 where unknown, so the
        estimate errs on the short side). The battery cannot charge past full.
        """
        e = self.usable_kwh(soc)
        if e is None or profile.average_load_w is None:
            return None
        cap = self.usable_capacity_kwh
        avg = round(profile.average_load_w)
        t, points = now, []
        while t - now < self.max_h * 3600:
            if (t - now) % 1800 == 0:
                points.append(ProjectionPoint(t, round(min(100.0, e / cap * 100), 1)))
            h = datetime.fromtimestamp(t, self.tz).hour
            load = profile.hourly_load_w.get(h, profile.average_load_w)
            net_w = load / self.eff - profile.hourly_pv_w.get(h, 0.0)
            e_next = min(cap, e - net_w * step_s / 3.6e6)
            if e_next <= 0:
                t_empty = t + int(step_s * (e / (e - e_next) if e > e_next else 0))
                points.append(ProjectionPoint(t_empty, 0.0))
                return Projection(hours=round((t_empty - now) / 3600, 2), until=t_empty,
                                  beyond_max=False, max_h=self.max_h, avg_load_w=avg, points=points)
            e, t = e_next, t + step_s
        return Projection(hours=None, until=None, beyond_max=True, max_h=self.max_h,
                          avg_load_w=avg, points=points)
