from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, get_current_principal
from app.core.config import settings
from app.core.rate_limit import login_rate_limiter
from app.core.security import create_access_token, decode_access_token, verify_password
from app.core.totp import build_otpauth_uri, generate_totp_secret, verify_totp_code
from app.db.database import get_db
from app.models.admin import ActivityLog, SystemSetting, User, utc_now
from app.schemas.admin import (
    AuthUserRead,
    LoginMfaVerifyRequest,
    LoginRequest,
    LoginResponse,
    MfaCodeRequest,
    MfaSetupResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _principal_to_read(principal: AuthPrincipal, db: Session | None = None) -> AuthUserRead:
    totp_on = False
    if db is not None and principal.user_id is not None:
        u = db.query(User).filter(User.id == principal.user_id).first()
        totp_on = bool(u and u.totp_enabled)
    return AuthUserRead(
        kind=principal.kind,
        user_id=principal.user_id,
        email=principal.email,
        name=principal.name,
        role=principal.role,
        assigned_brand_id=principal.assigned_brand_id,
        totp_enabled=totp_on,
    )


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> LoginResponse:
    """Authenticate an admin/editor/viewer or brand admin user via email + password (with rate limiting & 2FA)."""
    normalized_email = payload.email.strip().lower()
    client_ip = request.client.host if request.client else "local"
    allowed, retry_after = login_rate_limiter.allow(f"{client_ip}:{normalized_email}")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many login attempts. Retry in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )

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

        if user.totp_enabled and user.totp_secret:
            mfa_token = create_access_token(
                {"sub": str(user.id), "email": user.email, "purpose": "mfa"},
                expires_minutes=5,
            )
            return LoginResponse(mfa_required=True, mfa_token=mfa_token)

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
    return LoginResponse(access_token=token, user=_principal_to_read(principal, db))


@router.post("/login/mfa", response_model=LoginResponse)
def complete_mfa_login(
    payload: LoginMfaVerifyRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> LoginResponse:
    """Complete login by verifying a TOTP 6-digit code against the short-lived MFA challenge token."""
    claims = decode_access_token(payload.mfa_token)
    if not claims or claims.get("purpose") != "mfa":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired MFA token.")
    user = db.query(User).filter(User.id == int(claims["sub"])).first()
    if not user or not user.totp_enabled or not user.totp_secret:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="MFA is not configured.")
    if not verify_totp_code(user.totp_secret, payload.code):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid 2FA verification code.")

    user.last_active = utc_now()
    role = user.role if user.role in {"admin", "editor", "viewer"} else "viewer"
    token = create_access_token({"sub": str(user.id), "email": user.email, "role": role, "typ": "user"})
    principal = AuthPrincipal(
        kind="user",
        user_id=user.id,
        email=user.email,
        name=user.name,
        role=role,  # type: ignore[arg-type]
        assigned_brand_id=user.assigned_brand_id,
    )
    db.add(
        ActivityLog(
            actor_name=principal.name,
            actor_email=principal.email,
            action="Verified 2FA sign-in",
            target="Authentication",
            status="success",
            details=f"Role={role}.",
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
    return LoginResponse(access_token=token, user=_principal_to_read(principal, db))


@router.post("/mfa/setup", response_model=MfaSetupResponse)
def setup_mfa(
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> MfaSetupResponse:
    """Provision a new TOTP secret and otpauth:// URI for the authenticated user."""
    if principal.user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="API keys do not support TOTP MFA.")
    user = db.query(User).filter(User.id == principal.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if not user.totp_secret:
        user.totp_secret = generate_totp_secret()
        db.commit()
    return MfaSetupResponse(
        secret=user.totp_secret,
        otpauth_uri=build_otpauth_uri(user.totp_secret, user.email),
        enabled=user.totp_enabled,
    )


@router.post("/mfa/verify", response_model=MfaSetupResponse)
def enable_mfa(
    payload: MfaCodeRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> MfaSetupResponse:
    """Verify a TOTP code and enable 2FA on the user account."""
    if principal.user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="API keys do not support TOTP MFA.")
    user = db.query(User).filter(User.id == principal.user_id).first()
    if not user or not user.totp_secret:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Call /auth/mfa/setup first.")
    if not verify_totp_code(user.totp_secret, payload.code):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Invalid 6-digit TOTP code.")
    user.totp_enabled = True
    db.commit()
    return MfaSetupResponse(
        secret=user.totp_secret,
        otpauth_uri=build_otpauth_uri(user.totp_secret, user.email),
        enabled=True,
    )


@router.post("/mfa/disable")
def disable_mfa(
    payload: MfaCodeRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Verify current TOTP code and disable 2FA."""
    if principal.user_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid account.")
    user = db.query(User).filter(User.id == principal.user_id).first()
    if not user or not user.totp_enabled:
        return {"enabled": False}
    if not verify_totp_code(user.totp_secret, payload.code):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Invalid 6-digit TOTP code.")
    user.totp_enabled = False
    user.totp_secret = ""
    db.commit()
    return {"enabled": False}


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
def get_me(
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> AuthUserRead:
    """Return the authenticated caller's profile and RBAC scope."""
    return _principal_to_read(principal, db)
