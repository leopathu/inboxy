from __future__ import annotations

from datetime import datetime, timezone
import re

from sqlalchemy import Engine, inspect, text

from app.core.templates import (
    DEFAULT_DOUBLE_OPT_IN_MESSAGE,
    DEFAULT_DOUBLE_OPT_IN_SUBJECT,
    DEFAULT_GOODBYE_MESSAGE,
    DEFAULT_GOODBYE_SUBJECT,
    DEFAULT_THANK_YOU_MESSAGE,
    DEFAULT_THANK_YOU_SUBJECT,
)

LATEST_REVISION = "0004_v1_2_features"


def _add_column_if_missing(
    engine: Engine,
    table_name: str,
    column_name: str,
    sqlite_ddl: str,
    postgres_ddl: str | None = None,
) -> None:
    inspector = inspect(engine)
    if not inspector.has_table(table_name):
        return
    existing = {col["name"] for col in inspector.get_columns(table_name)}
    if column_name in existing:
        return
    ddl = sqlite_ddl if engine.dialect.name == "sqlite" else (postgres_ddl or sqlite_ddl)
    if engine.dialect.name == "mysql":
        ddl = re.sub(
            r"\bTEXT\s+NOT\s+NULL\s+DEFAULT\s+'[^']*'",
            "TEXT NULL",
            ddl,
            flags=re.IGNORECASE,
        )
    with engine.begin() as conn:
        conn.execute(text(ddl))


def _ensure_migrations_table(engine: Engine) -> None:
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version VARCHAR(64) PRIMARY KEY,
                    description VARCHAR(255) NOT NULL DEFAULT '',
                    applied_at VARCHAR(64) NOT NULL
                )
                """
            )
        )


def _applied_versions(engine: Engine) -> set[str]:
    _ensure_migrations_table(engine)
    with engine.begin() as conn:
        rows = conn.execute(text("SELECT version FROM schema_migrations")).fetchall()
    return {str(row[0]) for row in rows}


def _record_version(engine: Engine, version: str, description: str) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                INSERT INTO schema_migrations (version, description, applied_at)
                VALUES (:version, :description, :applied_at)
                """
            ),
            {"version": version, "description": description, "applied_at": now_iso},
        )


