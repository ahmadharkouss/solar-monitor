from solar_monitor.domain.energy import energy_totals, spans
from solar_monitor.domain.models import Reading


def r(ts, mode, load=0.0, batt_w=0.0, pv=0.0):
    return Reading(ts=ts, source="t", mode=mode, load_w=load, batt_w=batt_w, pv_w=pv)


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
