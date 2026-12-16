"""Use cases behind the API: live status, history and daily summary."""

from __future__ import annotations

import statistics
import time
from dataclasses import asdict
from datetime import date, datetime, time as dtime, timedelta
from typing import Any

from ..config import Settings
from ..domain.battery import BatteryModel, LoadProfile, offgrid_loads
from ..domain.energy import energy_totals, house_by_period, solar_profile, wasted_solar
from ..domain.grid import NOMINAL_STEP_S, GridAnalyzer, supply_of
from ..domain.models import Reading
from ..storage.base import Storage


def _opt(obj) -> dict | None:
    return None if obj is None else asdict(obj)


class DashboardService:
    def __init__(self, storage: Storage, settings: Settings):
        self.storage = storage
        self.settings = settings
        self.tz = settings.timezone
        a = settings.analytics
        self.battery = BatteryModel(
            capacity_kwh=settings.system.battery.capacity_kwh,
            cutoff_soc=settings.system.battery.cutoff_soc,
            inverter_efficiency=settings.system.inverter_efficiency,
            min_load_w=a.min_load_w,
            max_projection_h=a.projection_max_h,
            tz=self.tz,
        )
        self.motor_min_hz = settings.system.motor_min_hz
        self.grid = GridAnalyzer(max_gap_s=a.max_gap_s, motor_min_hz=self.motor_min_hz)
        self.window_s = a.typical_load_days * 86400
        self.stale_after_s = 3 * max(settings.poller.interval_s, NOMINAL_STEP_S)

    # --------------------------------------------------------------- helpers

    def today(self) -> date:
        return datetime.now(self.tz).date()

    def day_bounds(self, day: date) -> tuple[int, int]:
        start = datetime.combine(day, dtime(0), self.tz)
        end = datetime.combine(day + timedelta(days=1), dtime(0), self.tz)
        return int(start.timestamp()), int(end.timestamp())

    def _row(self, r: Reading) -> dict[str, Any]:
        """A reading for the API, with what feeds the AC input (grid / motor / off)."""
        return {**r.to_dict(), "supply": supply_of(r, self.motor_min_hz)}

    def _window(self, now: int) -> list[Reading]:
        return self.storage.range(now - self.window_s, now + 1)

    @staticmethod
    def _last_hour_loads(window: list[Reading], now: int) -> list[float]:
        return offgrid_loads([r for r in window if r.ts >= now - 3600])

    def _runtime(self, latest: Reading, window: list[Reading], now: int) -> dict[str, Any]:
        soc = latest.batt_soc
        recent = self._last_hour_loads(window, now)
        profile = LoadProfile.from_readings(window, self.tz)
        return {
            "at_current_load": _opt(self.battery.runtime(soc, latest.load_w, now))
            if latest.mode == "off_grid" else None,
            "at_recent_load": _opt(self.battery.runtime(soc, statistics.fmean(recent), now))
            if recent else None,
            "at_typical_load": _opt(self.battery.runtime(soc, profile.average_load_w, now))
            if profile.average_load_w else None,
            "projection": _opt(self.battery.project(now, soc, profile)),
        }

    # ------------------------------------------------------------- use cases

    def live(self, now: int) -> dict[str, Any]:
        latest = self.storage.latest()
        base = {"now": now, "timezone": str(self.tz)}
        if latest is None:
            return {**base, "reading": None}
        window = self._window(now)
        loads = offgrid_loads(window)
        recent = self._last_hour_loads(window, now)
        b = self.battery
        return {
            **base,
            "reading": self._row(latest),
            "age_s": now - latest.ts,
            "stale": now - latest.ts > self.stale_after_s,
            "battery": {
                "capacity_kwh": b.capacity_kwh,
                "cutoff_soc": b.cutoff_soc,
                "cutoff_soc_confirmed": self.settings.system.battery.cutoff_soc_confirmed,
                "warn_soc": self.settings.system.battery.warn_soc,
                "inverter_efficiency": b.eff,
                "soc": latest.batt_soc,
                "stored_kwh": None if latest.batt_soc is None else round(b.stored_kwh(latest.batt_soc), 2),
                "usable_kwh": None if latest.batt_soc is None else round(b.usable_kwh(latest.batt_soc), 2),
            },
            "load": {
                "now_w": latest.load_w,
                # the house is on the inverter except while the motor runs (its own line)
                "is_house_load": supply_of(latest, self.motor_min_hz) in ("off", "grid"),
                "recent_avg_w": round(statistics.fmean(recent)) if recent else None,
                "typical_w": round(statistics.fmean(loads)) if loads else None,
            },
            "runtime": self._runtime(latest, window, now),
            "grid": {"mode": latest.mode, "supply": supply_of(latest, self.motor_min_hz),
                     "since": self.grid.current_state_since(window)},
        }

    def history(self, from_ts: int, to_ts: int) -> list[dict[str, Any]]:
        return [self._row(r) for r in self.storage.range(from_ts, to_ts)]

    def day_summary(self, day: date, now: int, detail: bool = True) -> dict[str, Any]:
        """Totals for one local day. ``detail`` adds the interval list and runtime."""
        start, end = self.day_bounds(day)
        readings = self.storage.range(start - self.grid.max_gap_s, end)
        day_rs = [r for r in readings if start <= r.ts < end]
        ivs = self.grid.intervals(readings, start, end, now)

        totals = {"grid": 0, "motor": 0, "off_grid": 0, "unknown": 0}
        for iv in ivs:
            totals[iv.state] += iv.duration_s
        outages = [iv for iv in ivs if iv.state == "off_grid"]
        socs = [r.batt_soc for r in day_rs if r.batt_soc is not None]
        pv_counters = [r.pv_day_kwh for r in day_rs if r.pv_day_kwh is not None]
        loads = offgrid_loads(day_rs)
        off = [r for r in day_rs if r.mode == "off_grid" and r.load_w is not None]
        peak_load = max(off, key=lambda r: r.load_w, default=None)
        pv_rs = [r for r in day_rs if r.pv_w is not None]
        peak_pv = max(pv_rs, key=lambda r: r.pv_w, default=None)
        rated = self.settings.system.inverter_rated_w
        energy = energy_totals(day_rs, start, min(end, now), self.grid.max_gap_s, self.motor_min_hz)
        profile = solar_profile(self.storage.range(start - self.window_s, end), self.tz)
        wasted_kwh, held_s = wasted_solar(day_rs, start, min(end, now), self.grid.max_gap_s, profile, self.tz)

        out: dict[str, Any] = {
            "date": day.isoformat(),
            "samples": len(day_rs),
            "first_ts": day_rs[0].ts if day_rs else None,
            "pv_kwh": max(pv_counters) if pv_counters else None,  # cloud's daily counter
            "pv_peak_w": peak_pv.pv_w if peak_pv else None,
            "pv_peak_ts": peak_pv.ts if peak_pv else None,
            "batt_soc_min": min(socs) if socs else None,
            "batt_soc_max": max(socs) if socs else None,
            # first and last reading of the day: the change is what the battery really kept or gave up
            "batt_soc_start": socs[0] if socs else None,
            "batt_soc_end": socs[-1] if socs else None,
            "grid_on_s": totals["grid"],
            "motor_s": totals["motor"],
            "motor_runs": sum(1 for iv in ivs if iv.state == "motor"),
            "off_grid_s": totals["off_grid"],
            "unknown_s": totals["unknown"],
            "outages": len(outages),
            "longest_outage_s": max((o.duration_s for o in outages), default=0),
            "offgrid_energy_kwh": round(sum(o.energy_kwh or 0 for o in outages), 2),
            "offgrid_avg_load_w": round(statistics.fmean(loads)) if loads else None,
            "offgrid_peak_load_w": peak_load.load_w if peak_load else None,
            "offgrid_peak_ts": peak_load.ts if peak_load else None,
            "offgrid_high_load_samples": sum(1 for x in loads if rated and x > 0.8 * rated),
            "energy": energy.to_dict(),
            "house_by_period": house_by_period(day_rs, start, min(end, now), self.grid.max_gap_s,
                                               self.tz, self.motor_min_hz),
            "solar_wasted_kwh": round(wasted_kwh, 2),   # estimate, see domain/energy.py
            "solar_held_back_s": held_s,
        }
        if not detail:
            return out
        out["intervals"] = [iv.to_dict() for iv in ivs]
        latest = self.storage.latest()
        if latest is not None and start <= now < end:
            out["runtime"] = self._runtime(latest, self._window(now), now)
        return out

    def days(self, last: date, count: int, now: int) -> list[dict[str, Any]]:
        """Light day summaries for ``count`` days ending at ``last``, oldest first."""
        return [self.day_summary(last - timedelta(days=i), now, detail=False)
                for i in reversed(range(count))]

    def system_config(self) -> dict[str, Any]:
        s = self.settings.system
        b = s.battery
        return {
            "timezone": str(self.tz),
            "poll_interval_s": self.settings.poller.interval_s,
            "battery": {
                "model": b.model, "chemistry": b.chemistry, "count": b.count,
                "capacity_kwh": b.capacity_kwh, "capacity_ah": b.capacity_ah_each * b.count,
                "nominal_v": b.nominal_v,
                "cutoff_soc": b.cutoff_soc, "cutoff_soc_confirmed": b.cutoff_soc_confirmed,
                "warn_soc": b.warn_soc,
            },
            "inverter": {
                "model": s.inverter_model, "rated_w": s.inverter_rated_w,
                "efficiency": s.inverter_efficiency, "mppt_v_max": s.mppt_v_max,
            },
            "pv": {
                "panel_count": s.panel_count, "est_panel_w": s.est_panel_w,
                "est_array_w": s.panel_count * s.est_panel_w if s.est_panel_w else None,
                "typical_v": s.pv_typical_v,
            },
            "grid_on_min_v": s.grid_on_min_v,
            "motor_min_hz": s.motor_min_hz,
            "inverter_settings": self._inverter_settings(),
            "observed": self._observed(),
        }

    def _observed(self) -> dict[str, Any]:
        """What the readings show, where the reported settings can't be trusted:
        the fastest battery charge, and what runs through the inverter while the
        grid is on (last ``typical_load_days`` days)."""
        now = int(time.time())
        rows = self._window(now)
        charge = max((r for r in rows if r.batt_a is not None and r.batt_a > 0),
                     key=lambda r: r.batt_a, default=None)
        grid_loads = [r.load_w for r in rows
                      if supply_of(r, self.motor_min_hz) == "grid" and r.load_w is not None]
        return {
            "days": self.settings.analytics.typical_load_days,
            "max_charge": None if charge is None else
            {"a": charge.batt_a, "w": charge.batt_w, "ts": charge.ts,
             "supply": supply_of(charge, self.motor_min_hz)},
            "grid_on_load_w": round(statistics.fmean(grid_loads)) if grid_loads else None,
            "grid_on_loaded_share": round(sum(w > 50 for w in grid_loads) / len(grid_loads), 2)
            if grid_loads else None,
        }

    def _inverter_settings(self) -> dict[str, Any] | None:
        """Latest settings the inverter reported to the cloud (read-only)."""
        got = self.storage.get_meta("inverter_settings")
        return None if got is None else {"values": got[0], "ts": got[1]}
