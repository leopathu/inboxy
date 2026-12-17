import base64
import html
import json
import re

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.api.v1.endpoints.brands import sync_matching_brand_segments
from app.db.database import get_db
from app.models.admin import (
    ActivityLog,
    Brand,
    BrandList,
    BrandSubscriber,
    EmailSendJob,
    ListCustomField,
    SubscriberToken,
    TrackedLink,
    utc_now,
)
from app.schemas.admin import ListCustomFieldRead, PublicSubscribeFormRead
from app.services.delivery import (
    _personalize_text,
    ensure_subscriber_token,
    recalculate_campaign_metrics,
    select_active_smtp_server,
)
from app.services.webhooks_outbound import dispatch_brand_webhook_event

router = APIRouter(tags=["public-tracking"])
public_router = APIRouter(prefix="/public", tags=["public-forms"])

# Valid 1x1 transparent PNG image
_TRANSPARENT_1X1_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


def _mark_subscriber_engagement(
    subscriber_id: int | None,
    event_name: str,
    db: Session,
) -> None:
    if not subscriber_id:
        return
    sub = db.query(BrandSubscriber).filter(BrandSubscriber.id == subscriber_id).first()
    if not sub:
        return
    try:
        parsed = json.loads(sub.custom_fields_json or "{}")
        if not isinstance(parsed, dict):
            parsed = {}
    except json.JSONDecodeError:
        parsed = {}

    if event_name == "opened":
        parsed["opened"] = "true"
        if parsed.get("last_event") != "clicked":
            parsed["last_event"] = "opened"
    elif event_name == "clicked":
        parsed["opened"] = "true"
        parsed["clicked"] = "true"
        parsed["last_event"] = "clicked"

    sub.custom_fields_json = json.dumps(parsed)
    db.flush()
    if sub.list_id:
        sync_matching_brand_segments(sub.brand_id, sub.list_id, db)


@router.get("/t/open/{send_id}.png")
def track_open(send_id: str, db: Session = Depends(get_db)) -> Response:
    """Record an email open event via 1x1 transparent tracking pixel."""
    job = db.query(EmailSendJob).filter(EmailSendJob.send_uuid == send_id).first()
    if job is not None:
        now = utc_now()
        if job.opened_at is None:
            job.opened_at = now
            _mark_subscriber_engagement(job.subscriber_id, "opened", db)
            if job.campaign_id:
                recalculate_campaign_metrics(job.campaign_id, db)
            dispatch_brand_webhook_event(
                job.brand_id,
                "email.opened",
                {"send_uuid": job.send_uuid, "email": job.recipient_email, "campaign_id": job.campaign_id},
                db,
            )
            db.commit()
    return Response(
        content=_TRANSPARENT_1X1_PNG,
        media_type="image/png",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )


@router.get("/t/click/{link_id}")
def track_click(link_id: str, db: Session = Depends(get_db)) -> Response:
    """Record a tracked link click and redirect (302) to the destination URL."""
    link = db.query(TrackedLink).filter(TrackedLink.link_token == link_id).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracked link not found.")

    now = utc_now()
    link.click_count += 1
    link.last_clicked_at = now

    job = db.query(EmailSendJob).filter(EmailSendJob.id == link.send_job_id).first()
    if job is not None:
        if job.opened_at is None:
            job.opened_at = now
        if job.clicked_at is None:
            job.clicked_at = now
        _mark_subscriber_engagement(job.subscriber_id, "clicked", db)

    if link.campaign_id:
        recalculate_campaign_metrics(link.campaign_id, db)

    dispatch_brand_webhook_event(
        link.brand_id,
        "email.clicked",
        {
            "send_job_id": link.send_job_id,
            "destination_url": link.destination_url,
            "campaign_id": link.campaign_id,
        },
        db,
    )
    db.commit()
    return RedirectResponse(url=link.destination_url, status_code=status.HTTP_302_FOUND)