def _apply_0001_legacy_columns(engine: Engine) -> None:
    """Ensure baseline & Section 1-2 columns exist for legacy local databases."""
    columns: list[tuple[str, str, str, str | None]] = [
        (
            "users",
            "password_hash",
            "ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "users",
            "assigned_brand_id",
            "ALTER TABLE users ADD COLUMN assigned_brand_id INTEGER",
            None,
        ),
        (
            "brand_subscribers",
            "list_id",
            "ALTER TABLE brand_subscribers ADD COLUMN list_id INTEGER",
            None,
        ),
        (
            "brand_subscribers",
            "mobile",
            "ALTER TABLE brand_subscribers ADD COLUMN mobile VARCHAR(40) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_subscribers",
            "custom_fields_json",
            "ALTER TABLE brand_subscribers ADD COLUMN custom_fields_json TEXT NOT NULL DEFAULT '{}'",
            None,
        ),
        (
            "brand_lists",
            "subscribe_form_title",
            "ALTER TABLE brand_lists ADD COLUMN subscribe_form_title VARCHAR(160) NOT NULL DEFAULT 'Subscribe to updates'",
            None,
        ),
        (
            "brand_lists",
            "subscribe_form_description",
            "ALTER TABLE brand_lists ADD COLUMN subscribe_form_description TEXT NOT NULL DEFAULT 'Enter your details below to join this mailing list.'",
            None,
        ),
        (
            "brand_lists",
            "confirmation_redirect_url",
            "ALTER TABLE brand_lists ADD COLUMN confirmation_redirect_url VARCHAR(500) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_lists",
            "unsubscribe_redirect_url",
            "ALTER TABLE brand_lists ADD COLUMN unsubscribe_redirect_url VARCHAR(500) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_lists",
            "send_thank_you_email",
            "ALTER TABLE brand_lists ADD COLUMN send_thank_you_email BOOLEAN NOT NULL DEFAULT 1",
            "ALTER TABLE brand_lists ADD COLUMN send_thank_you_email BOOLEAN NOT NULL DEFAULT TRUE",
        ),
        (
            "brand_lists",
            "thank_you_subject",
            f"ALTER TABLE brand_lists ADD COLUMN thank_you_subject VARCHAR(200) NOT NULL DEFAULT '{DEFAULT_THANK_YOU_SUBJECT}'",
            None,
        ),
        (
            "brand_lists",
            "thank_you_message",
            "ALTER TABLE brand_lists ADD COLUMN thank_you_message TEXT NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_lists",
            "double_opt_in_subject",
            f"ALTER TABLE brand_lists ADD COLUMN double_opt_in_subject VARCHAR(200) NOT NULL DEFAULT '{DEFAULT_DOUBLE_OPT_IN_SUBJECT}'",
            None,
        ),
        (
            "brand_lists",
            "double_opt_in_message",
            "ALTER TABLE brand_lists ADD COLUMN double_opt_in_message TEXT NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_lists",
            "send_unsubscribe_email",
            "ALTER TABLE brand_lists ADD COLUMN send_unsubscribe_email BOOLEAN NOT NULL DEFAULT 1",
            "ALTER TABLE brand_lists ADD COLUMN send_unsubscribe_email BOOLEAN NOT NULL DEFAULT TRUE",
        ),
        (
            "brand_lists",
            "goodbye_subject",
            f"ALTER TABLE brand_lists ADD COLUMN goodbye_subject VARCHAR(200) NOT NULL DEFAULT '{DEFAULT_GOODBYE_SUBJECT}'",
            None,
        ),
        (
            "brand_lists",
            "goodbye_message",
            "ALTER TABLE brand_lists ADD COLUMN goodbye_message TEXT NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "from_name",
            "ALTER TABLE brand_campaigns ADD COLUMN from_name VARCHAR(120) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "from_email",
            "ALTER TABLE brand_campaigns ADD COLUMN from_email VARCHAR(255) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "reply_to_email",
            "ALTER TABLE brand_campaigns ADD COLUMN reply_to_email VARCHAR(255) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "query_string",
            "ALTER TABLE brand_campaigns ADD COLUMN query_string VARCHAR(500) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "attachments_json",
            "ALTER TABLE brand_campaigns ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]'",
            None,
        ),
        (
            "brand_campaigns",
            "track_opens",
            "ALTER TABLE brand_campaigns ADD COLUMN track_opens BOOLEAN NOT NULL DEFAULT 1",
            "ALTER TABLE brand_campaigns ADD COLUMN track_opens BOOLEAN NOT NULL DEFAULT TRUE",
        ),
        (
            "brand_campaigns",
            "track_clicks",
            "ALTER TABLE brand_campaigns ADD COLUMN track_clicks BOOLEAN NOT NULL DEFAULT 1",
            "ALTER TABLE brand_campaigns ADD COLUMN track_clicks BOOLEAN NOT NULL DEFAULT TRUE",
        ),
        (
            "brand_campaigns",
            "save_as_template",
            "ALTER TABLE brand_campaigns ADD COLUMN save_as_template BOOLEAN NOT NULL DEFAULT 0",
            "ALTER TABLE brand_campaigns ADD COLUMN save_as_template BOOLEAN NOT NULL DEFAULT FALSE",
        ),
        (
            "brand_campaigns",
            "check_broken_links",
            "ALTER TABLE brand_campaigns ADD COLUMN check_broken_links BOOLEAN NOT NULL DEFAULT 0",
            "ALTER TABLE brand_campaigns ADD COLUMN check_broken_links BOOLEAN NOT NULL DEFAULT FALSE",
        ),
        (
            "brand_campaigns",
            "body_html",
            "ALTER TABLE brand_campaigns ADD COLUMN body_html TEXT NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "plain_text",
            "ALTER TABLE brand_campaigns ADD COLUMN plain_text TEXT NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "list_ids_json",
            "ALTER TABLE brand_campaigns ADD COLUMN list_ids_json TEXT NOT NULL DEFAULT '[]'",
            None,
        ),
        (
            "brand_campaigns",
            "scheduled_at",
            "ALTER TABLE brand_campaigns ADD COLUMN scheduled_at VARCHAR(64) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_lists",
            "is_segment",
            "ALTER TABLE brand_lists ADD COLUMN is_segment BOOLEAN NOT NULL DEFAULT 0",
            "ALTER TABLE brand_lists ADD COLUMN is_segment BOOLEAN NOT NULL DEFAULT FALSE",
        ),
        (
            "brand_lists",
            "segment_source_list_ids_json",
            "ALTER TABLE brand_lists ADD COLUMN segment_source_list_ids_json TEXT NOT NULL DEFAULT '[]'",
            None,
        ),
        (
            "brand_lists",
            "segment_events_json",
            "ALTER TABLE brand_lists ADD COLUMN segment_events_json TEXT NOT NULL DEFAULT '[]'",
            None,
        ),
    ]
    for table_name, column_name, sqlite_ddl, postgres_ddl in columns:
        _add_column_if_missing(engine, table_name, column_name, sqlite_ddl, postgres_ddl)

    with engine.begin() as conn:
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


