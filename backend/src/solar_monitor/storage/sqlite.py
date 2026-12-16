"""SQLite storage adapter (one row per sample, keyed by timestamp)."""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from ..domain.models import READING_FIELDS, Reading

_TEXT_FIELDS = {"source", "inverter_mode", "mode"}
_INT_FIELDS = {"ts", "fetched_at"}


class SQLiteStorage:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._local = threading.local()  # one connection per thread (poller + API)
        self._create_schema()

    def _conn(self) -> sqlite3.Connection:
        c = getattr(self._local, "conn", None)
        if c is None:
            c = sqlite3.connect(self.path, timeout=30)
            c.row_factory = sqlite3.Row
            c.execute("PRAGMA journal_mode=WAL")
            self._local.conn = c
        return c

    def _create_schema(self) -> None:
        cols = []
        for f in READING_FIELDS:
            typ = "TEXT" if f in _TEXT_FIELDS else "INTEGER" if f in _INT_FIELDS else "REAL"
            cols.append(f"{f} {typ}" + (" PRIMARY KEY" if f == "ts" else ""))
        with self._conn() as c:
            c.execute(f"CREATE TABLE IF NOT EXISTS readings ({', '.join(cols)})")
            c.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT, ts INTEGER)")

    def write(self, readings: Iterable[Reading]) -> int:
        rows = [tuple(getattr(r, f) for f in READING_FIELDS) for r in readings]
        if not rows:
            return 0
        sql = (f"INSERT OR IGNORE INTO readings ({', '.join(READING_FIELDS)}) "
               f"VALUES ({', '.join('?' * len(READING_FIELDS))})")
        with self._conn() as c:
            before = c.total_changes
            c.executemany(sql, rows)
            return c.total_changes - before

    @staticmethod
    def _to_reading(row: sqlite3.Row) -> Reading:
        return Reading(**{k: row[k] for k in READING_FIELDS})

    def latest(self) -> Reading | None:
        row = self._conn().execute("SELECT * FROM readings ORDER BY ts DESC LIMIT 1").fetchone()
        return self._to_reading(row) if row else None

    def range(self, from_ts: int, to_ts: int) -> list[Reading]:
        cur = self._conn().execute(
            "SELECT * FROM readings WHERE ts >= ? AND ts < ? ORDER BY ts", (from_ts, to_ts))
        return [self._to_reading(r) for r in cur]

    def put_meta(self, key: str, value: dict[str, Any], ts: int) -> None:
        with self._conn() as c:
            c.execute("INSERT OR REPLACE INTO meta (key, value, ts) VALUES (?, ?, ?)",
                      (key, json.dumps(value), ts))

    def get_meta(self, key: str) -> tuple[dict[str, Any], int] | None:
        row = self._conn().execute("SELECT value, ts FROM meta WHERE key = ?", (key,)).fetchone()
        return (json.loads(row["value"]), row["ts"]) if row else None
