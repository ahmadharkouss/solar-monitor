from zoneinfo import ZoneInfo

import pytest

from conftest import make_reading
from solar_monitor.domain.battery import BatteryModel, LoadProfile

TZ = ZoneInfo("Asia/Beirut")


def model(**kw):
    args = dict(capacity_kwh=9.5, usable_fraction=0.9, inverter_efficiency=0.92,
                min_load_w=30, max_projection_h=72, tz=TZ)
    return BatteryModel(**{**args, **kw})


def test_runtime_formula():
    # 100% x 9.5 kWh x 0.9 / (600 W / 0.92) = 13.1 h (spec: "600 W from full ~13 h")
    assert model().runtime(100, 600, 0).hours == pytest.approx(13.11, abs=0.01)
    assert model().runtime(100, 5, 0) is None  # idle load: no meaningful estimate


def test_capacity_scales_with_battery_count():
    assert model(capacity_kwh=19.0).runtime(100, 600, 0).hours == pytest.approx(26.22, abs=0.01)


def test_projection_runs_out():
    profile = LoadProfile.from_readings([make_reading(i * 300, "off_grid", load=920) for i in range(12)], TZ)
    p = model().project(0, 100, profile)
    assert p.hours == pytest.approx(8.55, abs=0.1)  # 8.55 kWh usable at 1000 W from battery
    assert p.points[-1].soc == 0.0


def test_projection_needs_history():
    assert model().project(0, 100, LoadProfile.from_readings([], TZ)) is None
