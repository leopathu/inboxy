from __future__ import annotations

import json
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.v1.endpoints.blocklist import find_blocklist_match
from app.core.auth import AuthPrincipal, get_current_principal
from app.db.database import get_db
from app.models.admin import ActivityLog, Brand, BrandTemplate, EmailSendJob, utc_now
from app.schemas.admin import (
    TransactionalJobRead,
    TransactionalSendRequest,
    TransactionalSendResponse,
)
from app.services.delivery import _personalize_text, _rewrite_tracking, select_active_smtp_server

router = APIRouter(prefix="/transactional", tags=["transactional"])


def _check_brand_access(principal: AuthPrincipal, brand_id: int) -> None:
    if principal.assigned_brand_id is not None and principal.assigned_brand_id != brand_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Brand access denied.")


@router.post("/send", response_model=TransactionalSendResponse, status_code=status.HTTP_201_CREATED)
def send_transactional_email(
    payload: TransactionalSendRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> TransactionalSendResponse:
    """Queue a high-priority transactional email (OTP, reset, receipt) via REST API or X-API-Key."""
    if principal.role == "viewer":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Viewer cannot send emails.")
    _check_brand_access(principal, payload.brand_id)

    brand = db.query(Brand).filter(Brand.id == payload.brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")

    recipient = str(payload.to).strip().lower()
    blocked = find_blocklist_match(brand.id, recipient, db)
    if blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Recipient blocked by brand {blocked.entry_type} blocklist ({blocked.value}).",
        )

    idem = payload.idempotency_key.strip()
    if idem:
        existing_job = (
            db.query(EmailSendJob)
            .filter(
                EmailSendJob.brand_id == brand.id,
                EmailSendJob.job_type == "transactional",
                EmailSendJob.idempotency_key == idem,
            )
            .first()
        )
        if existing_job:
            return TransactionalSendResponse(
                job_id=existing_job.id,
                send_uuid=existing_job.send_uuid,
                recipient_email=existing_job.recipient_email,
                status=existing_job.status,
                deduplicated=True,
            )

    subject = payload.subject.strip()
    body_html = payload.body_html
    if payload.template_id is not None:
        tpl = (
            db.query(BrandTemplate)
            .filter(BrandTemplate.id == payload.template_id, BrandTemplate.brand_id == brand.id)
            .first()
        )
        if not tpl:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")
        if not subject:
            subject = tpl.subject
        if not body_html.strip():
            body_html = tpl.body_html

    if not subject:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Subject is required unless template_id provides one.",
        )

    send_uuid = secrets.token_urlsafe(18)
    cf_json = json.dumps({str(k): str(v) for k, v in payload.variables.items()})
    name_val = str(payload.variables.get("name") or payload.variables.get("Name") or "")

    # Simple variable substitution {{var}} plus [Tag] tokens
    rendered_subj = subject
    for key, val in payload.variables.items():
        rendered_subj = rendered_subj.replace(f"{{{{{key}}}}}", str(val)).replace(f"[{key}]", str(val))

    raw_html = body_html or f"<p>{rendered_subj}</p>"
    for key, val in payload.variables.items():
        raw_html = raw_html.replace(f"{{{{{key}}}}}", str(val))

    personalized_html = _personalize_text(
        raw_html,
        name_val,
        recipient,
        cf_json,
        send_uuid,
        "",
    )
    personalized_text = _personalize_text(
        payload.plain_text or rendered_subj,
        name_val,
        recipient,
        cf_json,
        send_uuid,
        "",
    )

    now = utc_now()
    smtp_srv = select_active_smtp_server(db, brand_id=brand.id)
    job = EmailSendJob(
        send_uuid=send_uuid,
        brand_id=brand.id,
        smtp_server_id=smtp_srv.id if smtp_srv else None,
        recipient_email=recipient,
        subject=rendered_subj,
        from_name=brand.from_name,
        from_email=brand.from_email,
        reply_to_email=brand.reply_to_email,
        body_html=personalized_html,
        plain_text=personalized_text,
        unsubscribe_token="",
        job_type="transactional",
        idempotency_key=idem,
        status="queued",
        attempts=0,
        max_attempts=3,
        next_retry_at=now,
        created_at=now,
    )
    db.add(job)
    db.flush()

    job.body_html = _rewrite_tracking(
        personalized_html,
        job,
        payload.track_opens,
        payload.track_clicks,
        "",
        db,
        brand_id=brand.id,
    )
    db.add(
        ActivityLog(
            actor_name=principal.name,
            actor_email=principal.email,
            action="Queued transactional email",
            target=f"{brand.brand_name}: {recipient}",
            status="success",
            details=f"Subject={rendered_subj}",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(job)
    return TransactionalSendResponse(
        job_id=job.id,
        send_uuid=job.send_uuid,
        recipient_email=job.recipient_email,
        status=job.status,
        deduplicated=False,
    )


@router.get("/{brand_id}/logs", response_model=list[TransactionalJobRead])
def list_transactional_logs(
    brand_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[TransactionalJobRead]:
    """List recent transactional email jobs for a brand."""
    _check_brand_access(principal, brand_id)
    brand = db.query(Brand).filter(Brand.id == brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")

    jobs = (
        db.query(EmailSendJob)
        .filter(EmailSendJob.brand_id == brand.id, EmailSendJob.job_type == "transactional")
        .order_by(EmailSendJob.id.desc())
        .limit(limit)
        .all()
    )
    return [
        TransactionalJobRead(
            id=j.id,
            send_uuid=j.send_uuid,
            recipient_email=j.recipient_email,
            subject=j.subject,
            status=j.status,
            attempts=j.attempts,
            last_error=j.last_error,
            opened_at=j.opened_at,
            clicked_at=j.clicked_at,
            sent_at=j.sent_at,
            created_at=j.created_at,
        )
        for j in jobs
    ]
