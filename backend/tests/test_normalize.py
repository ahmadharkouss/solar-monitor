from zoneinfo import ZoneInfo

import pytest

from solar_monitor.sources.dess.normalize import flat_to_titled, history_rows_to_titled, normalize_titled

TZ = ZoneInfo("Asia/Beirut")


def test_live_sample(last_data_body):
    r = normalize_titled(flat_to_titled(last_data_body["dat"]), tz=TZ, grid_on_min_v=170)
    assert r.pv_w == 24 and r.pv_v == 115.0 and r.pv_day_kwh == 8.228
    assert r.load_w == 503 and r.load_va == 575 and r.ac_out_hz == 50.0
    assert r.batt_soc == 88 and r.batt_v == 52.9
    assert r.batt_a == -9 and r.batt_w == pytest.approx(-476.1)  # discharging is negative
    assert r.grid_v == 0.0 and r.mode == "off_grid" and r.inverter_mode == "Battery Mode"
    assert r.ts == 1797173824  # 2026-12-13 16:57:04 Beirut (UTC+2)


def test_history_rows_and_missing_values():
    dat = {"title": [{"title": t} for t in ("Timestamp", "Grid Voltage", "PV1 Charging Power",
                                              "PV2 Charging power", "Battery Charging Current")],
           "row": [{"field": ["2026-12-13 13:00:00", "221.0", "445", "-", "30"]}]}
    r = normalize_titled(history_rows_to_titled(dat)[0], tz=TZ, grid_on_min_v=170)
    assert r.mode == "grid" and r.pv_w == 445 and r.batt_a == 30 and r.batt_w is None


def test_no_timestamp_is_skipped():
    assert normalize_titled({}, tz=TZ, grid_on_min_v=170) is None


def test_inverter_settings(last_data_body):
    from solar_monitor.sources.dess.normalize import settings_from_titled

    s = settings_from_titled(flat_to_titled(last_data_body["dat"]))
    assert s["Output Source Priority"] == "Utility Solar Bat"
    assert s["Charger Source Priority"] == "Solar + Utility"
    assert s["Max AC Charging Current"] == "60.0 A"
