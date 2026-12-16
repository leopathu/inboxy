from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, get_current_principal
from app.db.database import get_db
from app.models.admin import ActivityLog
from app.schemas.admin import ActivityListResponse

router = APIRouter(prefix="/activity", tags=["activity"])


@router.get("", response_model=ActivityListResponse)
def list_activity_logs(
    search: str | None = Query(default=None, description="Filter by actor, action, or target"),
    log_status: str | None = Query(default=None, alias="status", description="Filter by status"),
    limit: int = Query(default=50, ge=1, le=200),
    _: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> ActivityListResponse:
    """Return recent administrative audit events."""
    query = db.query(ActivityLog)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                ActivityLog.actor_name.ilike(pattern),
                ActivityLog.actor_email.ilike(pattern),
                ActivityLog.action.ilike(pattern),
                ActivityLog.target.ilike(pattern),
            )
        )
    if log_status and log_status != "all":
        query = query.filter(ActivityLog.status == log_status)

    items = query.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(limit).all()
    return ActivityListResponse(items=items, total=len(items))
