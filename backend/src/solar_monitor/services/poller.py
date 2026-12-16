"""Poll a DataSource on an interval and store the readings.

On start, and at most hourly while the newest stored reading is more than two
poll periods old, days with missing data are backfilled from the source's
history. Failures back off exponentially (longer when rate-limited, capped
low when the cloud simply could not be reached).
"""

from __future__ import annotations

import logging
import threading
import time
from datetime import date, datetime, timedelta

from ..config import PollerSettings
from ..sources.base import DataSource, RateLimited, Unreachable
from ..storage.base import Storage

log = logging.getLogger(__name__)

BACKFILL_RETRY_S = 3600


class Poller:
    def __init__(self, source: DataSource, storage: Storage, settings: PollerSettings, tz):
        self.source, self.storage = source, storage
        self.interval = settings.interval_s
        self.max_backoff = settings.max_backoff_s
        self.network_max_backoff = settings.network_max_backoff_s
        self.backfill_days = settings.backfill_days
        self.tz = tz
        self.failures = 0
        self.last_error: str | None = None
        self.last_success: int | None = None
        self._backfilled: set[date] = set()
        self._last_backfill = 0.0

    # ------------------------------------------------------------ one cycle

    def backfill(self) -> int:
        """Fetch source history for days that may be missing samples."""
        today = datetime.now(self.tz).date()
        first = today - timedelta(days=self.backfill_days - 1)
        latest = self.storage.latest()
        if latest:
            first = max(first, datetime.fromtimestamp(latest.ts, self.tz).date())
        added = 0
        day = first
        while day <= today:
            if day == today or day not in self._backfilled:  # past days: once per run
                rows = self.source.fetch_day(day)
                n = self.storage.write(rows)
                added += n
                if rows:
                    log.info("Backfill %s: %d rows from source, %d new", day, len(rows), n)
                if day != today:
                    self._backfilled.add(day)
            day += timedelta(days=1)
        return added

    def poll_once(self) -> None:
        latest = self.storage.latest()
        behind = latest is None or time.time() - latest.ts > 2 * self.interval
        if self._last_backfill == 0 or (behind and time.time() - self._last_backfill > BACKFILL_RETRY_S):
            self._last_backfill = time.time()
            self.backfill()
        r = self.source.fetch_latest()
        if r is None:
            log.warning("Source returned no reading")
            return
        added = self.storage.write([r])
        settings = getattr(self.source, "last_settings", None)
        if settings:
            self.storage.put_meta("inverter_settings", settings, r.ts)
        log.info("%s soc=%s%% load=%sW pv=%sW batt=%sW grid=%sV mode=%s%s",
                 datetime.fromtimestamp(r.ts, self.tz).strftime("%H:%M:%S"), r.batt_soc, r.load_w,
                 r.pv_w, r.batt_w, r.grid_v, r.mode, "" if added else " (already stored)")

    # ------------------------------------------------------------------ loop

    def next_delay(self, error: Exception | None) -> int:
        if error is None:
            return self.interval
        base = self.interval * (4 if isinstance(error, RateLimited) else 1)
        # A dropped connection says nothing about the cloud's health: keep the
        # wait short so the data is not left an hour behind.
        cap = self.network_max_backoff if isinstance(error, Unreachable) else self.max_backoff
        return min(cap, base * 2 ** (self.failures - 1))

    def run(self, stop: threading.Event | None = None) -> None:
        stop = stop or threading.Event()
        while not stop.is_set():
            error: Exception | None = None
            try:
                self.poll_once()
                self.failures, self.last_error = 0, None
                self.last_success = int(time.time())
            except Exception as e:  # keep running and back off
                error = e
                self.failures += 1
                self.last_error = f"{type(e).__name__}: {e}"
            delay = self.next_delay(error)
            if error:
                log.warning("Poll failed (%d in a row): %s; retry in %ds",
                            self.failures, self.last_error, delay)
            stop.wait(delay)

    def start_background(self, stop: threading.Event) -> threading.Thread:
        t = threading.Thread(target=self.run, args=(stop,), daemon=True, name="poller")
        t.start()
        return t
