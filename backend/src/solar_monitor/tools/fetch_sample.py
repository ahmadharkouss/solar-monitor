"""Save redacted raw cloud responses to samples/ and print their fields.

Used to check units and signs when the cloud format changes.
"""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator

from ..config import Settings
from ..sources.dess.client import DessError, redact
from ..sources.dess.source import client_from_settings, pick_device


def iter_fields(obj: Any, section: str = "") -> Iterator[tuple]:
    """Yield (section, name, value, unit, id) for every reading-like dict."""
    if isinstance(obj, dict):
        if "val" in obj and any(k in obj for k in ("par", "title", "name", "id")):
            yield (section, obj.get("par") or obj.get("title") or obj.get("name") or "",
                   obj.get("val"), obj.get("unit", ""), obj.get("id", ""))
            return
        for k, v in obj.items():
            yield from iter_fields(v, k if isinstance(v, list) else section)
    elif isinstance(obj, list):
        for v in obj:
            yield from iter_fields(v, section)


def print_fields(title: str, body: dict) -> None:
    rows = list(iter_fields(body.get("dat")))
    print(f"\n== {title}: {len(rows)} fields ==")
    print(f"{'section':<14} {'id':<22} {'name':<36} {'value':>12} unit")
    for sec, name, val, unit, fid in rows:
        print(f"{sec:<14} {str(fid):<22} {name:<36} {str(val):>12} {unit}")


def run(settings: Settings, include_all: bool = False) -> int:
    out_dir: Path = settings.base_dir / "samples"
    out_dir.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    def save(name: str, body: dict) -> None:
        path = out_dir / f"{stamp}_{name}.json"
        path.write_text(json.dumps(redact(body), indent=2, ensure_ascii=False))
        print(f"Saved {path.relative_to(settings.base_dir)}")

    try:
        client = client_from_settings(settings)
    except ValueError as e:
        print(f"{e}. Copy backend/.env.example to backend/.env and fill it in.")
        return 1
    try:
        devices = client.list_devices()
        print(f"\nLogin method: {client.login_method}. Devices on account: {len(devices)}")
        for d in devices:
            print(f"  alias={d.alias!r} pn={d.pn} sn={d.sn} devcode={d.devcode} devaddr={d.devaddr}")
        if not devices:
            return 1
        dev = pick_device(devices, settings.cloud.device_pn, settings.cloud.device_sn)

        body = client.get_last_data_flat(dev)
        save("queryDeviceLastData", body)
        print_fields("queryDeviceLastData", body)
        if include_all:
            save("webQueryDeviceEs", client.list_devices_raw())
            for name, fn in (("querySPDeviceLastData", client.get_latest_data),
                             ("webQueryDeviceEnergyFlowEs", client.get_energy_flow)):
                body = fn(dev)
                save(name, body)
                print_fields(name, body)
    except DessError as e:
        print(f"Cloud error: {e}")
        return 2
    return 0
