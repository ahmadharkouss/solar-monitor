"""Core data types shared by every layer.

Sign convention: batt_a / batt_w are + charging, - discharging.
``load_w`` is real house consumption only while off-grid: when the grid is on,
the house runs on a separate line and the inverter sees ~0 W.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field, fields
from typing import Any, Literal

Mode = Literal["grid", "off_grid"]
IntervalState = Literal["grid", "motor", "off_grid", "unknown"]
Supply = Literal["grid", "motor", "off"]


@dataclass
class Reading:
    ts: int                        # sample time, UTC epoch seconds
    source: str                    # "dess_cloud", later "pi30_local", ...
    fetched_at: int | None = None  # when we fetched it; None for backfilled history
    pv_w: float | None = None
    pv_v: float | None = None
    pv_a: float | None = None
    pv_day_kwh: float | None = None
    pv_total_kwh: float | None = None
    load_w: float | None = None
    load_va: float | None = None
    load_pct: float | None = None
    ac_out_v: float | None = None
    ac_out_hz: float | None = None
    batt_soc: float | None = None
    batt_v: float | None = None
    batt_a: float | None = None
    batt_w: float | None = None
    grid_v: float | None = None
    grid_hz: float | None = None
    inverter_mode: str | None = None  # inverter's own state, e.g. "Battery Mode"
    mode: Mode | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


READING_FIELDS: list[str] = [f.name for f in fields(Reading)]


@dataclass
class RuntimeEstimate:
    load_w: int
    hours: float
    until: int  # UTC epoch seconds


@dataclass
class ProjectionPoint:
    ts: int
    soc: float


@dataclass
class Projection:
    hours: float | None        # None when the battery outlasts max_h
    until: int | None
    beyond_max: bool
    max_h: float
    avg_load_w: int
    points: list[ProjectionPoint] = field(default_factory=list)
    # Lowest point before the sun starts charging again, when the run lasts that long.
    sun_low: ProjectionPoint | None = None
    basis_days: int = 0                                   # days with off-grid readings
    thin_hours: list[int] = field(default_factory=list)   # hours seen on fewer than 2 days


@dataclass
class Interval:
    state: IntervalState
    start: int
    end: int
    soc_start: float | None = None
    soc_end: float | None = None
    avg_load_w: int | None = None
    energy_kwh: float | None = None

    @property
    def duration_s(self) -> int:
        return self.end - self.start

    def to_dict(self) -> dict[str, Any]:
        d = {k: v for k, v in asdict(self).items() if v is not None}
        d["duration_s"] = self.duration_s
        return d
