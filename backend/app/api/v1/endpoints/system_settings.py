from zoneinfo import available_timezones

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import generate_api_key, hash_password
from app.db.database import get_db
from app.models.admin import ActivityLog, SystemSetting, utc_now
from app.schemas.admin import SystemSettingRead, SystemSettingUpdate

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
