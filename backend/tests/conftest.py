import json
from pathlib import Path

import pytest

from solar_monitor.config import load_settings
from solar_monitor.domain.models import Reading

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def settings():
    return load_settings(Path(__file__).resolve().parents[1] / "config.yaml")


@pytest.fixture
def last_data_body():
    return json.loads((FIXTURES / "last_data.json").read_text())


def make_reading(ts, mode, load=500.0, soc=80.0, pv=0.0) -> Reading:
    return Reading(ts=ts, source="test", mode=mode, load_w=load, batt_soc=soc, pv_w=pv)
