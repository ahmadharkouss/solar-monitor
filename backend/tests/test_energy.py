from solar_monitor.domain.energy import energy_totals, spans
from solar_monitor.domain.models import Reading


def r(ts, mode, load=0.0, batt_w=0.0, pv=0.0, hz=None):
    return Reading(ts=ts, source="t", mode=mode, load_w=load, batt_w=batt_w, pv_w=pv, grid_hz=hz)


def test_spans_cap_gaps_and_window():
    rs = [r(0, "grid"), r(300, "grid"), r(5000, "grid")]
    assert [dt for _, dt in spans(rs, 0, 10_000, max_gap_s=1200)] == [300, 300, 300]
    assert [dt for _, dt in spans(rs, 100, 400, max_gap_s=1200)] == [200, 100]


def test_offgrid_house_split_between_battery_and_solar():
    # 1 h off-grid: house 1000 W, solar 520 W goes straight to the house, the battery covers the rest.
    rs = [r(i * 300, "off_grid", load=1000, batt_w=-543.48, pv=520) for i in range(12)]
    t = energy_totals(rs, 0, 3600, 1200)
    assert round(t.house_kwh, 3) == 1.0
    assert round(t.house_from_solar_kwh, 2) == 0.52
    assert round(t.house_from_battery_kwh, 2) == 0.48
    # No sun: all from the battery, whatever the inverter efficiency says.
    night = energy_totals([r(0, "off_grid", load=600, batt_w=-640, pv=0)], 0, 300, 1200)
    assert night.house_from_solar_kwh == 0
    # Sun beyond the load: the house is all solar, the surplus charges the battery.
    sunny = energy_totals([r(0, "off_grid", load=500, batt_w=900, pv=1450)], 0, 300, 1200)
    assert sunny.house_from_battery_kwh == 0
    assert round(t.discharged_kwh, 2) == 0.54


def test_grid_charging_split():
    # 1 h on grid: 2000 W into the battery, 500 W of it from the panels.
    rs = [r(i * 300, "grid", load=0, batt_w=2000, pv=500) for i in range(12)]
    t = energy_totals(rs, 0, 3600, 1200)
    assert round(t.charged_kwh, 2) == 2.0
    assert round(t.charged_from_grid_kwh, 2) == 1.5
    assert round(t.charged_from_solar_kwh, 2) == 0.5
    assert t.house_kwh == 0


def test_wasted_solar_estimate():
    from zoneinfo import ZoneInfo
    from solar_monitor.domain.energy import solar_profile, wasted_solar
    tz = ZoneInfo("UTC")
    day = 86400 * 10
    noon = day + 12 * 3600
    # Yesterday at noon: battery charging, panels free -> 2000 W possible.
    free = [Reading(ts=noon - 86400 + i * 300, source="t", mode="grid", pv_w=2000, batt_w=1900, batt_soc=60)
            for i in range(6)]
    # Today at noon: battery full, idle, panels held to 100 W for 30 min.
    held = [Reading(ts=noon + i * 300, source="t", mode="grid", pv_w=100, batt_w=0, batt_soc=100) for i in range(6)]
    profile = solar_profile(free + held, tz)
    kwh, held_s = wasted_solar(held, day, day + 86400, 1200, profile, tz)
    assert held_s == 1800
    assert round(kwh, 2) == 0.95  # (2000 - 100) W x 0.5 h


def test_grid_on_house_runs_on_solar_first():
    # 1 h on grid, house on the inverter: 900 W load, 1000 W solar, battery full.
    rs = [r(i * 300, "grid", load=900, batt_w=0, pv=1000, hz=49.3) for i in range(12)]
    t = energy_totals(rs, 0, 3600, 1200, motor_min_hz=50.8)
    assert round(t.house_ac_kwh, 2) == 0.9 and round(t.house_ac_from_solar_kwh, 2) == 0.9
    assert t.house_from_grid_kwh == 0 and t.house_kwh == 0  # house_kwh stays "during cuts"
    # Weak sun: the grid covers the rest of the house; solar gives nothing to the battery.
    weak = energy_totals([r(0, "grid", load=900, batt_w=500, pv=300, hz=49.3)], 0, 300, 1200, 50.8)
    assert round(weak.house_from_grid_kwh * 12, 2) == 0.6
    assert round(weak.charged_from_grid_kwh * 12, 2) == 0.5 and weak.charged_from_solar_kwh == 0


def test_motor_charging_is_counted_apart_from_the_grid():
    rs = [r(i * 300, "grid", load=0, batt_w=3200, pv=0, hz=51.6) for i in range(12)]
    t = energy_totals(rs, 0, 3600, 1200, motor_min_hz=50.8)
    assert round(t.charged_from_motor_kwh, 2) == 3.2 and t.charged_from_grid_kwh == 0


def test_house_by_period():
    from datetime import datetime
    from zoneinfo import ZoneInfo

    from solar_monitor.domain.energy import house_by_period, period_of

    tz = ZoneInfo("Asia/Beirut")
    assert [period_of(h) for h in (0, 5, 6, 11, 12, 16, 17, 21, 22, 23)] == [
        "night", "night", "morning", "morning", "afternoon", "afternoon", "evening", "evening", "night", "night"]
    day = int(datetime(2026, 12, 1, tzinfo=tz).timestamp())
    rs = [r(day + 19 * 3600 + i * 300, "off_grid", load=1200) for i in range(12)]          # evening, on battery
    rs += [r(day + 9 * 3600 + i * 300, "grid", load=400, hz=49.3) for i in range(12)]      # morning, grid on
    rs += [r(day + 20 * 3600 + 3600 + i * 300, "grid", load=0, hz=51.7) for i in range(12)]  # motor: not measured
    out = house_by_period(rs, day, day + 86400, 1200, tz, motor_min_hz=50.8)
    assert out["evening"]["kwh"] == 1.2 and out["evening"]["s"] == 3600
    assert out["morning"]["kwh"] == 0.4
    assert out["night"]["kwh"] == 0 and out["afternoon"]["s"] == 0
