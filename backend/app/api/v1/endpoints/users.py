from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, get_current_principal, require_role
from app.db.database import get_db
from app.models.admin import ActivityLog, User, utc_now
from app.schemas.admin import UserCreate, UserListResponse, UserRead, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])


def _require_global_admin(principal: AuthPrincipal = Depends(require_role("admin"))) -> AuthPrincipal:
    if principal.assigned_brand_id is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Brand-scoped administrators cannot manage global platform users.",
        )
    return principal


@router.get("", response_model=UserListResponse)
def list_users(
    search: str | None = Query(default=None, description="Filter by name, email, or department"),
    role: str | None = Query(default=None, description="Filter by role"),
    user_status: str | None = Query(default=None, alias="status", description="Filter by status"),
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> UserListResponse:
    """List workspace users with optional search, role, and status filters."""
    if principal.assigned_brand_id is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Brand-scoped administrators cannot list global platform users.",
        )
    query = db.query(User)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                User.name.ilike(pattern),
                User.email.ilike(pattern),
                User.department.ilike(pattern),
            )
        )
    if role and role != "all":
        query = query.filter(User.role == role)
    if user_status and user_status != "all":
        query = query.filter(User.status == user_status)

    items = query.order_by(User.created_at.desc(), User.id.desc()).all()
    return UserListResponse(items=items, total=len(items))


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    _: AuthPrincipal = Depends(_require_global_admin),
    db: Session = Depends(get_db),
) -> UserRead:
    """Create a new workspace user and record an audit log entry."""
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email address already exists.",
        )

    now = utc_now()
    user = User(
        name=payload.name.strip(),
        email=payload.email.lower(),
        role=payload.role,
        status=payload.status,
        department=payload.department.strip(),
        last_active=now,
        created_at=now,
    )
    db.add(user)
    db.add(
        ActivityLog(
            actor_name="Admin Console",
            actor_email="admin@inboxy.dev",
            action=f"Provisioned {user.role} user",
            target=user.email,
            status="success",
            details=f"Added {user.name} ({user.department}) with status '{user.status}'.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(user)
    return user


@router.patch("/{user_id}", response_model=UserRead)
def update_user(
    user_id: int,
    payload: UserUpdate,
    _: AuthPrincipal = Depends(_require_global_admin),
    db: Session = Depends(get_db),
) -> UserRead:
    """Update an existing user's profile, role, or status."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if "email" in update_data and update_data["email"] is not None:
        normalized_email = update_data["email"].lower()
        duplicate = (
            db.query(User).filter(User.email == normalized_email, User.id != user_id).first()
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another user already uses this email address.",
            )
        update_data["email"] = normalized_email

    for field, value in update_data.items():
        setattr(user, field, value.strip() if isinstance(value, str) else value)

    now = utc_now()
    user.last_active = now
    db.add(
        ActivityLog(
            actor_name="Admin Console",
            actor_email="admin@inboxy.dev",
            action="Updated member account",
            target=user.email,
            status="success",
            details=f"Updated fields: {', '.join(sorted(update_data.keys())) or 'none'}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(user)
    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    _: AuthPrincipal = Depends(_require_global_admin),
    db: Session = Depends(get_db),
) -> None:
    """Remove a workspace user and record the deletion in audit logs."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    email = user.email
    db.delete(user)
    db.add(
        ActivityLog(
            actor_name="Admin Console",
            actor_email="admin@inboxy.dev",
            action="Removed member account",
            target=email,
            status="warning",
            details="User account deleted via Admin Console.",
            created_at=utc_now(),
        )
    )
    db.commit()
