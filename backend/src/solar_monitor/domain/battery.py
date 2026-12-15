"""Battery runtime: simple estimates and an hour-by-hour projection."""

from __future__ import annotations

import statistics
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from zoneinfo import ZoneInfo

from .models import Projection, ProjectionPoint, Reading, RuntimeEstimate


def offgrid_loads(readings: Sequence[Reading]) -> list[float]:
    """House load samples (only meaningful while off-grid)."""
    return [r.load_w for r in readings if r.mode == "off_grid" and r.load_w is not None]


# Readings worth of the overall average mixed into each hour's own average:
# two days of 5-minute readings. An hour seen on one day leans on the overall
# average; after a week of outages it is almost all its own data.
HOUR_PRIOR_SAMPLES = 24
THIN_HOUR_DAYS = 2


@dataclass
class LoadProfile:
    """Typical off-grid load and PV by local hour of day."""

    average_load_w: float | None
    hourly_load_w: dict[int, float]
    hourly_pv_w: dict[int, float]
    days: int = 0                                          # days with off-grid readings
    hour_days: dict[int, int] = field(default_factory=dict)

    @property
    def thin_hours(self) -> list[int]:
        return [h for h in range(24) if self.hour_days.get(h, 0) < THIN_HOUR_DAYS]

    @classmethod
    def from_readings(cls, readings: Sequence[Reading], tz: ZoneInfo) -> LoadProfile:
        """Hourly averages, not medians: the battery drains by the energy used, which the
        median understates. Each hour is pulled toward the overall average in proportion
        to how little of it has been seen."""
        load_h: dict[int, list[float]] = defaultdict(list)
        pv_h: dict[int, list[float]] = defaultdict(list)
        days_h: dict[int, set] = defaultdict(set)
        for r in readings:
            d = datetime.fromtimestamp(r.ts, tz)
            if r.mode == "off_grid" and r.load_w is not None:
                load_h[d.hour].append(r.load_w)
                days_h[d.hour].add(d.date())
            if r.pv_w is not None:
                pv_h[d.hour].append(r.pv_w)
        loads = offgrid_loads(readings)
        avg = statistics.fmean(loads) if loads else None
        k = HOUR_PRIOR_SAMPLES
        return cls(
            average_load_w=avg,
            hourly_load_w={} if avg is None else
            {h: (sum(v) + k * avg) / (len(v) + k) for h, v in load_h.items()},
            hourly_pv_w={h: statistics.fmean(v) for h, v in pv_h.items()},
            days=len(set().union(*days_h.values())) if days_h else 0,
            hour_days={h: len(v) for h, v in days_h.items()},
        )


class BatteryModel:
    def __init__(self, *, capacity_kwh: float, cutoff_soc: float, inverter_efficiency: float,
                 min_load_w: float, max_projection_h: float, tz: ZoneInfo):
        if not 0 <= cutoff_soc < 100:
            raise ValueError("cutoff_soc must be in [0, 100)")
        self.capacity_kwh = capacity_kwh
        self.cutoff_soc = cutoff_soc
        self.eff = inverter_efficiency
        self.min_load_w = min_load_w
        self.max_h = max_projection_h
        self.tz = tz

    @property
    def usable_capacity_kwh(self) -> float:
        """Energy between full and the inverter's cut-off."""
        return (100 - self.cutoff_soc) / 100 * self.capacity_kwh

    def stored_kwh(self, soc: float | None) -> float | None:
        return None if soc is None else soc / 100 * self.capacity_kwh

    def usable_kwh(self, soc: float | None) -> float | None:
        """Energy left before the inverter cuts off."""
        return None if soc is None else max(0.0, soc - self.cutoff_soc) / 100 * self.capacity_kwh

    def soc_for(self, usable_kwh: float) -> float:
        """SOC (%) that leaves ``usable_kwh`` above the cut-off."""
        return self.cutoff_soc + usable_kwh / self.capacity_kwh * 100

    def runtime(self, soc: float | None, load_w: float | None, now: int) -> RuntimeEstimate | None:
        """((SOC - cut-off) x capacity) / (load / inverter efficiency)."""
        e = self.usable_kwh(soc)
        if e is None or load_w is None or load_w < self.min_load_w:
            return None
        hours = e * 1000 / (load_w / self.eff)
        return RuntimeEstimate(load_w=round(load_w), hours=round(hours, 2), until=now + int(hours * 3600))

    def project(self, now: int, soc: float | None, profile: LoadProfile,
                step_s: int = 300) -> Projection | None:
        """If the house runs on the battery from ``now``, when does it reach the cut-off?

        Steps forward using the typical load for each hour (falling back to the
        overall average) and typical PV for that hour (0 where unknown, so the
        estimate errs on the short side). The battery cannot charge past full.
        Also reports the lowest point before the sun starts charging the battery,
        since a long estimate usually depends on that.
        """
        e = self.usable_kwh(soc)
        if e is None or profile.average_load_w is None:
            return None
        cap = self.usable_capacity_kwh
        avg = round(profile.average_load_w)
        t, points = now, []
        sun_low: ProjectionPoint | None = None
        draining = False
        meta = dict(avg_load_w=avg, basis_days=profile.days, thin_hours=profile.thin_hours)
        while t - now < self.max_h * 3600:
            if (t - now) % 1800 == 0:
                points.append(ProjectionPoint(t, round(min(100.0, self.soc_for(e)), 1)))
            h = datetime.fromtimestamp(t, self.tz).hour
            load = profile.hourly_load_w.get(h, profile.average_load_w)
            net_w = load / self.eff - profile.hourly_pv_w.get(h, 0.0)
            if net_w > 0:
                draining = True
            elif draining and sun_low is None and e < cap:
                sun_low = ProjectionPoint(t, round(self.soc_for(e), 1))
            e_next = min(cap, e - net_w * step_s / 3.6e6)
            if e_next <= 0:
                t_empty = t + int(step_s * (e / (e - e_next) if e > e_next else 0))
                points.append(ProjectionPoint(t_empty, self.cutoff_soc))
                return Projection(hours=round((t_empty - now) / 3600, 2), until=t_empty,
                                  beyond_max=False, max_h=self.max_h, points=points,
                                  sun_low=sun_low, **meta)
            e, t = e_next, t + step_s
        return Projection(hours=None, until=None, beyond_max=True, max_h=self.max_h,
                          points=points, sun_low=sun_low, **meta)
