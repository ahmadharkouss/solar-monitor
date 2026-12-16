"""Typed settings loaded from config.yaml (system constants + runtime options).

Credentials are not here: they come from the environment / .env
(DESS_USERNAME, DESS_PASSWORD). Set SOLAR_MONITOR_CONFIG to use another file.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import yaml

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG = BACKEND_DIR / "config.yaml"


@dataclass(frozen=True)
class BatterySettings:
    count: int
    capacity_kwh_each: float
    capacity_ah_each: float
    nominal_v: float
    cutoff_soc: float            # inverter stops discharging at this SOC (%)
    cutoff_soc_confirmed: bool   # False while the value is an assumption
    warn_soc: float | None = None  # inverter's low-battery alarm (%), for display
    model: str = ""
    chemistry: str = ""

    @property
    def capacity_kwh(self) -> float:
        return self.capacity_kwh_each * self.count


@dataclass(frozen=True)
class SystemSettings:
    battery: BatterySettings
    inverter_rated_w: float
    inverter_efficiency: float
    panel_count: int
    grid_on_min_v: float
    motor_min_hz: float | None = None  # AC input at/above this Hz is the generator
    inverter_model: str = ""
    mppt_v_max: float | None = None
    est_panel_w: float | None = None   # estimate until the panel label is checked
    pv_typical_v: float | None = None  # usual array voltage while producing


@dataclass(frozen=True)
class CloudSettings:
    base_url: str
    ppr_login_url: str
    company_key: str
    timeout_s: float
    token_cache: Path
    device_pn: str
    device_sn: str


@dataclass(frozen=True)
class PollerSettings:
    interval_s: int
    max_backoff_s: int
    network_max_backoff_s: int
    backfill_days: int
    embedded: bool


@dataclass(frozen=True)
class AnalyticsSettings:
    max_gap_s: int
    typical_load_days: int
    min_load_w: float
    projection_max_h: float


@dataclass(frozen=True)
class ApiSettings:
    host: str
    port: int
    static_dir: Path


@dataclass(frozen=True)
class Settings:
    base_dir: Path
    source: str
    timezone: ZoneInfo
    system: SystemSettings
    cloud: CloudSettings
    poller: PollerSettings
    analytics: AnalyticsSettings
    api: ApiSettings
    sqlite_path: Path

    @property
    def env_file(self) -> Path:
        return self.base_dir / ".env"


def _opt_float(v: Any) -> float | None:
    return None if v is None else float(v)


def load_settings(path: str | Path | None = None) -> Settings:
    path = Path(path or os.environ.get("SOLAR_MONITOR_CONFIG") or DEFAULT_CONFIG).resolve()
    raw: dict[str, Any] = yaml.safe_load(path.read_text()) or {}
    base = path.parent

    def rel(p: str) -> Path:
        q = Path(p)
        return q if q.is_absolute() else (base / q).resolve()

    s, b, inv = raw["system"], raw["system"]["battery"], raw["system"]["inverter"]
    c, p = raw.get("cloud", {}), raw.get("poller", {})
    a, api = raw.get("analytics", {}), raw.get("api", {})
    return Settings(
        base_dir=base,
        source=raw.get("source", "dess_cloud"),
        timezone=ZoneInfo(raw.get("timezone") or "UTC"),
        system=SystemSettings(
            battery=BatterySettings(
                count=int(b.get("count", 1)),
                capacity_kwh_each=float(b["capacity_kwh_each"]),
                capacity_ah_each=float(b.get("capacity_ah_each", 0)),
                nominal_v=float(b.get("nominal_v", 51.2)),
                cutoff_soc=float(b.get("cutoff_soc", 10)),
                cutoff_soc_confirmed=bool(b.get("cutoff_soc_confirmed", False)),
                warn_soc=_opt_float(b.get("warn_soc")),
                model=str(b.get("model") or ""),
                chemistry=str(b.get("chemistry") or ""),
            ),
            inverter_rated_w=float(inv.get("rated_w", 0)),
            inverter_efficiency=float(inv.get("efficiency", 0.92)),
            panel_count=int(s.get("pv", {}).get("panel_count", 0)),
            grid_on_min_v=float(s.get("mode_detection", {}).get("grid_on_min_v", 170)),
            motor_min_hz=_opt_float(s.get("mode_detection", {}).get("motor_min_hz")),
            inverter_model=str(inv.get("model") or ""),
            mppt_v_max=_opt_float(inv.get("mppt_v_max")),
            est_panel_w=_opt_float(s.get("pv", {}).get("est_panel_w")),
            pv_typical_v=_opt_float(s.get("pv", {}).get("typical_v")),
        ),
        cloud=CloudSettings(
            base_url=c.get("base_url", "https://api.dessmonitor.com/public/"),
            ppr_login_url=c.get("ppr_login_url",
                                "https://api.valueclouds.com/ppr/web/dis/account/pub/authSource"),
            company_key=c.get("company_key", "bnrl_frRFjEz8Mkn"),
            timeout_s=float(c.get("timeout_s", 45)),
            token_cache=rel(c.get("token_cache", ".cache/dess_token.json")),
            device_pn=str(c.get("device_pn") or "").strip(),
            device_sn=str(c.get("device_sn") or "").strip(),
        ),
        poller=PollerSettings(
            interval_s=max(60, int(p.get("interval_s", 300))),
            max_backoff_s=int(p.get("max_backoff_s", 3600)),
            network_max_backoff_s=int(p.get("network_max_backoff_s", 600)),
            backfill_days=int(p.get("backfill_days", 7)),
            embedded=bool(p.get("embedded", True)),
        ),
        analytics=AnalyticsSettings(
            max_gap_s=int(a.get("max_gap_s", 1200)),
            typical_load_days=int(a.get("typical_load_days", 7)),
            min_load_w=float(a.get("min_load_w", 30)),
            projection_max_h=float(a.get("projection_max_h", 72)),
        ),
        api=ApiSettings(
            host=api.get("host", "127.0.0.1"),
            port=int(api.get("port", 8000)),
            static_dir=rel(api.get("static_dir", "../frontend/dist")),
        ),
        sqlite_path=rel(raw.get("storage", {}).get("sqlite_path", "data/solar.db")),
    )
