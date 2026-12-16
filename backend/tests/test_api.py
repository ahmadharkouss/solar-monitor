import time
from dataclasses import replace

from fastapi.testclient import TestClient

from conftest import make_reading
from solar_monitor.api.app import create_app
from solar_monitor.storage.sqlite import SQLiteStorage


def test_endpoints(settings, tmp_path):
    storage = SQLiteStorage(tmp_path / "t.db")
    now = int(time.time())
    storage.write([make_reading(now - 600 + i * 300, "off_grid", load=600, soc=90) for i in range(2)])
    app = create_app(replace(settings, api=replace(settings.api, static_dir=tmp_path / "none")),
                     storage=storage, start_poller=False)
    with TestClient(app) as c:
        live = c.get("/api/live").json()
        assert live["battery"]["soc"] == 90
        assert live["runtime"]["at_current_load"]["hours"] > 10
        assert live["grid"]["mode"] == "off_grid"
        assert len(c.get("/api/history").json()["readings"]) == 2
        assert c.get("/api/history?from=bad").status_code == 400
        day = c.get("/api/summary/day").json()
        assert day["samples"] >= 1 and day["outages"] >= 1
        assert c.get("/api/summary/day?date=nope").status_code == 400
        assert "solar_wasted_kwh" in day and "batt_soc_start" in day and "batt_soc_end" in day and "energy" in day and day["offgrid_peak_load_w"] == 600
        days = c.get("/api/summary/days?days=3").json()["days"]
        assert len(days) == 3 and "intervals" not in days[-1]
        assert days[-1]["energy"]["house_kwh"] > 0
        assert c.get("/api/summary/days?days=0").status_code == 422
        cfg = c.get("/api/config").json()
        assert cfg["battery"]["capacity_kwh"] == 9.5 and cfg["inverter"]["rated_w"] == 5600
        assert c.get("/api/status").json()["poller_running"] is False


def test_config_includes_stored_inverter_settings(settings, tmp_path):
    storage = SQLiteStorage(tmp_path / "t.db")
    storage.put_meta("inverter_settings", {"Output Source Priority": "Utility Solar Bat"}, 100)
    app = create_app(replace(settings, api=replace(settings.api, static_dir=tmp_path / "none")),
                     storage=storage, start_poller=False)
    body = TestClient(app).get("/api/config").json()
    assert body["inverter_settings"] == {"values": {"Output Source Priority": "Utility Solar Bat"}, "ts": 100}


def test_config_reports_observed_charging_and_grid_on_load(settings, tmp_path):
    storage = SQLiteStorage(tmp_path / "t.db")
    now = int(time.time())
    rs = [make_reading(now - 900, "grid", load=400), make_reading(now - 600, "grid", load=0)]
    rs[0].batt_a, rs[0].batt_w = 62.0, 3300.0
    storage.write(rs)
    app = create_app(replace(settings, api=replace(settings.api, static_dir=tmp_path / "none")),
                     storage=storage, start_poller=False)
    obs = TestClient(app).get("/api/config").json()["observed"]
    assert obs["max_charge"]["a"] == 62.0 and obs["max_charge"]["w"] == 3300.0
    assert obs["grid_on_load_w"] == 200 and obs["grid_on_loaded_share"] == 0.5
