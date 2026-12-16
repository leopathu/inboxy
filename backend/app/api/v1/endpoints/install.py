from __future__ import annotations

import os
import secrets
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session, sessionmaker

from app.api.v1.endpoints.settings import _validate_app_logo
from app.core.config import save_runtime_config, settings
from app.core.security import create_access_token, generate_api_key, hash_password
from app.db import database
from app.db.database import (
    Base,
    _build_engine,
    compose_database_url,
    extract_safe_db_defaults,
    get_db,
    mask_database_url,
    reconfigure_database,
    test_database_connection,
)
from app.db.migrations import run_migrations
from app.db.seed import seed_database
from app.models.admin import (
    ActivityLog,
    SystemSetting,
    User,
    WorkspaceSetting,
    utc_now,
)
from app.schemas.admin import (
    AuthUserRead,
    DatabaseConfigPayload,
    InstallCompleteRequest,
    InstallCompleteResponse,
    InstallStatusResponse,
    InstallTestDatabaseResponse,
)

router = APIRouter(prefix="/install", tags=["install"])

_DEFAULT_DEV_SECRET = "inboxy-dev-secret-key-change-in-production"


def _is_already_installed(db: Session) -> bool:
    ws = db.query(WorkspaceSetting).filter(WorkspaceSetting.id == 1).first()
    if ws is not None and ws.is_installed:
        return True
    return db.query(User).count() > 0