@router.get("/confirm/{token}")
def confirm_double_opt_in(token: str, db: Session = Depends(get_db)) -> Response:
    """Confirm a Double Opt-In subscription and enqueue Thank You email if configured."""
    record = (
        db.query(SubscriberToken)
        .filter(SubscriberToken.token == token, SubscriberToken.token_type == "confirm")
        .first()
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Confirmation link is invalid.")

    sub = db.query(BrandSubscriber).filter(BrandSubscriber.id == record.subscriber_id).first()
    brand = db.query(Brand).filter(Brand.id == record.brand_id).first()
    brand_list = (
        db.query(BrandList).filter(BrandList.id == record.list_id).first()
        if record.list_id
        else None
    )

    if sub is not None and sub.status == "unconfirmed":
        sub.status = "active"
        if record.used_at is None:
            record.used_at = utc_now()

        if brand_list and brand_list.send_thank_you_email and brand:
            smtp_srv = select_active_smtp_server(db)
            unsub_token = ensure_subscriber_token(
                brand.id, brand_list.id, sub.id, "unsubscribe", db
            )
            send_uuid = f"ty-{record.id}-{sub.id}"
            body = _personalize_text(
                brand_list.thank_you_message,
                sub.name,
                sub.email,
                sub.custom_fields_json,
                send_uuid,
                unsub_token,
            )
            db.add(
                EmailSendJob(
                    send_uuid=send_uuid,
                    brand_id=brand.id,
                    subscriber_id=sub.id,
                    smtp_server_id=smtp_srv.id if smtp_srv else None,
                    recipient_email=sub.email.lower(),
                    subject=brand_list.thank_you_subject.replace("[Name]", sub.name),
                    from_name=brand.from_name,
                    from_email=brand.from_email,
                    reply_to_email=brand.reply_to_email,
                    body_html=body,
                    plain_text="",
                    unsubscribe_token=unsub_token,
                    status="queued",
                    created_at=utc_now(),
                )
            )

        db.add(
            ActivityLog(
                actor_name=sub.name,
                actor_email=sub.email,
                action="Confirmed Double Opt-In subscription",
                target=brand_list.list_name if brand_list else (brand.brand_name if brand else "List"),
                status="success",
                details=f"{sub.email} transitioned from unconfirmed to active.",
                created_at=utc_now(),
            )
        )
        db.flush()
        if sub.list_id:
            sync_matching_brand_segments(sub.brand_id, sub.list_id, db)
        dispatch_brand_webhook_event(
            sub.brand_id,
            "subscriber.confirmed",
            {"subscriber_id": sub.id, "email": sub.email, "list_id": sub.list_id},
            db,
        )

    db.commit()

    if brand_list and brand_list.confirmation_redirect_url.strip():
        return RedirectResponse(
            url=brand_list.confirmation_redirect_url.strip(),
            status_code=status.HTTP_302_FOUND,
        )

    safe_email = html.escape(sub.email if sub else "subscriber")
    safe_list = html.escape(brand_list.list_name if brand_list else "our mailing list")
    return HTMLResponse(
        content=(
            f"<!doctype html><html><body style='font-family:sans-serif;padding:40px;max-width:520px;margin:auto'>"
            f"<h1>Subscription Confirmed</h1>"
            f"<p><strong>{safe_email}</strong> is now subscribed to <strong>{safe_list}</strong>.</p>"
            f"</body></html>"
        )
    )


def _process_unsubscribe(token: str, db: Session) -> tuple[BrandSubscriber | None, BrandList | None]:
    record = (
        db.query(SubscriberToken)
        .filter(SubscriberToken.token == token, SubscriberToken.token_type == "unsubscribe")
        .first()
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unsubscribe link is invalid.")

    sub = db.query(BrandSubscriber).filter(BrandSubscriber.id == record.subscriber_id).first()
    brand = db.query(Brand).filter(Brand.id == record.brand_id).first()
    brand_list = (
        db.query(BrandList).filter(BrandList.id == record.list_id).first()
        if record.list_id
        else None
    )

    if sub is not None and sub.status != "unsubscribed":
        sub.status = "unsubscribed"
        record.used_at = utc_now()

        if brand_list and brand_list.send_unsubscribe_email and brand:
            smtp_srv = select_active_smtp_server(db)
            send_uuid = f"gb-{record.id}-{sub.id}"
            body = _personalize_text(
                brand_list.goodbye_message,
                sub.name,
                sub.email,
                sub.custom_fields_json,
                send_uuid,
                token,
            )
            db.add(
                EmailSendJob(
                    send_uuid=send_uuid,
                    brand_id=brand.id,
                    subscriber_id=sub.id,
                    smtp_server_id=smtp_srv.id if smtp_srv else None,
                    recipient_email=sub.email.lower(),
                    subject=brand_list.goodbye_subject.replace("[Name]", sub.name),
                    from_name=brand.from_name,
                    from_email=brand.from_email,
                    reply_to_email=brand.reply_to_email,
                    body_html=body,
                    plain_text="",
                    unsubscribe_token=token,
                    status="queued",
                    created_at=utc_now(),
                )
            )

        db.add(
            ActivityLog(
                actor_name=sub.name,
                actor_email=sub.email,
                action="Subscriber unsubscribed via link",
                target=brand_list.list_name if brand_list else (brand.brand_name if brand else "List"),
                status="warning",
                details=f"{sub.email} opted out via unsubscribe link.",
                created_at=utc_now(),
            )
        )
        db.flush()
        if sub.list_id:
            sync_matching_brand_segments(sub.brand_id, sub.list_id, db)
        dispatch_brand_webhook_event(
            sub.brand_id,
            "subscriber.unsubscribed",
            {"subscriber_id": sub.id, "email": sub.email, "list_id": sub.list_id},
            db,
        )

    db.commit()
    return sub, brand_list


@router.get("/unsubscribe/{token}")
def unsubscribe_get(token: str, db: Session = Depends(get_db)) -> Response:
    """Process unsubscribe via link click and redirect or show confirmation HTML."""
    sub, brand_list = _process_unsubscribe(token, db)
    if brand_list and brand_list.unsubscribe_redirect_url.strip():
        return RedirectResponse(
            url=brand_list.unsubscribe_redirect_url.strip(),
            status_code=status.HTTP_302_FOUND,
        )
    safe_email = html.escape(sub.email if sub else "subscriber")
    return HTMLResponse(
        content=(
            f"<!doctype html><html><body style='font-family:sans-serif;padding:40px;max-width:520px;margin:auto'>"
            f"<h1>You have been unsubscribed</h1>"
            f"<p><strong>{safe_email}</strong> has been removed from future mailings.</p>"
            f"</body></html>"
        )
    )


@router.post("/unsubscribe/{token}")
def unsubscribe_one_click_post(token: str, db: Session = Depends(get_db)) -> dict[str, str]:
    """Handle RFC 8058 List-Unsubscribe one-click POST requests."""
    sub, _ = _process_unsubscribe(token, db)
    return {"status": "unsubscribed", "email": sub.email if sub else ""}


@router.get("/webversion/{send_uuid}", response_class=HTMLResponse)
def view_webversion(send_uuid: str, db: Session = Depends(get_db)) -> HTMLResponse:
    """Render archived HTML version of a sent campaign or automation email."""
    job = db.query(EmailSendJob).filter(EmailSendJob.send_uuid == send_uuid).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Web version not found.")

    safe_subj = html.escape(job.subject)
    return HTMLResponse(
        content=(
            f"<!doctype html><html><head><meta charset='utf-8' /><title>{safe_subj}</title></head>"
            f"<body style='margin:0;padding:24px;font-family:sans-serif;background:#f8fafc'>"
            f"<div style='max-width:680px;margin:0 auto;background:#ffffff;padding:24px;border-radius:8px;border:1px solid #e2e8f0'>"
            f"{job.body_html}"
            f"</div></body></html>"
        )
    )


def _slugify_brand(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "brand"


@public_router.get("/subscribe-form/{list_id}", response_model=PublicSubscribeFormRead)
def get_public_subscribe_form(list_id: int, db: Session = Depends(get_db)) -> PublicSubscribeFormRead:
    """Return unauthenticated public metadata for rendering a hosted subscribe page or embed widget."""
    brand_list = db.query(BrandList).filter(BrandList.id == list_id).first()
    if not brand_list:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscribe form list not found.")
    brand = db.query(Brand).filter(Brand.id == brand_list.brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")

    custom_fields = (
        db.query(ListCustomField)
        .filter(ListCustomField.list_id == brand_list.id)
        .order_by(ListCustomField.id.asc())
        .all()
    )
    return PublicSubscribeFormRead(
        brand_id=brand.id,
        brand_name=brand.brand_name,
        brand_slug=_slugify_brand(brand.brand_name),
        brand_logo=brand.brand_logo,
        list_id=brand_list.id,
        list_name=brand_list.list_name,
        opt_in_type=brand_list.opt_in_type,  # type: ignore[arg-type]
        subscribe_form_title=brand_list.subscribe_form_title,
        subscribe_form_description=brand_list.subscribe_form_description,
        custom_fields=[ListCustomFieldRead.model_validate(f) for f in custom_fields],
    )
