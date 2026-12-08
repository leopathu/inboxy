from zoneinfo import available_timezones

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import generate_api_key, hash_password
from app.db.database import get_db
from app.models.admin import ActivityLog, SmtpServer, SystemSetting, utc_now
from app.schemas.admin import (
    SmtpServerCollectionResponse,
    SmtpServerCreate,
    SmtpServerRead,
    SmtpServerUpdate,
    SmtpTestConnectionResponse,
    SystemSettingRead,
    SystemSettingUpdate,
)

router = APIRouter(prefix="/system-settings", tags=["system-settings"])

VALID_TIMEZONES = available_timezones() | {"UTC"}


def _to_read_model(setting: SystemSetting) -> SystemSettingRead:
    return SystemSettingRead(
        id=setting.id,
        company=setting.company,
        name=setting.name,
        email=setting.email,
        has_password=bool(setting.password_hash),
        timezone=setting.timezone,
        api_key=setting.api_key,
        updated_at=setting.updated_at,
    )


def _get_or_create_system_settings(db: Session) -> SystemSetting:
    setting = db.query(SystemSetting).filter(SystemSetting.id == 1).first()
    if setting is None:
        setting = SystemSetting(
            id=1,
            api_key=generate_api_key(),
        )
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return setting


@router.get("", response_model=SystemSettingRead)
def get_system_settings(db: Session = Depends(get_db)) -> SystemSettingRead:
    """Retrieve the singleton system settings profile and API key."""
    setting = _get_or_create_system_settings(db)
    return _to_read_model(setting)


@router.put("", response_model=SystemSettingRead)
def update_system_settings(
    payload: SystemSettingUpdate, db: Session = Depends(get_db)
) -> SystemSettingRead:
    """Update system profile, password, timezone, and API key."""
    tz = payload.timezone.strip()
    if tz not in VALID_TIMEZONES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Unsupported timezone '{tz}'. Please select a valid IANA timezone.",
        )

    if payload.password is not None and payload.password.strip() != "":
        if len(payload.password) < 8:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Password must be at least 8 characters long.",
            )

    setting = _get_or_create_system_settings(db)
    setting.company = payload.company.strip()
    setting.name = payload.name.strip()
    setting.email = payload.email.lower()
    setting.timezone = tz

    password_updated = False
    if payload.password is not None and payload.password.strip() != "":
        setting.password_hash = hash_password(payload.password)
        password_updated = True

    if payload.api_key is not None and payload.api_key.strip() != "":
        setting.api_key = payload.api_key.strip()

    setting.updated_at = utc_now()

    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Updated system settings",
            target=setting.company,
            status="success",
            details=(
                f"Timezone={setting.timezone}, "
                f"password={'rotated' if password_updated else 'unchanged'}."
            ),
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(setting)
    return _to_read_model(setting)


def _mask_secret(secret: str) -> str:
    if not secret:
        return ""
    if len(secret) <= 4:
        return "•" * len(secret)
    return f"••••••••{secret[-4:]}"


def _serialize_smtp_server(server: SmtpServer) -> SmtpServerRead:
    return SmtpServerRead(
        id=server.id,
        name=server.name,
        provider=server.provider,  # type: ignore[arg-type]
        host=server.host,
        port=server.port,
        encryption=server.encryption,  # type: ignore[arg-type]
        region=server.region,
        username=server.username,
        from_email=server.from_email,
        rate_limit_per_hour=server.rate_limit_per_hour,
        is_default=server.is_default,
        is_active=server.is_active,
        has_password=bool(server.password_secret),
        password_masked=_mask_secret(server.password_secret),
        created_at=server.created_at,
        updated_at=server.updated_at,
    )


def _clear_other_defaults(exclude_id: int | None, db: Session) -> None:
    query = db.query(SmtpServer).filter(SmtpServer.is_default.is_(True))
    if exclude_id is not None:
        query = query.filter(SmtpServer.id != exclude_id)
    for other in query.all():
        other.is_default = False


@router.get("/smtp-servers", response_model=SmtpServerCollectionResponse)
def list_smtp_servers(db: Session = Depends(get_db)) -> SmtpServerCollectionResponse:
    """List configured SMTP servers in System Settings."""
    servers = (
        db.query(SmtpServer)
        .order_by(SmtpServer.is_default.desc(), SmtpServer.created_at.desc(), SmtpServer.id.desc())
        .all()
    )
    default_id = next((srv.id for srv in servers if srv.is_default), None)
    return SmtpServerCollectionResponse(
        items=[_serialize_smtp_server(srv) for srv in servers],
        total=len(servers),
        default_server_id=default_id,
    )


