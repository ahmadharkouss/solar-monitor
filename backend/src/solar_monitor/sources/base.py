"""DataSource port: anything that can produce normalised Readings.

The services, API and frontend only ever see ``Reading``. To add a local
Raspberry Pi + mpp-solar (PI30) source, implement this protocol and register
it in ``sources.make_source``.
"""

from __future__ import annotations

from datetime import date
from typing import Protocol

from ..domain.models import Reading


class DataSource(Protocol):
    name: str

    def fetch_latest(self) -> Reading | None:
        """Newest available reading, or None if the source has nothing."""
        ...

    def fetch_day(self, day: date) -> list[Reading]:
        """All readings for one local day. Sources without history return []."""
        ...


class SourceError(Exception):
    """A source failed in a way the poller should back off from."""


class RateLimited(SourceError):
    """The source asked us to slow down."""


class Unreachable(SourceError):
    """The source could not be reached (network); usually clears within minutes."""
