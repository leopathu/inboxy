import hmac
import json
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.v1.endpoints.brands import sync_matching_brand_segments
from app.core.config import settings
from app.db.database import get_db
from app.models.admin import (
    ActivityLog,
    BrandBlocklistEntry,
    BrandSubscriber,
    EmailSendJob,
    utc_now,
)
from app.schemas.admin import WebhookIngestResponse
from app.services.delivery import recalculate_campaign_metrics
from app.services.webhooks_outbound import dispatch_brand_webhook_event

router = APIRouter(prefix="/webhooks", tags=["webhooks"])


def _verify_webhook_secret(provided: str | None) -> None:
    if not settings.webhook_secret:
        return
    if not provided or not hmac.compare_digest(provided, settings.webhook_secret):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook secret.")


def _apply_suppression_event(
    email: str,
    event_kind: str,
    provider_label: str,
    reason: str,
    db: Session,
) -> tuple[bool, bool]:
    """Update matching BrandSubscribers & EmailSendJobs and auto-blocklist permanent bounces/spam.

    Returns (status_updated, added_to_blocklist).
    """
    normalized = email.strip().lower()
    if not normalized or "@" not in normalized:
        return False, False

    now = utc_now()
    target_status = {
        "bounce": "bounced",
        "complaint": "spam",
        "unsubscribe": "unsubscribed",
    }.get(event_kind)
    if not target_status:
        return False, False

    subs = db.query(BrandSubscriber).filter(BrandSubscriber.email == normalized).all()
    touched_brands: set[int] = set()
    updated = False

    for sub in subs:
        touched_brands.add(sub.brand_id)
        if sub.status != target_status:
            sub.status = target_status
            updated = True
        if sub.list_id:
            db.flush()
            sync_matching_brand_segments(sub.brand_id, sub.list_id, db)

    jobs = (
        db.query(EmailSendJob)
        .filter(EmailSendJob.recipient_email == normalized)
        .order_by(EmailSendJob.id.desc())
        .all()
    )
    touched_campaigns: set[int] = set()
    for job in jobs:
        touched_brands.add(job.brand_id)
        if event_kind == "bounce":
            job.status = "bounced"
            job.last_error = reason[:500]
        elif event_kind == "complaint":
            job.status = "complained"
            job.last_error = reason[:500]
        if job.campaign_id:
            touched_campaigns.add(job.campaign_id)

    for cid in touched_campaigns:
        recalculate_campaign_metrics(cid, db)

    blocklisted = False
    if event_kind in {"bounce", "complaint"}:
        for bid in touched_brands:
            exists = (
                db.query(BrandBlocklistEntry)
                .filter(
                    BrandBlocklistEntry.brand_id == bid,
                    BrandBlocklistEntry.entry_type == "email",
                    BrandBlocklistEntry.value == normalized,
                )
                .first()
            )
            if not exists:
                db.add(
                    BrandBlocklistEntry(
                        brand_id=bid,
                        entry_type="email",
                        value=normalized,
                        reason=f"{provider_label}: {reason}"[:255],
                        created_at=now,
                    )
                )
                blocklisted = True

    if event_kind in {"bounce", "complaint"}:
        out_event = "email.bounced" if event_kind == "bounce" else "email.complained"
        for bid in touched_brands:
            dispatch_brand_webhook_event(
                bid,
                out_event,
                {"email": normalized, "provider": provider_label, "reason": reason[:200]},
                db,
            )

    db.add(
        ActivityLog(
            actor_name=f"{provider_label} Webhook",
            actor_email="webhooks@inboxy.dev",
            action=f"Processed {event_kind} webhook",
            target=normalized,
            status="warning",
            details=reason[:500] or f"Marked {normalized} as {target_status}.",
            created_at=now,
        )
    )
    return updated or bool(jobs), blocklisted


