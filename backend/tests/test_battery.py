from zoneinfo import ZoneInfo

import pytest

from conftest import make_reading
from solar_monitor.domain.battery import BatteryModel, LoadProfile

TZ = ZoneInfo("Asia/Beirut")


def model(**kw):
    args = dict(capacity_kwh=9.5, cutoff_soc=10, inverter_efficiency=0.92,
                min_load_w=30, max_projection_h=72, tz=TZ)
    return BatteryModel(**{**args, **kw})


def test_runtime_formula():
    # (100% - 10% cut-off) x 9.5 kWh / (600 W / 0.92) = 13.1 h (spec: "600 W from full ~13 h")
    assert model().runtime(100, 600, 0).hours == pytest.approx(13.11, abs=0.01)
    assert model().runtime(100, 5, 0) is None  # idle load: no meaningful estimate


def test_capacity_scales_with_battery_count():
    assert model(capacity_kwh=19.0).runtime(100, 600, 0).hours == pytest.approx(26.22, abs=0.01)


def test_projection_runs_out():
    profile = LoadProfile.from_readings([make_reading(i * 300, "off_grid", load=920) for i in range(12)], TZ)
    p = model().project(0, 100, profile)
    assert p.hours == pytest.approx(8.55, abs=0.1)  # 8.55 kWh usable at 1000 W from battery
    assert p.points[-1].soc == 10  # stops at the cut-off, not 0%


def test_projection_needs_history():
    assert model().project(0, 100, LoadProfile.from_readings([], TZ)) is None


def test_cutoff_limits_usable_energy():
    m = model(cutoff_soc=20)
    assert m.usable_kwh(82) == pytest.approx(0.62 * 9.5)
    assert m.usable_kwh(15) == 0  # already below the cut-off
    assert m.runtime(82, 600, 0).hours == pytest.approx(0.62 * 9.5 * 1000 / (600 / 0.92), abs=0.01)


def test_invalid_cutoff_rejected():
    with pytest.raises(ValueError):
        model(cutoff_soc=100)
