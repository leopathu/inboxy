from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import AuthPrincipal, get_current_principal, require_global_admin
from app.core.security import decrypt_secret, encrypt_secret, mask_secret
from app.db.database import get_db
from app.models.admin import ActivityLog, AiProviderConfig, utc_now
from app.schemas.admin import (
    AiProviderCollectionResponse,
    AiProviderCreate,
    AiProviderRead,
    AiProviderTestResponse,
    AiProviderUpdate,
)
from app.services.ai_gateway import AI_PROVIDER_PRESETS, complete_chat

router = APIRouter(prefix="/system-settings/ai-providers", tags=["ai-providers"])


def _serialize_ai_provider(cfg: AiProviderConfig) -> AiProviderRead:
    plain_key = decrypt_secret(cfg.api_key_secret)
    plain_extra = decrypt_secret(cfg.extra_secret)
    return AiProviderRead(
        id=cfg.id,
        name=cfg.name,
        provider=cfg.provider,  # type: ignore[arg-type]
        model_id=cfg.model_id,
        base_url=cfg.base_url,
        region=cfg.region,
        deployment_name=cfg.deployment_name,
        api_version=cfg.api_version,
        access_key_id=cfg.access_key_id,
        temperature=cfg.temperature,
        max_tokens=cfg.max_tokens,
        is_default=cfg.is_default,
        is_active=cfg.is_active,
        has_api_key=bool(plain_key),
        api_key_masked=mask_secret(plain_key),
        has_extra_secret=bool(plain_extra),
        created_at=cfg.created_at,
        updated_at=cfg.updated_at,
    )


@router.get("/presets")
def get_ai_provider_presets(
    _: AuthPrincipal = Depends(get_current_principal),
) -> dict[str, dict]:
    """Return built-in AI provider presets (OpenAI, Claude, AWS Bedrock, Azure Foundry, Gemini, Custom)."""
    return AI_PROVIDER_PRESETS


