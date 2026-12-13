"""Command line entry point.

  solar-monitor serve          API + dashboard (+ embedded poller if configured)
  solar-monitor poll [--once]  poller only
  solar-monitor sample [--all] save redacted raw cloud responses to samples/

Also runnable as ``python -m solar_monitor ...``.
"""

from __future__ import annotations

import argparse
import logging
import sys

from .config import load_settings


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="solar-monitor")
    ap.add_argument("--config", help="path to config.yaml (default: backend/config.yaml)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("serve", help="run the API and dashboard")
    p_poll = sub.add_parser("poll", help="run the poller only")
    p_poll.add_argument("--once", action="store_true", help="one poll, then exit")
    p_sample = sub.add_parser("sample", help="save redacted raw cloud responses")
    p_sample.add_argument("--all", action="store_true", help="also save the other views")
    args = ap.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = load_settings(args.config)

    if args.cmd == "serve":
        import uvicorn

        from .api.app import create_app

        uvicorn.run(create_app(settings), host=settings.api.host, port=settings.api.port)
    elif args.cmd == "poll":
        from .services.poller import Poller
        from .sources import make_source
        from .storage import make_storage

        poller = Poller(make_source(settings), make_storage(settings), settings.poller, settings.timezone)
        poller.poll_once() if args.once else poller.run()
    elif args.cmd == "sample":
        from .tools.fetch_sample import run

        return run(settings, include_all=args.all)
    return 0


if __name__ == "__main__":
    sys.exit(main())
