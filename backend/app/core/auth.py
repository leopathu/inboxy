import hmac
from dataclasses import dataclass
from typing import Callable, Literal

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token
from app.db.database import get_db
from app.models.admin import SystemSetting, User

RoleType = Literal["admin", "editor", "viewer"]


@dataclass
class AuthPrincipal:
    """Authenticated caller (admin portal user session or external API key)."""

    kind: Literal["user", "api_key"]
    user_id: int | None
    email: str
    name: str
    role: RoleType
    assigned_brand_id: int | None = None


def _extract_bearer(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip() or None
    return None


def get_current_principal(
    request: Request,
    db: Session = Depends(get_db),
) -> AuthPrincipal:
    """Authenticate caller via X-API-Key header, Bearer token (JWT or API key), or session cookie."""
    api_key_header = request.headers.get("X-API-Key", "").strip()
    bearer_token = _extract_bearer(request)
    cookie_token = request.cookies.get(settings.session_cookie_name, "").strip() or None

    system_setting = db.query(SystemSetting).filter(SystemSetting.id == 1).first()

    # 1. API Key authentication (X-API-Key or Bearer inbx_live_...)
    candidate_api_key = api_key_header or (
        bearer_token if bearer_token and bearer_token.startswith("inbx_") else None
    )
    if candidate_api_key:
        if (
            system_setting is not None
            and system_setting.api_key
            and hmac.compare_digest(candidate_api_key, system_setting.api_key)
        ):
            return AuthPrincipal(
                kind="api_key",
                user_id=None,
                email=system_setting.email,
                name=f"{system_setting.name} (API Key)",
                role="admin",
                assigned_brand_id=None,
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key.",
        )

    # 2. JWT Session authentication (Bearer JWT or HttpOnly session cookie)
    jwt_token = bearer_token or cookie_token
    if not jwt_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Sign in or supply X-API-Key.",
        )

    claims = decode_access_token(jwt_token)
    if not claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid token.",
        )

    subject_type = claims.get("typ", "user")
    if subject_type == "system" and system_setting is not None:
        return AuthPrincipal(
            kind="user",
            user_id=None,
            email=system_setting.email,
            name=system_setting.name,
            role="admin",
            assigned_brand_id=None,
        )

    user_id = claims.get("sub")
    if user_id is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session subject.")

    user = db.query(User).filter(User.id == int(user_id)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account no longer exists.")
    if user.status == "suspended":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This user account is suspended.")

    role: RoleType = user.role if user.role in {"admin", "editor", "viewer"} else "viewer"  # type: ignore[assignment]
    return AuthPrincipal(
        kind="user",
        user_id=user.id,
        email=user.email,
        name=user.name,
        role=role,
        assigned_brand_id=user.assigned_brand_id,
    )


def require_role(*allowed_roles: RoleType) -> Callable[..., AuthPrincipal]:
    """FastAPI dependency requiring caller to hold one of the permitted roles."""

    def _checker(principal: AuthPrincipal = Depends(get_current_principal)) -> AuthPrincipal:
        if principal.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires role {', '.join(allowed_roles)}; current role is '{principal.role}'.",
            )
        return principal

    return _checker


def enforce_brand_access(principal: AuthPrincipal, brand_id: int) -> None:
    """Enforce tenant isolation for Brand Admin users scoped to a single brand."""
    if principal.assigned_brand_id is not None and principal.assigned_brand_id != brand_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this brand workspace.",
        )


def require_global_admin(
    principal: AuthPrincipal = Depends(require_role("admin")),
) -> AuthPrincipal:
    """Restrict access to global administrators (non brand-scoped)."""
    if principal.assigned_brand_id is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Brand-scoped administrators cannot access global system settings.",
        )
    return principal


def require_brand_viewer(
    brand_id: int,
    principal: AuthPrincipal = Depends(get_current_principal),
) -> AuthPrincipal:
    """Require any authenticated user permitted to view this brand."""
    enforce_brand_access(principal, brand_id)
    return principal


def require_brand_editor(
    brand_id: int,
    principal: AuthPrincipal = Depends(require_role("admin", "editor")),
) -> AuthPrincipal:
    """Require editor or admin role permitted to mutate this brand."""
    enforce_brand_access(principal, brand_id)
    return principal