def _apply_0002_section3_enhancements(engine: Engine) -> None:
    """Add Brand SMTP mapping & Campaign A/B split testing columns."""
    columns: list[tuple[str, str, str, str | None]] = [
        (
            "brands",
            "smtp_server_id",
            "ALTER TABLE brands ADD COLUMN smtp_server_id INTEGER REFERENCES smtp_servers(id) ON DELETE SET NULL",
            None,
        ),
        (
            "brand_campaigns",
            "is_ab_test",
            "ALTER TABLE brand_campaigns ADD COLUMN is_ab_test BOOLEAN NOT NULL DEFAULT 0",
            "ALTER TABLE brand_campaigns ADD COLUMN is_ab_test BOOLEAN NOT NULL DEFAULT FALSE",
        ),
        (
            "brand_campaigns",
            "ab_variant_b_subject",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_variant_b_subject VARCHAR(200) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "ab_variant_b_body_html",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_variant_b_body_html TEXT NOT NULL DEFAULT ''",
            None,
        ),
        (
            "brand_campaigns",
            "ab_sample_percent",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_sample_percent INTEGER NOT NULL DEFAULT 20",
            None,
        ),
        (
            "brand_campaigns",
            "ab_winner_metric",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_winner_metric VARCHAR(24) NOT NULL DEFAULT 'open_rate'",
            None,
        ),
        (
            "brand_campaigns",
            "ab_winner_variant",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_winner_variant VARCHAR(8) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "email_send_jobs",
            "variant",
            "ALTER TABLE email_send_jobs ADD COLUMN variant VARCHAR(8) NOT NULL DEFAULT ''",
            None,
        ),
    ]
    for table_name, column_name, sqlite_ddl, postgres_ddl in columns:
        _add_column_if_missing(engine, table_name, column_name, sqlite_ddl, postgres_ddl)


def _apply_0003_installer_app_branding(engine: Engine) -> None:
    """Add WorkspaceSetting app_logo & is_installed columns and preserve pre-existing installed DBs."""
    columns: list[tuple[str, str, str, str | None]] = [
        (
            "workspace_settings",
            "app_logo",
            "ALTER TABLE workspace_settings ADD COLUMN app_logo TEXT NOT NULL DEFAULT ''",
            None,
        ),
        (
            "workspace_settings",
            "is_installed",
            "ALTER TABLE workspace_settings ADD COLUMN is_installed BOOLEAN NOT NULL DEFAULT 0",
            "ALTER TABLE workspace_settings ADD COLUMN is_installed BOOLEAN NOT NULL DEFAULT FALSE",
        ),
    ]
    for table_name, column_name, sqlite_ddl, postgres_ddl in columns:
        _add_column_if_missing(engine, table_name, column_name, sqlite_ddl, postgres_ddl)

    inspector = inspect(engine)
    if inspector.has_table("users") and inspector.has_table("workspace_settings"):
        with engine.begin() as conn:
            user_count = conn.execute(text("SELECT COUNT(*) FROM users")).scalar() or 0
            if user_count > 0:
                if engine.dialect.name == "sqlite":
                    conn.execute(text("UPDATE workspace_settings SET is_installed = 1 WHERE id = 1"))
                else:
                    conn.execute(text("UPDATE workspace_settings SET is_installed = TRUE WHERE id = 1"))


