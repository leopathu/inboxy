from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.templates import (
    DEFAULT_DOUBLE_OPT_IN_MESSAGE,
    DEFAULT_DOUBLE_OPT_IN_SUBJECT,
    DEFAULT_GOODBYE_MESSAGE,
    DEFAULT_GOODBYE_SUBJECT,
    DEFAULT_THANK_YOU_MESSAGE,
    DEFAULT_THANK_YOU_SUBJECT,
)
from app.db.database import Base, SessionLocal, engine
from app.db.seed import seed_database


def _ensure_sqlite_columns() -> None:
    """Add new columns to pre-existing SQLite tables when upgrading locally."""
    if not settings.database_url.startswith("sqlite"):
        return
    migrations: list[tuple[str, str, str]] = [
        ("users", "password_hash", "ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NOT NULL DEFAULT ''"),
        ("brand_subscribers", "list_id", "ALTER TABLE brand_subscribers ADD COLUMN list_id INTEGER"),
        ("brand_subscribers", "mobile", "ALTER TABLE brand_subscribers ADD COLUMN mobile VARCHAR(40) NOT NULL DEFAULT ''"),
        (
            "brand_subscribers",
            "custom_fields_json",
            "ALTER TABLE brand_subscribers ADD COLUMN custom_fields_json TEXT NOT NULL DEFAULT '{}'",
        ),
        (
            "brand_lists",
            "subscribe_form_title",
            "ALTER TABLE brand_lists ADD COLUMN subscribe_form_title VARCHAR(160) NOT NULL DEFAULT 'Subscribe to updates'",
        ),
        (
            "brand_lists",
            "subscribe_form_description",
            "ALTER TABLE brand_lists ADD COLUMN subscribe_form_description TEXT NOT NULL DEFAULT 'Enter your details below to join this mailing list.'",
        ),
        (
            "brand_lists",
            "confirmation_redirect_url",
            "ALTER TABLE brand_lists ADD COLUMN confirmation_redirect_url VARCHAR(500) NOT NULL DEFAULT ''",
        ),
        (
            "brand_lists",
            "unsubscribe_redirect_url",
            "ALTER TABLE brand_lists ADD COLUMN unsubscribe_redirect_url VARCHAR(500) NOT NULL DEFAULT ''",
        ),
        (
            "brand_lists",
            "send_thank_you_email",
            "ALTER TABLE brand_lists ADD COLUMN send_thank_you_email BOOLEAN NOT NULL DEFAULT 1",
        ),
        (
            "brand_lists",
            "thank_you_subject",
            f"ALTER TABLE brand_lists ADD COLUMN thank_you_subject VARCHAR(200) NOT NULL DEFAULT '{DEFAULT_THANK_YOU_SUBJECT}'",
        ),
        (
            "brand_lists",
            "thank_you_message",
            "ALTER TABLE brand_lists ADD COLUMN thank_you_message TEXT NOT NULL DEFAULT ''",
        ),
        (
            "brand_lists",
            "double_opt_in_subject",
            f"ALTER TABLE brand_lists ADD COLUMN double_opt_in_subject VARCHAR(200) NOT NULL DEFAULT '{DEFAULT_DOUBLE_OPT_IN_SUBJECT}'",
        ),
        (
            "brand_lists",
            "double_opt_in_message",
            "ALTER TABLE brand_lists ADD COLUMN double_opt_in_message TEXT NOT NULL DEFAULT ''",
        ),
        (
            "brand_lists",
            "send_unsubscribe_email",
            "ALTER TABLE brand_lists ADD COLUMN send_unsubscribe_email BOOLEAN NOT NULL DEFAULT 1",
        ),
        (
            "brand_lists",
            "goodbye_subject",
            f"ALTER TABLE brand_lists ADD COLUMN goodbye_subject VARCHAR(200) NOT NULL DEFAULT '{DEFAULT_GOODBYE_SUBJECT}'",
        ),
        (
            "brand_lists",
            "goodbye_message",
            "ALTER TABLE brand_lists ADD COLUMN goodbye_message TEXT NOT NULL DEFAULT ''",
        ),
        (
            "brand_campaigns",
            "from_name",
            "ALTER TABLE brand_campaigns ADD COLUMN from_name VARCHAR(120) NOT NULL DEFAULT ''",
        ),
        (
            "brand_campaigns",
            "from_email",
            "ALTER TABLE brand_campaigns ADD COLUMN from_email VARCHAR(255) NOT NULL DEFAULT ''",
        ),
        (
            "brand_campaigns",
            "reply_to_email",
            "ALTER TABLE brand_campaigns ADD COLUMN reply_to_email VARCHAR(255) NOT NULL DEFAULT ''",
        ),
        (
            "brand_campaigns",
            "query_string",
            "ALTER TABLE brand_campaigns ADD COLUMN query_string VARCHAR(500) NOT NULL DEFAULT ''",
        ),
        (
            "brand_campaigns",
            "attachments_json",
            "ALTER TABLE brand_campaigns ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]'",
        ),
        (
            "brand_campaigns",
            "track_opens",
            "ALTER TABLE brand_campaigns ADD COLUMN track_opens BOOLEAN NOT NULL DEFAULT 1",
        ),
        (
            "brand_campaigns",
            "track_clicks",
            "ALTER TABLE brand_campaigns ADD COLUMN track_clicks BOOLEAN NOT NULL DEFAULT 1",
        ),
        (
            "brand_campaigns",
            "save_as_template",
            "ALTER TABLE brand_campaigns ADD COLUMN save_as_template BOOLEAN NOT NULL DEFAULT 0",
        ),
        (
            "brand_campaigns",
            "check_broken_links",
            "ALTER TABLE brand_campaigns ADD COLUMN check_broken_links BOOLEAN NOT NULL DEFAULT 0",
        ),
        (
            "brand_campaigns",
            "body_html",
            "ALTER TABLE brand_campaigns ADD COLUMN body_html TEXT NOT NULL DEFAULT ''",
        ),
        (
            "brand_campaigns",
            "plain_text",
            "ALTER TABLE brand_campaigns ADD COLUMN plain_text TEXT NOT NULL DEFAULT ''",
        ),
        (
            "brand_campaigns",
            "list_ids_json",
            "ALTER TABLE brand_campaigns ADD COLUMN list_ids_json TEXT NOT NULL DEFAULT '[]'",
        ),
        (
            "brand_campaigns",
            "scheduled_at",
            "ALTER TABLE brand_campaigns ADD COLUMN scheduled_at VARCHAR(64) NOT NULL DEFAULT ''",
        ),
        (
            "brand_lists",
            "is_segment",
            "ALTER TABLE brand_lists ADD COLUMN is_segment BOOLEAN NOT NULL DEFAULT 0",
        ),
        (
            "brand_lists",
            "segment_source_list_ids_json",
            "ALTER TABLE brand_lists ADD COLUMN segment_source_list_ids_json TEXT NOT NULL DEFAULT '[]'",
        ),
        (
            "brand_lists",
            "segment_events_json",
            "ALTER TABLE brand_lists ADD COLUMN segment_events_json TEXT NOT NULL DEFAULT '[]'",
        ),
    ]
    with engine.begin() as conn:
        for table, column, ddl in migrations:
            cols = {row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()}
            if column not in cols:
                conn.execute(text(ddl))
        conn.execute(
            text("UPDATE brand_subscribers SET status = 'active' WHERE status = 'subscribed'")
        )
        conn.execute(
            text("UPDATE brand_lists SET thank_you_message = :msg WHERE thank_you_message = ''"),
            {"msg": DEFAULT_THANK_YOU_MESSAGE},
        )
        conn.execute(
            text("UPDATE brand_lists SET double_opt_in_message = :msg WHERE double_opt_in_message = ''"),
            {"msg": DEFAULT_DOUBLE_OPT_IN_MESSAGE},
        )
        conn.execute(
            text("UPDATE brand_lists SET goodbye_message = :msg WHERE goodbye_message = ''"),
            {"msg": DEFAULT_GOODBYE_MESSAGE},
        )


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ensure tables exist and seed initial data on startup."""
    Base.metadata.create_all(bind=engine)
    _ensure_sqlite_columns()
    with SessionLocal() as db:
        seed_database(db)
    yield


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
    return app


app = create_app()
