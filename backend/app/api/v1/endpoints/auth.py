from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, get_current_principal
from app.core.config import settings
from app.core.security import create_access_token, verify_password
from app.db.database import get_db
from app.models.admin import ActivityLog, SystemSetting, User, utc_now
from app.schemas.admin import AuthUserRead, LoginRequest, LoginResponse

router = APIRouter(prefix="/auth", tags=["auth"])


def _principal_to_read(principal: AuthPrincipal) -> AuthUserRead:
    return AuthUserRead(
        kind=principal.kind,
        user_id=principal.user_id,
        email=principal.email,
        name=principal.name,
        role=principal.role,
        assigned_brand_id=principal.assigned_brand_id,
    )


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> LoginResponse:
    """Authenticate an admin/editor/viewer or brand admin user via email + password."""
    normalized_email = payload.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == normalized_email).first()

    if user is not None:
        if user.status == "suspended":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account is suspended. Contact an administrator.",
            )
        if not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )

        user.last_active = utc_now()
        role = user.role if user.role in {"admin", "editor", "viewer"} else "viewer"
        token = create_access_token(
            {"sub": str(user.id), "email": user.email, "role": role, "typ": "user"}
        )
        principal = AuthPrincipal(
            kind="user",
            user_id=user.id,
            email=user.email,
            name=user.name,
            role=role,  # type: ignore[arg-type]
            assigned_brand_id=user.assigned_brand_id,
        )
    else:
        sys_setting = db.query(SystemSetting).filter(SystemSetting.id == 1).first()
        if (
            sys_setting is None
            or sys_setting.email.lower() != normalized_email
            or not verify_password(payload.password, sys_setting.password_hash)
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )
        token = create_access_token(
            {"sub": "0", "email": sys_setting.email, "role": "admin", "typ": "system"}
        )
        principal = AuthPrincipal(
            kind="user",
            user_id=None,
            email=sys_setting.email,
            name=sys_setting.name,
            role="admin",
            assigned_brand_id=None,
        )

    db.add(
        ActivityLog(
            actor_name=principal.name,
            actor_email=principal.email,
            action="Signed in to portal",
            target="Authentication",
            status="success",
            details=f"Role={principal.role}.",
            created_at=utc_now(),
        )
    )
    db.commit()

    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=settings.access_token_ttl_minutes * 60,
        path="/",
    )
    return LoginResponse(access_token=token, user=_principal_to_read(principal))


@router.post("/logout")
def logout(
    response: Response,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Clear the active HTTP session cookie and record sign-out."""
    db.add(
        ActivityLog(
            actor_name=principal.name,
            actor_email=principal.email,
            action="Signed out of portal",
            target="Authentication",
            status="success",
            details="Session ended by user.",
            created_at=utc_now(),
        )
    )
    db.commit()
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    return {"ok": True}


@router.get("/me", response_model=AuthUserRead)
def get_me(principal: AuthPrincipal = Depends(get_current_principal)) -> AuthUserRead:
    """Return the authenticated caller's profile and RBAC scope."""
    return _principal_to_read(principal)