@router.post("/smtp-servers", response_model=SmtpServerRead, status_code=status.HTTP_201_CREATED)
def create_smtp_server(
    payload: SmtpServerCreate, db: Session = Depends(get_db)
) -> SmtpServerRead:
    """Add a new SMTP relay server (Amazon SES, SendGrid, Mailgun, etc.)."""
    existing_count = db.query(SmtpServer).count()
    should_default = payload.is_default or existing_count == 0
    if should_default:
        _clear_other_defaults(None, db)

    now = utc_now()
    server = SmtpServer(
        name=payload.name.strip(),
        provider=payload.provider,
        host=payload.host.strip(),
        port=payload.port,
        encryption=payload.encryption,
        region=payload.region.strip(),
        username=payload.username.strip(),
        password_secret=payload.password.strip(),
        from_email=payload.from_email.strip().lower(),
        rate_limit_per_hour=payload.rate_limit_per_hour,
        is_default=should_default,
        is_active=payload.is_active,
        created_at=now,
        updated_at=now,
    )
    db.add(server)
    setting = _get_or_create_system_settings(db)
    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Added SMTP server",
            target=f"{server.name} ({server.provider})",
            status="success",
            details=f"Endpoint={server.host}:{server.port}, tls={server.encryption}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(server)
    return _serialize_smtp_server(server)