@router.get("", response_model=AiProviderCollectionResponse)
def list_ai_providers(
    _: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> AiProviderCollectionResponse:
    """List configured AI providers with masked API keys."""
    items = (
        db.query(AiProviderConfig)
        .order_by(AiProviderConfig.is_default.desc(), AiProviderConfig.id.asc())
        .all()
    )
    default_id = next((c.id for c in items if c.is_default), None)
    return AiProviderCollectionResponse(
        items=[_serialize_ai_provider(c) for c in items],
        total=len(items),
        default_provider_id=default_id,
    )


@router.post("", response_model=AiProviderRead, status_code=status.HTTP_201_CREATED)
def create_ai_provider(
    payload: AiProviderCreate,
    principal: AuthPrincipal = Depends(require_global_admin),
    db: Session = Depends(get_db),
) -> AiProviderRead:
    """Create a new AI model provider connection with encrypted credentials."""
    now = utc_now()
    if payload.is_default:
        db.query(AiProviderConfig).update({AiProviderConfig.is_default: False})

    cfg = AiProviderConfig(
        name=payload.name.strip(),
        provider=payload.provider,
        model_id=payload.model_id.strip(),
        base_url=payload.base_url.strip(),
        region=payload.region.strip(),
        deployment_name=payload.deployment_name.strip(),
        api_version=payload.api_version.strip(),
        access_key_id=payload.access_key_id.strip(),
        api_key_secret=encrypt_secret(payload.api_key) if payload.api_key else "",
        extra_secret=encrypt_secret(payload.extra_secret) if payload.extra_secret else "",
        temperature=payload.temperature,
        max_tokens=payload.max_tokens,
        is_default=payload.is_default,
        is_active=payload.is_active,
        created_at=now,
        updated_at=now,
    )
    db.add(cfg)
    db.add(
        ActivityLog(
            actor_name=principal.name,
            actor_email=principal.email,
            action="Added AI model provider",
            target=f"{cfg.name} ({cfg.provider}/{cfg.model_id})",
            status="success",
            details=f"Default={cfg.is_default}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(cfg)
    return _serialize_ai_provider(cfg)


@router.patch("/{provider_id}", response_model=AiProviderRead)
def update_ai_provider(
    provider_id: int,
    payload: AiProviderUpdate,
    principal: AuthPrincipal = Depends(require_global_admin),
    db: Session = Depends(get_db),
) -> AiProviderRead:
    """Update an AI provider configuration while preserving secrets when blank."""
    cfg = db.query(AiProviderConfig).filter(AiProviderConfig.id == provider_id).first()
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="AI provider not found.")

    if payload.is_default:
        db.query(AiProviderConfig).filter(AiProviderConfig.id != provider_id).update(
            {AiProviderConfig.is_default: False}
        )

    cfg.name = payload.name.strip()
    cfg.provider = payload.provider
    cfg.model_id = payload.model_id.strip()
    cfg.base_url = payload.base_url.strip()
    cfg.region = payload.region.strip()
    cfg.deployment_name = payload.deployment_name.strip()
    cfg.api_version = payload.api_version.strip()
    cfg.access_key_id = payload.access_key_id.strip()
    if payload.api_key:
        cfg.api_key_secret = encrypt_secret(payload.api_key)
    if payload.extra_secret:
        cfg.extra_secret = encrypt_secret(payload.extra_secret)
    cfg.temperature = payload.temperature
    cfg.max_tokens = payload.max_tokens
    cfg.is_default = payload.is_default
    cfg.is_active = payload.is_active
    cfg.updated_at = utc_now()

    db.add(
        ActivityLog(
            actor_name=principal.name,
            actor_email=principal.email,
            action="Updated AI model provider",
            target=f"{cfg.name} ({cfg.provider}/{cfg.model_id})",
            status="success",
            details=f"Active={cfg.is_active}.",
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(cfg)
    return _serialize_ai_provider(cfg)


@router.post("/{provider_id}/set-default", response_model=AiProviderRead)
def set_default_ai_provider(
    provider_id: int,
    _: AuthPrincipal = Depends(require_global_admin),
    db: Session = Depends(get_db),
) -> AiProviderRead:
    """Promote an AI provider to workspace default."""
    cfg = db.query(AiProviderConfig).filter(AiProviderConfig.id == provider_id).first()
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="AI provider not found.")
    db.query(AiProviderConfig).update({AiProviderConfig.is_default: False})
    cfg.is_default = True
    cfg.updated_at = utc_now()
    db.commit()
    db.refresh(cfg)
    return _serialize_ai_provider(cfg)


@router.post("/{provider_id}/test", response_model=AiProviderTestResponse)
def test_ai_provider(
    provider_id: int,
    _: AuthPrincipal = Depends(require_global_admin),
    db: Session = Depends(get_db),
) -> AiProviderTestResponse:
    """Validate credentials & endpoint connectivity with a minimal AI completion call."""
    cfg = db.query(AiProviderConfig).filter(AiProviderConfig.id == provider_id).first()
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="AI provider not found.")

    try:
        result = complete_chat(
            cfg,
            [{"role": "user", "content": "Reply with OK"}],
        )
        return AiProviderTestResponse(
            ok=True,
            provider_id=cfg.id,
            provider=cfg.provider,  # type: ignore[arg-type]
            model_id=cfg.model_id,
            message=f"Connected successfully ({cfg.model_id}): {result.content[:80] or 'OK'}",
        )
    except Exception as exc:
        return AiProviderTestResponse(
            ok=False,
            provider_id=cfg.id,
            provider=cfg.provider,  # type: ignore[arg-type]
            model_id=cfg.model_id,
            message=f"Connection test failed: {str(exc)[:240]}",
        )


@router.delete("/{provider_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ai_provider(
    provider_id: int,
    _: AuthPrincipal = Depends(require_global_admin),
    db: Session = Depends(get_db),
) -> None:
    """Delete a configured AI provider."""
    cfg = db.query(AiProviderConfig).filter(AiProviderConfig.id == provider_id).first()
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="AI provider not found.")
    db.delete(cfg)
    db.commit()
