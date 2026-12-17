from __future__ import annotations

import hashlib
import hmac
import json
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app.core.security import decrypt_secret
from app.models.admin import BrandWebhookEndpoint, WebhookDeliveryLog, utc_now

ALLOWED_WEBHOOK_EVENTS = (
    "subscriber.created",
    "subscriber.confirmed",
    "subscriber.unsubscribed",
    "campaign.sent",
    "email.opened",
    "email.clicked",
    "email.bounced",
    "email.complained",
)


def _sign_webhook_payload(secret: str, payload_bytes: bytes) -> str:
    if not secret:
        return ""
    digest = hmac.new(secret.encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def dispatch_brand_webhook_event(
    brand_id: int,
    event_type: str,
    data: dict[str, Any],
    db: Session,
    http_client: httpx.Client | None = None,
) -> int:
    """Deliver signed JSON webhook notifications to active matching BrandWebhookEndpoints."""
    endpoints = (
        db.query(BrandWebhookEndpoint)
        .filter(BrandWebhookEndpoint.brand_id == brand_id, BrandWebhookEndpoint.is_active.is_(True))
        .all()
    )
    if not endpoints:
        return 0

    now = utc_now()
    envelope = {"event": event_type, "brand_id": brand_id, "timestamp": now.isoformat(), "data": data}
    payload_bytes = json.dumps(envelope, separators=(",", ":"), default=str).encode("utf-8")
    payload_text = payload_bytes.decode("utf-8")

    delivered_count = 0
    owns_client = http_client is None
    client = http_client or httpx.Client(timeout=5.0)

    try:
        for ep in endpoints:
            try:
                subscribed = json.loads(ep.events_json or "[]")
            except json.JSONDecodeError:
                subscribed = []
            if subscribed and event_type not in subscribed and "*" not in subscribed:
                continue

            secret = decrypt_secret(ep.signing_secret_encrypted)
            signature = _sign_webhook_payload(secret, payload_bytes)
            headers = {
                "Content-Type": "application/json",
                "User-Agent": "Inboxy-Webhooks/1.2",
                "X-Inboxy-Event": event_type,
            }
            if signature:
                headers["X-Inboxy-Signature"] = signature

            resp_status: int | None = None
            resp_body = ""
            delivery_status = "failed"
            try:
                resp = client.post(ep.url, content=payload_bytes, headers=headers)
                resp_status = resp.status_code
                resp_body = resp.text[:500]
                if 200 <= resp.status_code < 300:
                    delivery_status = "delivered"
                    delivered_count += 1
            except Exception as exc:
                resp_body = str(exc)[:500]

            db.add(
                WebhookDeliveryLog(
                    brand_id=brand_id,
                    endpoint_id=ep.id,
                    event_type=event_type,
                    payload_json=payload_text,
                    response_status=resp_status,
                    response_body=resp_body,
                    attempts=1,
                    status=delivery_status,
                    created_at=now,
                )
            )
    finally:
        if owns_client:
            client.close()

    db.flush()
    return delivered_count
