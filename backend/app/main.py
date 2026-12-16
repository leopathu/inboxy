import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.endpoints import public_tracking
from app.api.v1.router import api_router
from app.core.config import settings
from app.db import database
from app.db.migrations import run_migrations
from app.db.seed import seed_database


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
                    with SessionLocal() as worker_db:
                        await asyncio.to_thread(process_pending_deliveries, worker_db)
                except Exception:
                    pass

    worker_task = asyncio.create_task(_worker_loop()) if settings.smtp_delivery_enabled else None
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

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    app.include_router(public_tracking.router)
    return app


app = create_app()
