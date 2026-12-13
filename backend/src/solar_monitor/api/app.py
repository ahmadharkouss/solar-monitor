"""FastAPI application factory (composition root for the web process)."""

from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from ..config import Settings, load_settings
from ..services.dashboard import DashboardService
from ..services.poller import Poller
from ..sources import make_source
from ..storage import Storage, make_storage
from .routes import router

log = logging.getLogger(__name__)


def create_app(settings: Settings | None = None, *, storage: Storage | None = None,
               start_poller: bool | None = None) -> FastAPI:
    settings = settings or load_settings()
    storage = storage or make_storage(settings)
    run_poller = settings.poller.embedded if start_poller is None else start_poller
    stop = threading.Event()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.poller = None
        if run_poller:
            try:
                poller = Poller(make_source(settings), storage, settings.poller, settings.timezone)
                poller.start_background(stop)
                app.state.poller = poller
                log.info("Embedded poller started (every %ss)", settings.poller.interval_s)
            except Exception as e:  # e.g. missing credentials: still serve stored data
                log.error("Poller not started: %s", e)
        yield
        stop.set()

    app = FastAPI(title="solar-monitor", lifespan=lifespan)
    app.state.settings = settings
    app.state.dashboard = DashboardService(storage, settings)
    app.state.poller = None
    app.include_router(router)

    if settings.api.static_dir.is_dir():
        app.mount("/", StaticFiles(directory=settings.api.static_dir, html=True), name="frontend")
    return app
