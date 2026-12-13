from __future__ import annotations

from ..config import Settings
from .base import Storage
from .sqlite import SQLiteStorage

__all__ = ["SQLiteStorage", "Storage", "make_storage"]


def make_storage(settings: Settings) -> Storage:
    return SQLiteStorage(settings.sqlite_path)
