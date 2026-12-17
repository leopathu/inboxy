import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.api.v1.endpoints import public_tracking
from app.api.v1.router import api_router
from app.core.config import settings
from app.db import database
from app.db.database import get_db
from app.db.migrations import run_migrations
from app.db.seed import seed_database
from app.models.admin import Brand, BrandAutomation, EmailSendJob


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ensure tables exist, run versioned migrations, optionally seed demo data, and run delivery scheduler."""
    database.Base.metadata.create_all(bind=database.engine)
    run_migrations(database.engine)
    if settings.auto_seed_demo:
        with database.SessionLocal() as db:
            seed_database(db)

    stop_event = asyncio.Event()

    async def _worker_loop() -> None:
        from app.services.delivery import process_pending_deliveries

        while not stop_event.is_set():
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=max(settings.scheduler_poll_seconds, 5))
                break
            except TimeoutError:
                try:
                    with database.SessionLocal() as worker_db:
                        await asyncio.to_thread(process_pending_deliveries, worker_db)
                except Exception:
                    pass

    worker_enabled = settings.smtp_delivery_enabled and settings.embedded_worker
    worker_task = asyncio.create_task(_worker_loop()) if worker_enabled else None
    try:
        yield
    finally:
        stop_event.set()
        if worker_task is not None:
            worker_task.cancel()
            try:
                await worker_task
            except asyncio.CancelledError:
                pass


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        openapi_url=f"{settings.api_v1_prefix}/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/metrics", response_class=PlainTextResponse, include_in_schema=False)
    def prometheus_metrics(db: Session = Depends(get_db)) -> str:
        """Expose operational queue and deliverability metrics in Prometheus text exposition format."""
        queued = db.query(EmailSendJob).filter(EmailSendJob.status == "queued").count()
        sent = db.query(EmailSendJob).filter(EmailSendJob.status == "sent").count()
        bounced = db.query(EmailSendJob).filter(EmailSendJob.status == "bounced").count()
        failed = db.query(EmailSendJob).filter(EmailSendJob.status == "failed").count()
        brands_total = db.query(Brand).count()
        automations_active = (
            db.query(BrandAutomation).filter(BrandAutomation.status == "active").count()
        )
        lines = [
            "# HELP inboxy_jobs_queued Number of outbound emails currently queued.",
            "# TYPE inboxy_jobs_queued gauge",
            f"inboxy_jobs_queued {queued}",
            "# HELP inboxy_jobs_sent_total Total successfully dispatched emails.",
            "# TYPE inboxy_jobs_sent_total counter",
            f"inboxy_jobs_sent_total {sent}",
            "# HELP inboxy_jobs_bounced_total Total bounced email jobs.",
            "# TYPE inboxy_jobs_bounced_total counter",
            f"inboxy_jobs_bounced_total {bounced}",
            "# HELP inboxy_jobs_failed_total Total permanently failed email jobs.",
            "# TYPE inboxy_jobs_failed_total counter",
            f"inboxy_jobs_failed_total {failed}",
            "# HELP inboxy_brands_total Total configured tenant brands.",
            "# TYPE inboxy_brands_total gauge",
            f"inboxy_brands_total {brands_total}",
            "# HELP inboxy_automations_active Number of active automation workflows.",
            "# TYPE inboxy_automations_active gauge",
            f"inboxy_automations_active {automations_active}",
        ]
        return "\n".join(lines) + "\n"

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    app.include_router(public_tracking.router)
    return app


app = create_app()