@router.post("/ses", response_model=WebhookIngestResponse)
async def amazon_ses_webhook(
    request: Request,
    x_webhook_secret: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> WebhookIngestResponse:
    """Ingest Amazon SES bounce and spam complaint notifications (raw SES or SNS-wrapped JSON)."""
    _verify_webhook_secret(x_webhook_secret)
    payload: dict[str, Any] = await request.json()

    # Handle SNS SubscriptionConfirmation cleanly
    if payload.get("Type") == "SubscriptionConfirmation":
        return WebhookIngestResponse(
            provider="amazon_ses", processed=1, bounced=0, complained=0, unsubscribed=0, blocklisted=0
        )

    # Unwrap SNS Message string if wrapped
    message = payload
    if isinstance(payload.get("Message"), str):
        try:
            message = json.loads(payload["Message"])
        except json.JSONDecodeError:
            message = payload

    notif_type = str(message.get("notificationType") or message.get("eventType") or "").lower()
    processed = 0
    bounced = 0
    complained = 0
    blocklisted = 0

    if notif_type == "bounce":
        bounce_obj = message.get("bounce", {}) or {}
        bounce_type = str(bounce_obj.get("bounceType", "Permanent"))
        sub_type = str(bounce_obj.get("bounceSubType", "General"))
        for rec in bounce_obj.get("bouncedRecipients", []):
            email = str(rec.get("emailAddress", ""))
            reason = f"{bounce_type}/{sub_type}"
            _, added_bl = _apply_suppression_event(email, "bounce", "Amazon SES", reason, db)
            processed += 1
            bounced += 1
            if added_bl:
                blocklisted += 1

    elif notif_type == "complaint":
        comp_obj = message.get("complaint", {}) or {}
        feedback = str(comp_obj.get("complaintFeedbackType", "abuse"))
        for rec in comp_obj.get("complainedRecipients", []):
            email = str(rec.get("emailAddress", ""))
            _, added_bl = _apply_suppression_event(
                email, "complaint", "Amazon SES", f"Complaint ({feedback})", db
            )
            processed += 1
            complained += 1
            if added_bl:
                blocklisted += 1

    db.commit()
    return WebhookIngestResponse(
        provider="amazon_ses",
        processed=processed,
        bounced=bounced,
        complained=complained,
        unsubscribed=0,
        blocklisted=blocklisted,
    )


@router.post("/sendgrid", response_model=WebhookIngestResponse)
async def sendgrid_webhook(
    request: Request,
    x_webhook_secret: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> WebhookIngestResponse:
    """Ingest SendGrid Event Webhook array (bounce, dropped, spamreport, unsubscribe)."""
    _verify_webhook_secret(x_webhook_secret)
    body = await request.json()
    events = body if isinstance(body, list) else [body]

    processed = 0
    bounced = 0
    complained = 0
    unsubscribed = 0
    blocklisted = 0

    for item in events:
        if not isinstance(item, dict):
            continue
        email = str(item.get("email", ""))
        ev = str(item.get("event", "")).lower()
        reason = str(item.get("reason", ev))
        if ev in {"bounce", "dropped"}:
            _, added_bl = _apply_suppression_event(email, "bounce", "SendGrid", reason, db)
            processed += 1
            bounced += 1
            if added_bl:
                blocklisted += 1
        elif ev == "spamreport":
            _, added_bl = _apply_suppression_event(email, "complaint", "SendGrid", "Spam report", db)
            processed += 1
            complained += 1
            if added_bl:
                blocklisted += 1
        elif ev in {"unsubscribe", "group_unsubscribe"}:
            _apply_suppression_event(email, "unsubscribe", "SendGrid", "Unsubscribed", db)
            processed += 1
            unsubscribed += 1

    db.commit()
    return WebhookIngestResponse(
        provider="sendgrid",
        processed=processed,
        bounced=bounced,
        complained=complained,
        unsubscribed=unsubscribed,
        blocklisted=blocklisted,
    )


@router.post("/mailgun", response_model=WebhookIngestResponse)
async def mailgun_webhook(
    request: Request,
    x_webhook_secret: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> WebhookIngestResponse:
    """Ingest Mailgun event-data webhook notifications."""
    _verify_webhook_secret(x_webhook_secret)
    payload: dict[str, Any] = await request.json()
    event_data = payload.get("event-data", payload) or {}
    ev = str(event_data.get("event", "")).lower()
    email = str(event_data.get("recipient", ""))
    severity = str(event_data.get("severity", "permanent")).lower()

    processed = 0
    bounced = 0
    complained = 0
    unsubscribed = 0
    blocklisted = 0

    if ev in {"failed", "bounced"} and severity == "permanent":
        _, added_bl = _apply_suppression_event(email, "bounce", "Mailgun", "Permanent bounce", db)
        processed = 1
        bounced = 1
        blocklisted = 1 if added_bl else 0
    elif ev == "complained":
        _, added_bl = _apply_suppression_event(email, "complaint", "Mailgun", "Spam complaint", db)
        processed = 1
        complained = 1
        blocklisted = 1 if added_bl else 0
    elif ev == "unsubscribed":
        _apply_suppression_event(email, "unsubscribe", "Mailgun", "Unsubscribed", db)
        processed = 1
        unsubscribed = 1

    db.commit()
    return WebhookIngestResponse(
        provider="mailgun",
        processed=processed,
        bounced=bounced,
        complained=complained,
        unsubscribed=unsubscribed,
        blocklisted=blocklisted,
    )


@router.post("/postmark", response_model=WebhookIngestResponse)
async def postmark_webhook(
    request: Request,
    x_webhook_secret: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> WebhookIngestResponse:
    """Ingest Postmark Bounce and SpamComplaint webhooks."""
    _verify_webhook_secret(x_webhook_secret)
    payload: dict[str, Any] = await request.json()
    rec_type = str(payload.get("RecordType", "")).lower()
    email = str(payload.get("Email", ""))
    desc = str(payload.get("Description") or payload.get("Type") or rec_type)

    processed = 0
    bounced = 0
    complained = 0
    blocklisted = 0

    if rec_type == "bounce":
        _, added_bl = _apply_suppression_event(email, "bounce", "Postmark", desc, db)
        processed = 1
        bounced = 1
        blocklisted = 1 if added_bl else 0
    elif rec_type == "spamcomplaint":
        _, added_bl = _apply_suppression_event(email, "complaint", "Postmark", desc, db)
        processed = 1
        complained = 1
        blocklisted = 1 if added_bl else 0

    db.commit()
    return WebhookIngestResponse(
        provider="postmark",
        processed=processed,
        bounced=bounced,
        complained=complained,
        unsubscribed=0,
        blocklisted=blocklisted,
    )
