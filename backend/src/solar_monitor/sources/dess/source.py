"""DataSource adapter for the SmartESS / DessMonitor cloud (read-only)."""

from __future__ import annotations

import os
import time
from datetime import date

from ...config import Settings
from ...domain.models import Reading
from ..base import RateLimited, SourceError, Unreachable
from .client import ERR_NO_RECORD, DessClient, DessError, Device, NetworkError, RateLimitError
from .normalize import flat_to_titled, history_rows_to_titled, normalize_titled, settings_from_titled

MAX_HISTORY_PAGES = 20  # a day at 5-min cadence is ~288 rows


def client_from_settings(settings: Settings) -> DessClient:
    """Credentials come from the environment / backend/.env, never from config."""
    from dotenv import load_dotenv

    load_dotenv(settings.env_file)
    c = settings.cloud
    return DessClient(
        os.environ.get("DESS_USERNAME", ""),
        os.environ.get("DESS_PASSWORD", ""),
        base_url=c.base_url,
        ppr_login_url=c.ppr_login_url,
        company_key=c.company_key,
        token_cache=c.token_cache,
        timeout_s=c.timeout_s,
    )


def pick_device(devices: list[Device], pn: str, sn: str) -> Device:
    matches = [d for d in devices if (not pn or d.pn == pn) and (not sn or d.sn == sn)]
    if not matches and len(devices) == 1:
        matches = devices
    if not matches:
        raise SourceError("No cloud device matches cloud.device_pn / device_sn")
    return matches[0]


class DessCloudSource:
    name = "dess_cloud"

    def __init__(self, settings: Settings, client: DessClient | None = None):
        self.settings = settings
        self.client = client or client_from_settings(settings)
        self._device: Device | None = None
        self.last_settings: dict[str, str] = {}

    @property
    def device(self) -> Device:
        if self._device is None:
            c = self.settings.cloud
            self._device = pick_device(self._call(self.client.list_devices), c.device_pn, c.device_sn)
        return self._device

    @staticmethod
    def _call(fn, *args):
        """Translate client errors into the source-level error types."""
        try:
            return fn(*args)
        except RateLimitError as e:
            raise RateLimited(str(e)) from e
        except NetworkError as e:
            raise Unreachable(str(e)) from e
        except DessError as e:
            raise SourceError(str(e)) from e

    def _normalize(self, titled: dict, fetched_at: int | None) -> Reading | None:
        return normalize_titled(titled, tz=self.settings.timezone,
                                grid_on_min_v=self.settings.system.grid_on_min_v,
                                source=self.name, fetched_at=fetched_at)

    def fetch_latest(self) -> Reading | None:
        body = self._call(self.client.get_last_data_flat, self.device)
        titled = flat_to_titled(body.get("dat"))
        self.last_settings = settings_from_titled(titled) or self.last_settings
        return self._normalize(titled, int(time.time()))

    def fetch_day(self, day: date) -> list[Reading]:
        out: list[Reading] = []
        pagesize = 100
        for page in range(MAX_HISTORY_PAGES):
            try:
                body = self.client.get_day_history(self.device, day.isoformat(), page, pagesize)
            except DessError as e:
                if e.code == ERR_NO_RECORD:  # no (more) data for that day
                    break
                if isinstance(e, NetworkError):
                    raise Unreachable(str(e)) from e
                raise SourceError(str(e)) from e
            dat = body.get("dat") or {}
            rows = history_rows_to_titled(dat)
            out += [r for r in (self._normalize(t, None) for t in rows) if r]
            total = dat.get("total")
            if len(rows) < pagesize or (isinstance(total, int) and len(out) >= total):
                break
            time.sleep(1)  # be gentle with the cloud
        return out
