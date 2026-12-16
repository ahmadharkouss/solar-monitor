from conftest import make_reading as R
from solar_monitor.domain.grid import GridAnalyzer, detect_mode


def test_detect_mode():
    assert detect_mode(219.0, None, 170) == "grid"
    assert detect_mode(0.0, "Line Mode", 170) == "off_grid"  # voltage wins
    assert detect_mode(None, "Battery Mode", 170) == "off_grid"


def test_intervals_with_gap():
    g = GridAnalyzer(max_gap_s=1200)
    rs = [R(0, "grid"), R(300, "grid"), R(600, "off_grid"), R(900, "off_grid"), R(5000, "grid")]
    ivs = g.intervals(rs, 0, 6000, now=6000)
    assert [(i.state, i.start, i.end) for i in ivs] == [
        ("grid", 0, 600), ("off_grid", 600, 1200), ("unknown", 1200, 5000),
        ("grid", 5000, 5300), ("unknown", 5300, 6000)]
    assert ivs[1].avg_load_w == 500 and ivs[1].energy_kwh == round(500 * 600 / 3.6e6, 3)
    assert g.current_state_since(rs) == 5000


def test_motor_is_told_apart_by_frequency():
    g = GridAnalyzer(max_gap_s=1200, motor_min_hz=50.8)
    rs = [R(0, "off_grid"), R(300, "grid"), R(600, "grid"), R(900, "grid")]
    for r, hz in zip(rs[1:], (51.6, 51.7, 49.3)):
        r.grid_hz = hz
    ivs = g.intervals(rs, 0, 1200, now=1200)
    assert [(i.state, i.start, i.end) for i in ivs] == [
        ("off_grid", 0, 300), ("motor", 300, 900), ("grid", 900, 1200)]
    assert g.current_state_since(rs) == 900
