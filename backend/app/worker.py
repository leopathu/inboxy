"""Dedicated standalone background worker entrypoint for Inboxy delivery & automation scheduling."""

from __future__ import annotations

import logging
import signal
import time

from app.core.config import settings
from app.db import database
from app.db.migrations import run_migrations
from app.services.delivery import process_pending_deliveries

logger = logging.getLogger("inboxy.worker")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

_RUNNING = True


def _handle_signal(_signum: int, _frame) -> None:  # type: ignore[no-untyped-def]
    global _RUNNING
    _RUNNING = False


def run_worker_forever(poll_seconds: int | None = None) -> None:
    """Poll database queues and execute pending deliveries cleanly until stopped."""
    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    database.Base.metadata.create_all(bind=database.engine)
    run_migrations(database.engine)

    interval = max(2, poll_seconds or settings.scheduler_poll_seconds)
    logger.info("Inboxy standalone worker started (poll_seconds=%s)", interval)

    while _RUNNING:
        try:
            with database.SessionLocal() as db:
                stats = process_pending_deliveries(db, batch_size=100)
                if any(stats.values()):
                    logger.info("Worker tick: %s", stats)
        except Exception as exc:
            logger.exception("Worker tick failed: %s", exc)
        time.sleep(interval)

    logger.info("Inboxy standalone worker stopped cleanly.")


if __name__ == "__main__":
    run_worker_forever()
