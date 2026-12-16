from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, get_current_principal, require_role
from app.db.database import get_db
from app.models.admin import ActivityLog, WorkspaceSetting, utc_now
from app.schemas.admin import WorkspaceSettingRead, WorkspaceSettingUpdate

router = APIRouter(prefix="/settings", tags=["settings"])


def _get_or_create_settings(db: Session) -> WorkspaceSetting:
    setting = db.query(WorkspaceSetting).filter(WorkspaceSetting.id == 1).first()
    if setting is None:
        setting = WorkspaceSetting(id=1)
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return setting


@router.get("", response_model=WorkspaceSettingRead)
def get_workspace_settings(
    _: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> WorkspaceSettingRead:
    """Retrieve the singleton workspace configuration."""
    return _get_or_create_settings(db)


@router.put("", response_model=WorkspaceSettingRead)
def update_workspace_settings(
    payload: WorkspaceSettingUpdate,
    principal: AuthPrincipal = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> WorkspaceSettingRead:
    """Update workspace configuration and log the change."""
    if principal.assigned_brand_id is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Brand-scoped administrators cannot modify global workspace settings.",
        )
    setting = _get_or_create_settings(db)
    setting.workspace_name = payload.workspace_name.strip()
    setting.support_email = payload.support_email.lower()
    setting.maintenance_mode = payload.maintenance_mode
    setting.require_mfa = payload.require_mfa
    setting.audit_retention_days = payload.audit_retention_days
    setting.updated_at = utc_now()

    db.add(
        ActivityLog(
            actor_name="Admin Console",
            actor_email="admin@inboxy.dev",
            action="Updated workspace settings",
            target=setting.workspace_name,
            status="warning" if setting.maintenance_mode else "success",
            details=(
                f"MFA={'required' if setting.require_mfa else 'optional'}, "
                f"maintenance={'on' if setting.maintenance_mode else 'off'}, "
                f"retention={setting.audit_retention_days}d."
            ),
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(setting)
    return setting
