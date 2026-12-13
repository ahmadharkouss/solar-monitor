from __future__ import annotations

from ..config import Settings
from .base import DataSource, RateLimited, SourceError

__all__ = ["DataSource", "RateLimited", "SourceError", "make_source"]


def make_source(settings: Settings) -> DataSource:
    """Pick the data source named in config (``source:``)."""
    if settings.source == "dess_cloud":
        from .dess.source import DessCloudSource

        return DessCloudSource(settings)
    raise ValueError(f"unknown source {settings.source!r}")