@router.patch("/smtp-servers/{server_id}", response_model=SmtpServerRead)
def update_smtp_server(
    server_id: int, payload: SmtpServerUpdate, db: Session = Depends(get_db)
) -> SmtpServerRead:
    """Edit an existing SMTP server configuration."""
    server = db.query(SmtpServer).filter(SmtpServer.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SMTP server not found.")

    if payload.is_default:
        _clear_other_defaults(server.id, db)

    server.name = payload.name.strip()
    server.provider = payload.provider
    server.host = payload.host.strip()
    server.port = payload.port
    server.encryption = payload.encryption
    server.region = payload.region.strip()
    server.username = payload.username.strip()
    if payload.password is not None and payload.password.strip() != "":
        server.password_secret = payload.password.strip()
    server.from_email = payload.from_email.strip().lower()
    server.rate_limit_per_hour = payload.rate_limit_per_hour
    server.is_default = payload.is_default
    server.is_active = payload.is_active
    server.updated_at = utc_now()

    setting = _get_or_create_system_settings(db)
    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Updated SMTP server",
            target=f"{server.name} ({server.provider})",
            status="success",
            details=f"Endpoint={server.host}:{server.port}, active={server.is_active}.",
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(server)
    return _serialize_smtp_server(server)


@router.post("/smtp-servers/{server_id}/set-default", response_model=SmtpServerRead)
def set_default_smtp_server(server_id: int, db: Session = Depends(get_db)) -> SmtpServerRead:
    """Mark an SMTP server as the default system relay."""
    server = db.query(SmtpServer).filter(SmtpServer.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SMTP server not found.")

    _clear_other_defaults(server.id, db)
    server.is_default = True
    server.is_active = True
    server.updated_at = utc_now()
    db.commit()
    db.refresh(server)
    return _serialize_smtp_server(server)


@router.post("/smtp-servers/{server_id}/test", response_model=SmtpTestConnectionResponse)
def test_smtp_server(server_id: int, db: Session = Depends(get_db)) -> SmtpTestConnectionResponse:
    """Validate SMTP server host, port, encryption, and credentials."""
    server = db.query(SmtpServer).filter(SmtpServer.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SMTP server not found.")

    issues: list[str] = []
    if "." not in server.host and server.host != "localhost":
        issues.append("SMTP host does not look like a valid hostname.")
    if server.encryption in {"tls", "ssl"} and server.port == 25:
        issues.append("Port 25 typically does not use implicit TLS/SSL; consider 587 or 465.")
    if not server.username or not server.password_secret:
        issues.append("SMTP username or password/API key is missing.")

    ok = len(issues) == 0
    msg = (
        f"Configuration verified for {server.name} ({server.host}:{server.port}, {server.encryption.upper()})."
        if ok
        else " ".join(issues)
    )

    setting = _get_or_create_system_settings(db)
    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Verified SMTP server config",
            target=f"{server.name} ({server.host}:{server.port})",
            status="success" if ok else "warning",
            details=msg,
            created_at=utc_now(),
        )
    )
    db.commit()
    return SmtpTestConnectionResponse(
        ok=ok,
        server_id=server.id,
        provider=server.provider,  # type: ignore[arg-type]
        host=server.host,
        port=server.port,
        encryption=server.encryption,  # type: ignore[arg-type]
        message=msg,
    )


@router.delete("/smtp-servers/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_smtp_server(server_id: int, db: Session = Depends(get_db)) -> None:
    """Delete an SMTP server configuration."""
    server = db.query(SmtpServer).filter(SmtpServer.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SMTP server not found.")

    was_default = server.is_default
    name = server.name
    provider = server.provider
    db.delete(server)
    db.flush()

    if was_default:
        fallback = db.query(SmtpServer).order_by(SmtpServer.id.asc()).first()
        if fallback:
            fallback.is_default = True

    setting = _get_or_create_system_settings(db)
    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Deleted SMTP server",
            target=f"{name} ({provider})",
            status="warning",
            details="SMTP server removed from System Settings.",
            created_at=utc_now(),
        )
    )
    db.commit()


@router.post("/rotate-api-key", response_model=SystemSettingRead)
def rotate_system_api_key(db: Session = Depends(get_db)) -> SystemSettingRead:
    """Generate a new API key and record the rotation in the audit trail."""
    setting = _get_or_create_system_settings(db)
    setting.api_key = generate_api_key()
    setting.updated_at = utc_now()

    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Rotated system API key",
            target=setting.company,
            status="warning",
            details="Generated a new system API key via System Settings.",
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(setting)
    return _to_read_model(setting)


def _mask_secret(secret: str) -> str:
    if not secret:
        return ""
    if len(secret) <= 4:
        return "•" * len(secret)
    return f"••••••••{secret[-4:]}"


def _serialize_smtp_server(server: SmtpServer) -> SmtpServerRead:
    return SmtpServerRead(
        id=server.id,
        name=server.name,
        provider=server.provider,  # type: ignore[arg-type]
        host=server.host,
        port=server.port,
        encryption=server.encryption,  # type: ignore[arg-type]
        region=server.region,
        username=server.username,
        from_email=server.from_email,
        rate_limit_per_hour=server.rate_limit_per_hour,
        is_default=server.is_default,
        is_active=server.is_active,
        has_password=bool(server.password_secret),
        password_masked=_mask_secret(server.password_secret),
        created_at=server.created_at,
        updated_at=server.updated_at,
    )


def _clear_other_defaults(exclude_id: int | None, db: Session) -> None:
    query = db.query(SmtpServer).filter(SmtpServer.is_default.is_(True))
    if exclude_id is not None:
        query = query.filter(SmtpServer.id != exclude_id)
    for other in query.all():
        other.is_default = False


@router.get("/smtp-servers", response_model=SmtpServerCollectionResponse)
def list_smtp_servers(db: Session = Depends(get_db)) -> SmtpServerCollectionResponse:
    """List configured SMTP servers in System Settings."""
    servers = (
        db.query(SmtpServer)
        .order_by(SmtpServer.is_default.desc(), SmtpServer.created_at.desc(), SmtpServer.id.desc())
        .all()
    )
    default_id = next((srv.id for srv in servers if srv.is_default), None)
    return SmtpServerCollectionResponse(
        items=[_serialize_smtp_server(srv) for srv in servers],
        total=len(servers),
        default_server_id=default_id,
    )


@router.post("/smtp-servers", response_model=SmtpServerRead, status_code=status.HTTP_201_CREATED)
def create_smtp_server(
    payload: SmtpServerCreate, db: Session = Depends(get_db)
) -> SmtpServerRead:
    """Add a new SMTP relay server (Amazon SES, SendGrid, Mailgun, etc.)."""
    existing_count = db.query(SmtpServer).count()
    should_default = payload.is_default or existing_count == 0
    if should_default:
        _clear_other_defaults(None, db)

    now = utc_now()
    server = SmtpServer(
        name=payload.name.strip(),
        provider=payload.provider,
        host=payload.host.strip(),
        port=payload.port,
        encryption=payload.encryption,
        region=payload.region.strip(),
        username=payload.username.strip(),
        password_secret=payload.password.strip(),
        from_email=payload.from_email.strip().lower(),
        rate_limit_per_hour=payload.rate_limit_per_hour,
        is_default=should_default,
        is_active=payload.is_active,
        created_at=now,
        updated_at=now,
    )
    db.add(server)
    setting = _get_or_create_system_settings(db)
    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Added SMTP server",
            target=f"{server.name} ({server.provider})",
            status="success",
            details=f"Endpoint={server.host}:{server.port}, tls={server.encryption}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(server)
    return _serialize_smtp_server(server)


@router.patch("/smtp-servers/{server_id}", response_model=SmtpServerRead)
def update_smtp_server(
    server_id: int, payload: SmtpServerUpdate, db: Session = Depends(get_db)
) -> SmtpServerRead:
    """Edit an existing SMTP server configuration."""
    server = db.query(SmtpServer).filter(SmtpServer.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SMTP server not found.")

    if payload.is_default:
        _clear_other_defaults(server.id, db)

    server.name = payload.name.strip()
    server.provider = payload.provider
    server.host = payload.host.strip()
    server.port = payload.port
    server.encryption = payload.encryption
    server.region = payload.region.strip()
    server.username = payload.username.strip()
    if payload.password is not None and payload.password.strip() != "":
        server.password_secret = payload.password.strip()
    server.from_email = payload.from_email.strip().lower()
    server.rate_limit_per_hour = payload.rate_limit_per_hour
    server.is_default = payload.is_default
    server.is_active = payload.is_active
    server.updated_at = utc_now()

    setting = _get_or_create_system_settings(db)
    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Updated SMTP server",
            target=f"{server.name} ({server.provider})",
            status="success",
            details=f"Endpoint={server.host}:{server.port}, active={server.is_active}.",
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(server)
    return _serialize_smtp_server(server)


@router.post("/smtp-servers/{server_id}/set-default", response_model=SmtpServerRead)
def set_default_smtp_server(server_id: int, db: Session = Depends(get_db)) -> SmtpServerRead:
    """Mark an SMTP server as the default system relay."""
    server = db.query(SmtpServer).filter(SmtpServer.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SMTP server not found.")

    _clear_other_defaults(server.id, db)
    server.is_default = True
    server.is_active = True
    server.updated_at = utc_now()
    db.commit()
    db.refresh(server)
    return _serialize_smtp_server(server)


@router.post("/smtp-servers/{server_id}/test", response_model=SmtpTestConnectionResponse)
def test_smtp_server(server_id: int, db: Session = Depends(get_db)) -> SmtpTestConnectionResponse:
    """Validate SMTP server host, port, encryption, and credentials."""
    server = db.query(SmtpServer).filter(SmtpServer.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SMTP server not found.")

    issues: list[str] = []
    if "." not in server.host and server.host != "localhost":
        issues.append("SMTP host does not look like a valid hostname.")
    if server.encryption in {"tls", "ssl"} and server.port == 25:
        issues.append("Port 25 typically does not use implicit TLS/SSL; consider 587 or 465.")
    if not server.username or not server.password_secret:
        issues.append("SMTP username or password/API key is missing.")

    ok = len(issues) == 0
    msg = (
        f"Configuration verified for {server.name} ({server.host}:{server.port}, {server.encryption.upper()})."
        if ok
        else " ".join(issues)
    )

    setting = _get_or_create_system_settings(db)
    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Verified SMTP server config",
            target=f"{server.name} ({server.host}:{server.port})",
            status="success" if ok else "warning",
            details=msg,
            created_at=utc_now(),
        )
    )
    db.commit()
    return SmtpTestConnectionResponse(
        ok=ok,
        server_id=server.id,
        provider=server.provider,  # type: ignore[arg-type]
        host=server.host,
        port=server.port,
        encryption=server.encryption,  # type: ignore[arg-type]
        message=msg,
    )


@router.delete("/smtp-servers/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_smtp_server(server_id: int, db: Session = Depends(get_db)) -> None:
    """Delete an SMTP server configuration."""
    server = db.query(SmtpServer).filter(SmtpServer.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SMTP server not found.")

    was_default = server.is_default
    name = server.name
    provider = server.provider
    db.delete(server)
    db.flush()

    if was_default:
        fallback = db.query(SmtpServer).order_by(SmtpServer.id.asc()).first()
        if fallback:
            fallback.is_default = True

    setting = _get_or_create_system_settings(db)
    db.add(
        ActivityLog(
            actor_name=setting.name,
            actor_email=setting.email,
            action="Deleted SMTP server",
            target=f"{name} ({provider})",
            status="warning",
            details="SMTP server removed from System Settings.",
            created_at=utc_now(),
        )
    )
    db.commit()
