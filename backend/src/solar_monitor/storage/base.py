"""Storage port. SQLite today; an InfluxDB adapter only needs these methods."""

from __future__ import annotations

from collections.abc import Iterable
from typing import Protocol

from ..domain.models import Reading


class Storage(Protocol):
    def write(self, readings: Iterable[Reading]) -> int:
        """Store readings; a timestamp already stored is kept. Returns rows added."""
        ...

    def latest(self) -> Reading | None: ...

    def range(self, from_ts: int, to_ts: int) -> list[Reading]:
        """Readings with from_ts <= ts < to_ts, oldest first."""
        ...
