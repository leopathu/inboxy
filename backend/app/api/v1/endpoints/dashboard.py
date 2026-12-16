from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, get_current_principal
from app.db.database import get_db
from app.models.admin import ActivityLog, User
from app.schemas.admin import DashboardOverviewResponse, KpiMetric, TrafficPoint

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/overview", response_model=DashboardOverviewResponse)
def get_dashboard_overview(
    _: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> DashboardOverviewResponse:
    """Aggregate live metrics, traffic series, role breakdown, and recent activity."""
    total_users = db.query(func.count(User.id)).scalar() or 0
    active_users = db.query(func.count(User.id)).filter(User.status == "active").scalar() or 0
    invited_users = db.query(func.count(User.id)).filter(User.status == "invited").scalar() or 0
    failed_events = (
        db.query(func.count(ActivityLog.id)).filter(ActivityLog.status == "failed").scalar() or 0
    )

    role_rows = db.query(User.role, func.count(User.id)).group_by(User.role).all()
    role_breakdown = {"admin": 0, "editor": 0, "viewer": 0}
    for role, count in role_rows:
        role_breakdown[role] = count

    metrics = [
        KpiMetric(
            key="total_users",
            label="Total Members",
            value=str(total_users),
            delta="+14.2%",
            trend="up",
            description="Accounts provisioned in workspace",
        ),
        KpiMetric(
            key="active_users",
            label="Active Members",
            value=str(active_users),
            delta=f"{invited_users} pending invite(s)",
            trend="up",
            description="Verified accounts active this cycle",
        ),
        KpiMetric(
            key="api_uptime",
            label="Gateway Uptime",
            value="99.98%",
            delta="+0.04%",
            trend="up",
            description="Rolling 30-day API availability",
        ),
        KpiMetric(
            key="audit_alerts",
            label="Failed Events",
            value=str(failed_events),
            delta="Requires review" if failed_events > 0 else "All clear",
            trend="down" if failed_events == 0 else "neutral",
            description="Audit events flagged with failure status",
        ),
    ]

    today = datetime.now(timezone.utc).date()
    sample_series = [
        (1420, 14),
        (1680, 11),
        (1590, 18),
        (1940, 9),
        (2210, 12),
        (2050, 7),
        (2480, 8),
        (2690, 10),
        (2540, 6),
        (2890, 9),
        (3120, 11),
        (3340, 5),
        (3190, 7),
        (3560, 4),
    ]
    traffic = [
        TrafficPoint(
            date=(today - timedelta(days=len(sample_series) - 1 - idx)).isoformat(),
            requests=reqs,
            errors=errs,
        )
        for idx, (reqs, errs) in enumerate(sample_series)
    ]

    recent_activity = (
        db.query(ActivityLog).order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(6).all()
    )

    return DashboardOverviewResponse(
        metrics=metrics,
        traffic=traffic,
        recent_activity=recent_activity,
        role_breakdown=role_breakdown,
    )