def _build_url_or_422(db_cfg: DatabaseConfigPayload) -> str:
    if db_cfg.use_configured_env_db and os.environ.get("DATABASE_URL"):
        return settings.database_url
    try:
        return compose_database_url(
            db_type=db_cfg.db_type,
            sqlite_path=db_cfg.sqlite_path,
            pg_host=db_cfg.pg_host,
            pg_port=db_cfg.pg_port,
            pg_database=db_cfg.pg_database,
            pg_username=db_cfg.pg_username,
            pg_password=db_cfg.pg_password,
            pg_sslmode=db_cfg.pg_sslmode,
            mysql_host=db_cfg.mysql_host,
            mysql_port=db_cfg.mysql_port,
            mysql_database=db_cfg.mysql_database,
            mysql_username=db_cfg.mysql_username,
            mysql_password=db_cfg.mysql_password,
            custom_url=db_cfg.custom_url,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


def _default_sqlite_path() -> str:
    raw = settings.database_url
    if raw.startswith("sqlite:///"):
        return raw[len("sqlite:///") :] or "./inboxy_admin.db"
    return "./inboxy_admin.db"


@router.get("/status", response_model=InstallStatusResponse)
def get_install_status(db: Session = Depends(get_db)) -> InstallStatusResponse:
    """Return installation state and public portal branding (Application Name & Logo)."""
    installed = _is_already_installed(db)
    ws = db.query(WorkspaceSetting).filter(WorkspaceSetting.id == 1).first()
    app_name = ws.workspace_name if ws is not None and ws.workspace_name.strip() else "Inboxy"
    app_logo = ws.app_logo if ws is not None else ""
    dialect = db.get_bind().dialect.name
    env_configured = bool(os.environ.get("DATABASE_URL"))
    return InstallStatusResponse(
        installed=installed,
        app_name=app_name,
        app_logo=app_logo,
        current_database_dialect=dialect,
        sqlite_default_path=_default_sqlite_path(),
        env_database_configured=env_configured,
        masked_database_url=mask_database_url(settings.database_url) if env_configured else "",
        default_db_config=extract_safe_db_defaults(settings.database_url),
    )


@router.post("/test-database", response_model=InstallTestDatabaseResponse)
def test_install_database(
    payload: DatabaseConfigPayload,
    db: Session = Depends(get_db),
) -> InstallTestDatabaseResponse:
    """Validate database connectivity during first-run setup before installing."""
    if _is_already_installed(db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Application is already installed.",
        )

    target_url = _build_url_or_422(payload)
    ok, dialect, message = test_database_connection(target_url)
    return InstallTestDatabaseResponse(
        ok=ok,
        dialect=dialect,
        masked_url=mask_database_url(target_url),
        message=message,
    )


def _populate_installed_database(
    target_db: Session,
    payload: InstallCompleteRequest,
    cleaned_logo: str,
) -> tuple[User, WorkspaceSetting]:
    now = utc_now()
    if payload.seed_demo_data:
        seed_database(target_db)

    admin_email = payload.admin_email.strip().lower()
    admin_name = payload.admin_name.strip()
    pw_hash = hash_password(payload.admin_password)

    ws = target_db.query(WorkspaceSetting).filter(WorkspaceSetting.id == 1).first()
    if ws is None:
        ws = WorkspaceSetting(id=1)
        target_db.add(ws)

    ws.workspace_name = payload.app_name.strip()
    ws.app_logo = cleaned_logo
    ws.support_email = payload.support_email.strip().lower()
    ws.maintenance_mode = False
    ws.require_mfa = payload.require_mfa
    ws.audit_retention_days = 90
    ws.is_installed = True
    ws.updated_at = now

    sys_setting = target_db.query(SystemSetting).filter(SystemSetting.id == 1).first()
    if sys_setting is None:
        sys_setting = SystemSetting(id=1)
        target_db.add(sys_setting)

    sys_setting.company = payload.company.strip() or payload.app_name.strip()
    sys_setting.name = admin_name
    sys_setting.email = admin_email
    sys_setting.password_hash = pw_hash
    sys_setting.timezone = payload.timezone.strip() or "UTC"
    if not sys_setting.api_key:
        sys_setting.api_key = generate_api_key()
    sys_setting.updated_at = now

    admin_user = (
        target_db.query(User)
        .filter(func.lower(User.email) == admin_email)
        .first()
    )
    if admin_user is None:
        admin_user = User(
            name=admin_name,
            email=admin_email,
            role="admin",
            status="active",
            department="Platform",
            password_hash=pw_hash,
            assigned_brand_id=None,
            last_active=now,
            created_at=now,
        )
        target_db.add(admin_user)
    else:
        admin_user.name = admin_name
        admin_user.role = "admin"
        admin_user.status = "active"
        admin_user.password_hash = pw_hash
        admin_user.assigned_brand_id = None
        admin_user.last_active = now

    target_db.flush()

    target_db.add(
        ActivityLog(
            actor_name=admin_name,
            actor_email=admin_email,
            action="Completed initial application installation",
            target=ws.workspace_name,
            status="success",
            details=f"Timezone={sys_setting.timezone}, DemoSeed={payload.seed_demo_data}.",
            created_at=now,
        )
    )
    target_db.commit()
    target_db.refresh(admin_user)
    target_db.refresh(ws)
    return admin_user, ws


def _normalize_sqlite_compare(url: str) -> str:
    if url.startswith("sqlite:///"):
        raw = url[len("sqlite:///") :]
        if raw and raw != ":memory:":
            return f"sqlite:///{Path(raw).expanduser().resolve()}"
    return url


@router.post(
    "/complete",
    response_model=InstallCompleteResponse,
    status_code=status.HTTP_201_CREATED,
)
def complete_installation(
    payload: InstallCompleteRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> InstallCompleteResponse:
    """Provision database schema, app branding, system settings, and Super Admin account."""
    if _is_already_installed(db):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Application is already installed.",
        )

    cleaned_logo = _validate_app_logo(payload.app_logo)
    target_url = _build_url_or_422(payload.database)

    ok, _, message = test_database_connection(target_url)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Database connection failed: {message}",
        )

    if settings.secret_key == _DEFAULT_DEV_SECRET or len(settings.secret_key) < 16:
        settings.secret_key = secrets.token_urlsafe(48)

    current_bind_url = str(db.get_bind().url)
    is_same_target = _normalize_sqlite_compare(current_bind_url) == _normalize_sqlite_compare(target_url)
    using_global_engine = db.get_bind() is database.engine

    if is_same_target:
        current_engine = db.get_bind()
        Base.metadata.create_all(bind=current_engine)
        run_migrations(current_engine)
        admin_user, ws = _populate_installed_database(db, payload, cleaned_logo)
    else:
        if using_global_engine:
            target_engine = reconfigure_database(target_url)
        else:
            target_engine = _build_engine(target_url)

        Base.metadata.create_all(bind=target_engine)
        run_migrations(target_engine)
        TargetSession = sessionmaker(autocommit=False, autoflush=False, bind=target_engine)
        with TargetSession() as target_db:
            admin_user, ws = _populate_installed_database(target_db, payload, cleaned_logo)

        # If running under a separate injected test session, also mark current session installed
        if not using_global_engine:
            existing_ws = db.query(WorkspaceSetting).filter(WorkspaceSetting.id == 1).first()
            if existing_ws is None:
                existing_ws = WorkspaceSetting(id=1)
                db.add(existing_ws)
            existing_ws.workspace_name = ws.workspace_name
            existing_ws.app_logo = ws.app_logo
            existing_ws.support_email = ws.support_email
            existing_ws.is_installed = True
            db.commit()
            target_engine.dispose()

    settings.app_name = payload.app_name.strip()
    save_runtime_config(
        {
            "app_name": payload.app_name.strip(),
            "database_url": target_url,
            "secret_key": settings.secret_key,
        }
    )

    token = create_access_token(
        {
            "sub": str(admin_user.id),
            "email": admin_user.email,
            "role": "admin",
            "typ": "user",
        }
    )
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=settings.access_token_ttl_minutes * 60,
    )

    return InstallCompleteResponse(
        installed=True,
        app_name=ws.workspace_name,
        app_logo=ws.app_logo,
        masked_database_url=mask_database_url(target_url),
        access_token=token,
        user=AuthUserRead(
            kind="user",
            user_id=admin_user.id,
            email=admin_user.email,
            name=admin_user.name,
            role="admin",
            assigned_brand_id=None,
        ),
    )
