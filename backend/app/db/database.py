from __future__ import annotations

from collections.abc import Generator
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus, unquote, urlparse

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


def _build_engine(database_url: str) -> Engine:
    if database_url.startswith("sqlite"):
        if database_url.startswith("sqlite:///"):
            raw_path = database_url[len("sqlite:///") :]
            if raw_path and raw_path != ":memory:" and not raw_path.startswith("file:"):
                Path(raw_path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
        return create_engine(database_url, connect_args={"check_same_thread": False})
    return create_engine(database_url, pool_pre_ping=True)


engine: Engine = _build_engine(settings.database_url)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Base SQLAlchemy declarative model."""


def reconfigure_database(database_url: str) -> Engine:
    """Hot-swap the module SQLAlchemy engine and sessionmaker to a newly configured database."""
    global engine
    new_engine = _build_engine(database_url)
    old_engine = engine
    engine = new_engine
    settings.database_url = database_url
    SessionLocal.configure(bind=new_engine)
    if old_engine is not new_engine:
        old_engine.dispose()
    return new_engine


def compose_database_url(
    db_type: str,
    sqlite_path: str = "./inboxy_admin.db",
    pg_host: str = "localhost",
    pg_port: int = 5432,
    pg_database: str = "inboxy",
    pg_username: str = "postgres",
    pg_password: str = "",
    pg_sslmode: str = "prefer",
    mysql_host: str = "localhost",
    mysql_port: int = 3306,
    mysql_database: str = "inboxy",
    mysql_username: str = "root",
    mysql_password: str = "",
    custom_url: str = "",
) -> str:
    """Build a valid SQLAlchemy URL from structured installer database fields."""
    kind = db_type.strip().lower()
    if kind == "sqlite":
        cleaned = sqlite_path.strip() or "./inboxy_admin.db"
        if cleaned.startswith("sqlite:///"):
            return cleaned
        return f"sqlite:///{cleaned}"
    if kind == "postgresql":
        user = quote_plus(pg_username.strip() or "postgres")
        pw = f":{quote_plus(pg_password)}" if pg_password else ""
        host = pg_host.strip() or "localhost"
        db_name = pg_database.strip() or "inboxy"
        url = f"postgresql+psycopg://{user}{pw}@{host}:{int(pg_port)}/{db_name}"
        ssl = pg_sslmode.strip()
        if ssl and ssl != "prefer":
            url = f"{url}?sslmode={quote_plus(ssl)}"
        return url
    if kind == "mysql":
        user = quote_plus(mysql_username.strip() or "root")
        pw = f":{quote_plus(mysql_password)}" if mysql_password else ""
        host = mysql_host.strip() or "localhost"
        db_name = mysql_database.strip() or "inboxy"
        return f"mysql+pymysql://{user}{pw}@{host}:{int(mysql_port)}/{db_name}?charset=utf8mb4"
    raw = custom_url.strip()
    if not raw:
        raise ValueError("Custom database URL is required.")
    return raw


def mask_database_url(database_url: str) -> str:
    """Hide password credentials when echoing database URLs back to UI clients."""
    if database_url.startswith("sqlite"):
        return database_url
    parsed = urlparse(database_url)
    if parsed.password:
        netloc = parsed.netloc.replace(f":{parsed.password}@", ":********@", 1)
        return parsed._replace(netloc=netloc).geturl()
    return database_url


def extract_safe_db_defaults(database_url: str) -> dict[str, Any]:
    """Return non-secret connection fields parsed from DATABASE_URL for installer UI prefill."""
    defaults: dict[str, Any] = {
        "db_type": "postgresql",
        "sqlite_path": "./inboxy_admin.db",
        "pg_host": "localhost",
        "pg_port": 5432,
        "pg_database": "inboxy",
        "pg_username": "postgres",
        "mysql_host": "localhost",
        "mysql_port": 3306,
        "mysql_database": "inboxy",
        "mysql_username": "root",
    }
    if database_url.startswith("sqlite:///"):
        defaults["sqlite_path"] = database_url[len("sqlite:///") :] or "./inboxy_admin.db"
        return defaults

    parsed = urlparse(database_url)
    scheme = (parsed.scheme or "").lower()
    db_name = parsed.path.lstrip("/") or "inboxy"
    host = parsed.hostname or "localhost"
    user = unquote(parsed.username) if parsed.username else ""

    if scheme.startswith("postgresql"):
        defaults["db_type"] = "postgresql"
        defaults["pg_host"] = host
        defaults["pg_port"] = parsed.port or 5432
        defaults["pg_database"] = db_name
        if user:
            defaults["pg_username"] = user
    elif scheme.startswith("mysql"):
        defaults["db_type"] = "mysql"
        defaults["mysql_host"] = host
        defaults["mysql_port"] = parsed.port or 3306
        defaults["mysql_database"] = db_name
        if user:
            defaults["mysql_username"] = user
    return defaults


def test_database_connection(database_url: str) -> tuple[bool, str, str]:
    """Attempt a read-only SELECT 1 check on a target SQLAlchemy URL without changing active engine."""
    probe_engine: Engine | None = None
    try:
        probe_engine = _build_engine(database_url)
        dialect_name = probe_engine.dialect.name
        with probe_engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True, dialect_name, f"Successfully connected to {dialect_name} database."
    except Exception as exc:
        return False, database_url.split(":")[0], str(exc)[:300]
    finally:
        if probe_engine is not None:
            probe_engine.dispose()


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request and ensure closure."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
