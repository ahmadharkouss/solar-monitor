from solar_monitor.domain.energy import energy_totals, spans
from solar_monitor.domain.models import Reading


def r(ts, mode, load=0.0, batt_w=0.0, pv=0.0):
    return Reading(ts=ts, source="t", mode=mode, load_w=load, batt_w=batt_w, pv_w=pv)


def test_spans_cap_gaps_and_window():
    rs = [r(0, "grid"), r(300, "grid"), r(5000, "grid")]
    assert [dt for _, dt in spans(rs, 0, 10_000, max_gap_s=1200)] == [300, 300, 300]
    assert [dt for _, dt in spans(rs, 100, 400, max_gap_s=1200)] == [200, 100]


def test_offgrid_house_split_between_battery_and_solar():
    # 1 h off-grid: house 1000 W, battery gives 543.5 W DC (-> 500 W AC at 0.92), solar the rest.
    rs = [r(i * 300, "off_grid", load=1000, batt_w=-543.48, pv=520) for i in range(12)]
    t = energy_totals(rs, 0, 3600, 1200, 0.92)
    assert round(t.house_kwh, 3) == 1.0
    assert round(t.house_from_battery_kwh, 2) == 0.5
    assert round(t.house_from_solar_kwh, 2) == 0.5
    assert round(t.discharged_kwh, 2) == 0.54


def test_grid_charging_split():
    # 1 h on grid: 2000 W into the battery, 500 W of it from the panels.
    rs = [r(i * 300, "grid", load=0, batt_w=2000, pv=500) for i in range(12)]
    t = energy_totals(rs, 0, 3600, 1200, 0.92)
    assert round(t.charged_kwh, 2) == 2.0
    assert round(t.charged_from_grid_kwh, 2) == 1.5
    assert round(t.charged_from_solar_kwh, 2) == 0.5
    assert t.house_kwh == 0
