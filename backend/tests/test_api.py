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
        assert c.get("/api/status").json()["poller_running"] is False