def _apply_0004_v1_2_features(engine: Engine) -> None:
    """Add v1.2.0 columns (AI provider link, TOTP MFA, Block builder, Auto A/B, Transactional job types)."""
    columns: list[tuple[str, str, str, str | None]] = [
        (
            "users",
            "totp_secret",
            "ALTER TABLE users ADD COLUMN totp_secret VARCHAR(128) NOT NULL DEFAULT ''",
            None,
        ),
        (
            "users",
            "totp_enabled",
            "ALTER TABLE users ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT 0",
            "ALTER TABLE users ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT FALSE",
        ),
        (
            "brands",
            "ai_provider_id",
            "ALTER TABLE brands ADD COLUMN ai_provider_id INTEGER REFERENCES ai_providers(id) ON DELETE SET NULL",
            None,
        ),
        (
            "brand_campaigns",
            "ab_wait_hours",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_wait_hours INTEGER NOT NULL DEFAULT 4",
            None,
        ),
        (
            "brand_campaigns",
            "ab_eval_at",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_eval_at DATETIME",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_eval_at TIMESTAMP WITH TIME ZONE",
        ),
        (
            "brand_campaigns",
            "ab_auto_pick_winner",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_auto_pick_winner BOOLEAN NOT NULL DEFAULT 0",
            "ALTER TABLE brand_campaigns ADD COLUMN ab_auto_pick_winner BOOLEAN NOT NULL DEFAULT FALSE",
        ),
        (
            "brand_campaigns",
            "blocks_json",
            "ALTER TABLE brand_campaigns ADD COLUMN blocks_json TEXT NOT NULL DEFAULT '[]'",
            None,
        ),
        (
            "brand_campaigns",
            "timezone_send_local",
            "ALTER TABLE brand_campaigns ADD COLUMN timezone_send_local BOOLEAN NOT NULL DEFAULT 0",
            "ALTER TABLE brand_campaigns ADD COLUMN timezone_send_local BOOLEAN NOT NULL DEFAULT FALSE",
        ),
        (
            "brand_templates",
            "blocks_json",
            "ALTER TABLE brand_templates ADD COLUMN blocks_json TEXT NOT NULL DEFAULT '[]'",
            None,
        ),
        (
            "email_send_jobs",
            "job_type",
            "ALTER TABLE email_send_jobs ADD COLUMN job_type VARCHAR(24) NOT NULL DEFAULT 'campaign'",
            None,
        ),
        (
            "email_send_jobs",
            "idempotency_key",
            "ALTER TABLE email_send_jobs ADD COLUMN idempotency_key VARCHAR(128) NOT NULL DEFAULT ''",
            None,
        ),
    ]
    for table_name, column_name, sqlite_ddl, postgres_ddl in columns:
        _add_column_if_missing(engine, table_name, column_name, sqlite_ddl, postgres_ddl)


def run_migrations(engine: Engine) -> list[str]:
    """Run any unapplied schema revisions idempotently and return newly applied version IDs."""
    applied = _applied_versions(engine)
    newly_applied: list[str] = []

    steps: list[tuple[str, str, callable]] = [
        ("0001_initial_schema", "Baseline Inboxy schema & legacy column backfill", _apply_0001_legacy_columns),
        ("0002_section3_enhancements", "Brand SMTP mapping and A/B split testing columns", _apply_0002_section3_enhancements),
        ("0003_installer_app_branding", "Installer status and custom app logo columns", _apply_0003_installer_app_branding),
        ("0004_v1_2_features", "AI providers, copilot, DKIM/webhooks, block builder, auto A/B & MFA", _apply_0004_v1_2_features),
    ]
    for version, description, fn in steps:
        if version not in applied:
            fn(engine)
            _record_version(engine, version, description)
            newly_applied.append(version)

    return newly_applied
