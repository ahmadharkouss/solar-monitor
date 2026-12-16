"""Map DessMonitor payloads to Readings.

queryDeviceLastData and queryDeviceDataOneDayPaging use the same English
field titles, so both go through ``normalize_titled``.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from ...domain.grid import detect_mode
from ...domain.models import Reading

_MISSING = {"", "-", "--", "N/A", "n/a", "null", None}


def _num(v: Any) -> float | None:
    if v in _MISSING:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _str(v: Any) -> str | None:
    return None if v in _MISSING else str(v)


def normalize_titled(values: dict[str, Any], *, tz: ZoneInfo, grid_on_min_v: float,
                     source: str = "dess_cloud", fetched_at: int | None = None) -> Reading | None:
    """Build a Reading from {title: value}. ``Timestamp`` is the inverter's
    local wall-clock time in ``tz``."""
    stamp = values.get("Timestamp")
    if not stamp:
        return None
    local = datetime.strptime(str(stamp), "%Y-%m-%d %H:%M:%S").replace(tzinfo=tz)

    pv1, pv2 = _num(values.get("PV1 Charging Power")), _num(values.get("PV2 Charging power"))
    chg, dis = _num(values.get("Battery Charging Current")), _num(values.get("Battery Discharge Current"))
    batt_a = None if chg is None and dis is None else (chg or 0) - (dis or 0)
    batt_v = _num(values.get("Battery Voltage"))
    today_wh, total_wh = _num(values.get("Today generation")), _num(values.get("Total generation"))
    grid_v = _num(values.get("Grid Voltage"))
    inv_mode = _str(values.get("Model"))

    return Reading(
        ts=int(local.timestamp()),
        source=source,
        fetched_at=fetched_at,
        pv_w=None if pv1 is None and pv2 is None else (pv1 or 0) + (pv2 or 0),
        pv_v=_num(values.get("PV1 Input Voltage")),
        pv_a=_num(values.get("PV1 Input Current")),
        pv_day_kwh=None if today_wh is None else round(today_wh / 1000, 3),
        pv_total_kwh=None if total_wh is None else round(total_wh / 1000, 3),
        load_w=_num(values.get("AC Output Active Power")),
        load_va=_num(values.get("AC1 Output Apparent Power")),
        load_pct=_num(values.get("Output Load Percent")),
        ac_out_v=_num(values.get("AC1 Output Voltage")),
        ac_out_hz=_num(values.get("AC1 Output Frequency")),
        batt_soc=_num(values.get("Battery Capacity")),
        batt_v=batt_v,
        batt_a=batt_a,
        batt_w=None if batt_v is None or batt_a is None else round(batt_v * batt_a, 1),
        grid_v=grid_v,
        grid_hz=_num(values.get("Grid Frequency")),
        inverter_mode=inv_mode,
        mode=detect_mode(grid_v, inv_mode, grid_on_min_v),
    )


def flat_to_titled(dat: Any) -> dict[str, Any]:
    """queryDeviceLastData ``dat``: a list of {title, val, unit}."""
    out: dict[str, Any] = {}
    for item in dat or []:
        if isinstance(item, dict) and "title" in item:
            out.setdefault(item["title"], item.get("val"))
    return out


def history_rows_to_titled(dat: dict[str, Any]) -> list[dict[str, Any]]:
    """queryDeviceDataOneDayPaging ``dat``: a title list plus rows of positional fields."""
    titles = [t.get("title") for t in dat.get("title", [])]
    return [dict(zip(titles, row.get("field", []))) for row in dat.get("row", [])]


# Inverter settings that come with every last-data reply. Shown read-only;
# the app never changes them.
SETTING_UNITS: dict[str, str | None] = {
    "Output Source Priority": None,
    "Charger Source Priority": None,
    "AC Input Range": None,
    "Max AC Charging Current": "A",
    "Max Charging Current": "A",
    "Battery Type": None,
    "Battery Bulk Voltage": "V",
    "Battery Float Voltage": "V",
    "Battery Re-Charge Voltage": "V",
    "Battery Re-Discharge Voltage": "V",
}


def settings_from_titled(values: dict[str, Any]) -> dict[str, str]:
    """{title: "value unit"} for the known inverter settings that are present."""
    out: dict[str, str] = {}
    for title, unit in SETTING_UNITS.items():
        v = _str(values.get(title))
        if v is not None:
            out[title] = f"{v} {unit}" if unit else v
    return out
