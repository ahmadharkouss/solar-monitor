"""HTTP routes. Thin: parse input, call DashboardService, return JSON."""

from __future__ import annotations

import time
from datetime import date, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from ..services.dashboard import DashboardService
from ..services.poller import Poller

MAX_HISTORY_DAYS = 92

router = APIRouter(prefix="/api")


def get_dashboard(request: Request) -> DashboardService:
    return request.app.state.dashboard


def get_poller(request: Request) -> Poller | None:
    return request.app.state.poller


def parse_time(value: str | None, default: int, tz) -> int:
    """ISO 8601 (naive = plant-local) or epoch seconds."""
    if not value:
        return default
    if value.lstrip("-").isdigit():
        return int(value)
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        raise HTTPException(400, f"bad time {value!r}: use ISO 8601 or epoch seconds")
    return int((dt if dt.tzinfo else dt.replace(tzinfo=tz)).timestamp())


@router.get("/live")
def live(svc: DashboardService = Depends(get_dashboard)) -> dict[str, Any]:
    return svc.live(int(time.time()))


@router.get("/history")
def history(from_: str | None = Query(None, alias="from"), to: str | None = None,
            svc: DashboardService = Depends(get_dashboard)) -> dict[str, Any]:
    now = int(time.time())
    t1 = parse_time(to, now + 1, svc.tz)
    t0 = parse_time(from_, t1 - 86400, svc.tz)
    if t1 <= t0:
        raise HTTPException(400, "'to' must be after 'from'")
    if t1 - t0 > MAX_HISTORY_DAYS * 86400:
        raise HTTPException(400, f"range too large (max {MAX_HISTORY_DAYS} days)")
    return {"from": t0, "to": t1, "readings": svc.history(t0, t1)}


@router.get("/summary/day")
def summary_day(date_: str | None = Query(None, alias="date"),
                svc: DashboardService = Depends(get_dashboard)) -> dict[str, Any]:
    try:
        day = date.fromisoformat(date_) if date_ else svc.today()
    except ValueError:
        raise HTTPException(400, "date must be YYYY-MM-DD")
    return svc.day_summary(day, int(time.time()))


@router.get("/summary/days")
def summary_days(days: int = Query(7, ge=1, le=MAX_HISTORY_DAYS), end: str | None = None,
                 svc: DashboardService = Depends(get_dashboard)) -> dict[str, Any]:
    try:
        last = date.fromisoformat(end) if end else svc.today()
    except ValueError:
        raise HTTPException(400, "end must be YYYY-MM-DD")
    return {"days": svc.days(last, days, int(time.time()))}


@router.get("/config")
def config(svc: DashboardService = Depends(get_dashboard)) -> dict[str, Any]:
    return svc.system_config()


@router.get("/status")
def status(svc: DashboardService = Depends(get_dashboard),
           poller: Poller | None = Depends(get_poller)) -> dict[str, Any]:
    latest = svc.storage.latest()
    return {
        "poller_running": poller is not None,
        "last_success": poller.last_success if poller else None,
        "failures": poller.failures if poller else None,
        "last_error": poller.last_error if poller else None,
        "latest_ts": latest.ts if latest else None,
    }
