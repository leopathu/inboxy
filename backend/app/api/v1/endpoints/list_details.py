import csv
import io
import json
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.v1.endpoints.blocklist import find_blocklist_match
from app.api.v1.endpoints.brands import (
    serialize_brand_list,
    serialize_subscriber,
    sync_matching_brand_segments,
)
from app.core.auth import AuthPrincipal, require_brand_editor, require_brand_viewer
from app.core.rate_limit import subscribe_rate_limiter
from app.db.database import get_db
from app.models.admin import (
    ActivityLog,
    Brand,
    BrandList,
    BrandSubscriber,
    EmailSendJob,
    ListAutoresponder,
    ListCustomField,
    ListSegment,
    utc_now,
)
from app.services.delivery import (
    _personalize_text,
    enroll_subscriber_in_automations,
    ensure_subscriber_token,
    select_active_smtp_server,
)
from app.services.webhooks_outbound import dispatch_brand_webhook_event
from app.schemas.admin import (
    BrandListRead,
    BrandListUpdate,
    BrandSubscriberCreate,
    BrandSubscriberRead,
    BulkDeleteSubscribersRequest,
    BulkImportRequest,
    BulkImportResponse,
    DailyGrowthPoint,
    ListAutoresponderCreate,
    ListAutoresponderRead,
    ListAutoresponderUpdate,
    ListCustomFieldCreate,
    ListCustomFieldRead,
    ListDetailResponse,
    ListSegmentCreate,
    ListSegmentRead,
    MassUnsubscribeRequest,
    MassUnsubscribeResponse,
    SegmentCondition,
    SubscribeFormSubmitRequest,
    SubscriberGdprExportResponse,
)

router = APIRouter(prefix="/brands/{brand_id}/lists/{list_id}", tags=["brand-list-detail"])

VALID_STATUSES = ("active", "unsubscribed", "unconfirmed", "bounced", "spam")
EMAIL_ADAPTER = TypeAdapter(str)


def _slugify_key(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.strip().lower()).strip("_")
    return slug or "field"


def _get_brand_and_list(brand_id: int, list_id: int, db: Session) -> tuple[Brand, BrandList]:
    brand = db.query(Brand).filter(Brand.id == brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")
    brand_list = (
        db.query(BrandList)
        .filter(BrandList.id == list_id, BrandList.brand_id == brand_id)
        .first()
    )
    if not brand_list:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="List not found.")
    return brand, brand_list


def _list_subscribers_query(brand_id: int, brand_list: BrandList, db: Session):
    return db.query(BrandSubscriber).filter(
        BrandSubscriber.brand_id == brand_id,
        or_(
            BrandSubscriber.list_id == brand_list.id,
            (BrandSubscriber.list_id.is_(None))
            & (func.lower(BrandSubscriber.list_name) == brand_list.list_name.lower()),
        ),
    )


def _evaluate_segment(
    subscribers: list[BrandSubscriberRead],
    match_type: str,
    conditions: list[SegmentCondition],
) -> int:
    if not conditions:
        return len(subscribers)

    def matches_condition(sub: BrandSubscriberRead, cond: SegmentCondition) -> bool:
        field_key = cond.field.strip().lower()
        if field_key == "status":
            actual = sub.status
        elif field_key == "email":
            actual = str(sub.email)
        elif field_key == "name":
            actual = sub.name
        elif field_key == "mobile":
            actual = sub.mobile
        else:
            actual = sub.custom_fields.get(cond.field, sub.custom_fields.get(field_key, ""))

        actual_norm = actual.lower()
        target_norm = cond.value.strip().lower()

        if cond.operator == "equals":
            return actual_norm == target_norm
        if cond.operator == "not_equals":
            return actual_norm != target_norm
        return target_norm in actual_norm

    matched = 0
    for sub in subscribers:
        results = [matches_condition(sub, cond) for cond in conditions]
        if (all(results) if match_type == "all" else any(results)):
            matched += 1
    return matched


def _serialize_segment(
    seg: ListSegment, subscribers: list[BrandSubscriberRead]
) -> ListSegmentRead:
    try:
        raw_conditions = json.loads(seg.conditions_json or "[]")
        conditions = [SegmentCondition(**item) for item in raw_conditions]
    except (json.JSONDecodeError, ValidationError, TypeError):
        conditions = []
    return ListSegmentRead(
        id=seg.id,
        list_id=seg.list_id,
        name=seg.name,
        match_type=seg.match_type,  # type: ignore[arg-type]
        conditions=conditions,
        matching_count=_evaluate_segment(subscribers, seg.match_type, conditions),
        created_at=seg.created_at,
    )


def _filter_subscribers(
    subs: list[BrandSubscriberRead],
    sub_status: str | None,
    search: str | None,
) -> list[BrandSubscriberRead]:
    filtered = subs
    if sub_status and sub_status != "all":
        filtered = [s for s in filtered if s.status == sub_status]
    if search:
        needle = search.strip().lower()
        filtered = [
            s
            for s in filtered
            if needle in s.name.lower()
            or needle in str(s.email).lower()
            or needle in s.mobile.lower()
        ]
    return filtered


@router.get("", response_model=ListDetailResponse)
def get_list_detail(
    brand_id: int,
    list_id: int,
    sub_status: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> ListDetailResponse:
    """Return full list analytics, subscribers, custom fields, autoresponders, and segments."""
    brand, brand_list = _get_brand_and_list(brand_id, list_id, db)

    all_orm_subs = (
        _list_subscribers_query(brand_id, brand_list, db)
        .order_by(BrandSubscriber.subscribed_at.desc(), BrandSubscriber.id.desc())
        .all()
    )
    all_subs = [serialize_subscriber(sub) for sub in all_orm_subs]

    status_breakdown = {key: 0 for key in VALID_STATUSES}
    for sub in all_subs:
        status_breakdown[sub.status] = status_breakdown.get(sub.status, 0) + 1

    today = datetime.now(timezone.utc).date()
    day_counts: dict[str, int] = {}
    for sub in all_subs:
        day_iso = sub.subscribed_at.astimezone(timezone.utc).date().isoformat()
        day_counts[day_iso] = day_counts.get(day_iso, 0) + 1
    daily_growth = [
        DailyGrowthPoint(
            date=(today - timedelta(days=13 - idx)).isoformat(),
            added=day_counts.get((today - timedelta(days=13 - idx)).isoformat(), 0),
        )
        for idx in range(14)
    ]

    filtered_subs = _filter_subscribers(all_subs, sub_status, search)

    custom_fields = (
        db.query(ListCustomField)
        .filter(ListCustomField.list_id == brand_list.id)
        .order_by(ListCustomField.created_at.asc(), ListCustomField.id.asc())
        .all()
    )
    autoresponders = (
        db.query(ListAutoresponder)
        .filter(ListAutoresponder.list_id == brand_list.id)
        .order_by(ListAutoresponder.created_at.desc(), ListAutoresponder.id.desc())
        .all()
    )
    segments_orm = (
        db.query(ListSegment)
        .filter(ListSegment.list_id == brand_list.id)
        .order_by(ListSegment.created_at.desc(), ListSegment.id.desc())
        .all()
    )

    return ListDetailResponse(
        brand=brand,
        list=serialize_brand_list(brand_list, len(all_subs)),
        status_breakdown=status_breakdown,
        daily_growth=daily_growth,
        subscribers=filtered_subs,
        custom_fields=custom_fields,
        autoresponders=autoresponders,
        segments=[_serialize_segment(seg, all_subs) for seg in segments_orm],
    )


@router.patch("", response_model=BrandListRead)
def update_list_settings(
    brand_id: int,
    list_id: int,
    payload: BrandListUpdate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandListRead:
    """Update list settings and subscribe form preferences."""
    brand, brand_list = _get_brand_and_list(brand_id, list_id, db)
    new_name = payload.list_name.strip()

    duplicate = (
        db.query(BrandList)
        .filter(
            BrandList.brand_id == brand_id,
            func.lower(BrandList.list_name) == new_name.lower(),
            BrandList.id != list_id,
        )
        .first()
    )
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Another list in this brand already uses that name.",
        )

    brand_list.list_name = new_name
    brand_list.opt_in_type = payload.opt_in_type
    brand_list.subscribe_form_title = payload.subscribe_form_title.strip()
    brand_list.subscribe_form_description = payload.subscribe_form_description.strip()
    brand_list.confirmation_redirect_url = payload.confirmation_redirect_url.strip()
    brand_list.unsubscribe_redirect_url = payload.unsubscribe_redirect_url.strip()
    brand_list.send_thank_you_email = payload.send_thank_you_email
    brand_list.thank_you_subject = payload.thank_you_subject.strip()
    brand_list.thank_you_message = payload.thank_you_message
    brand_list.double_opt_in_subject = payload.double_opt_in_subject.strip()
    brand_list.double_opt_in_message = payload.double_opt_in_message
    brand_list.send_unsubscribe_email = payload.send_unsubscribe_email
    brand_list.goodbye_subject = payload.goodbye_subject.strip()
    brand_list.goodbye_message = payload.goodbye_message
    brand_list.updated_at = utc_now()

    for sub in _list_subscribers_query(brand_id, brand_list, db).all():
        sub.list_id = brand_list.id
        sub.list_name = new_name

    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Updated list settings",
            target=f"{brand.brand_name}: {new_name}",
            status="success",
            details=f"Opt-in={payload.opt_in_type}.",
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(brand_list)
    count = _list_subscribers_query(brand_id, brand_list, db).count()
    return serialize_brand_list(brand_list, count)


def _create_list_subscriber_internal(
    brand_id: int,
    list_id: int,
    payload: BrandSubscriberCreate,
    db: Session,
    from_subscribe_form: bool = False,
) -> BrandSubscriberRead:
    brand, brand_list = _get_brand_and_list(brand_id, list_id, db)
    normalized_email = payload.email.lower()
    blocked = find_blocklist_match(brand.id, normalized_email, db)
    if blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Subscriber blocked by brand {blocked.entry_type} blocklist ({blocked.value}).",
        )
    existing = (
        _list_subscribers_query(brand_id, brand_list, db)
        .filter(BrandSubscriber.email == normalized_email)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A subscriber with this email already exists in this list.",
        )

    now = utc_now()
    sub = BrandSubscriber(
        brand_id=brand.id,
        list_id=brand_list.id,
        name=payload.name.strip(),
        email=normalized_email,
        mobile=payload.mobile.strip(),
        list_name=brand_list.list_name,
        status=payload.status,
        custom_fields_json=json.dumps({k: str(v) for k, v in payload.custom_fields.items()}),
        subscribed_at=now,
    )
    db.add(sub)
    db.flush()
    sync_matching_brand_segments(brand.id, brand_list.id, db)

    if sub.status == "active":
        enroll_subscriber_in_automations(brand.id, brand_list.id, "list_subscribe", sub, db)

    if from_subscribe_form:
        smtp_srv = select_active_smtp_server(db, brand_id=brand.id)
        unsub_token = ensure_subscriber_token(brand.id, brand_list.id, sub.id, "unsubscribe", db)
        if sub.status == "unconfirmed":
            confirm_token = ensure_subscriber_token(brand.id, brand_list.id, sub.id, "confirm", db)
            send_uuid = f"doi-{sub.id}-{confirm_token[:8]}"
            msg_html = _personalize_text(
                brand_list.double_opt_in_message,
                sub.name,
                sub.email,
                sub.custom_fields_json,
                send_uuid,
                unsub_token,
                confirm_token,
            )
            db.add(
                EmailSendJob(
                    send_uuid=send_uuid,
                    brand_id=brand.id,
                    subscriber_id=sub.id,
                    smtp_server_id=smtp_srv.id if smtp_srv else None,
                    recipient_email=sub.email,
                    subject=brand_list.double_opt_in_subject.replace("[Name]", sub.name),
                    from_name=brand.from_name,
                    from_email=brand.from_email,
                    reply_to_email=brand.reply_to_email,
                    body_html=msg_html,
                    plain_text="",
                    unsubscribe_token=unsub_token,
                    status="queued",
                    created_at=now,
                )
            )
        elif sub.status == "active" and brand_list.send_thank_you_email:
            send_uuid = f"ty-{sub.id}-{unsub_token[:8]}"
            msg_html = _personalize_text(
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
                    recipient_email=sub.email,
                    subject=brand_list.thank_you_subject.replace("[Name]", sub.name),
                    from_name=brand.from_name,
                    from_email=brand.from_email,
                    reply_to_email=brand.reply_to_email,
                    body_html=msg_html,
                    plain_text="",
                    unsubscribe_token=unsub_token,
                    status="queued",
                    created_at=now,
                )
            )

    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Added list subscriber",
            target=f"{brand_list.list_name}: {sub.email}",
            status="success",
            details=f"Status={sub.status}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(sub)
    return serialize_subscriber(sub)


@router.post(
    "/subscribers",
    response_model=BrandSubscriberRead,
    status_code=status.HTTP_201_CREATED,
)
def add_list_subscriber(
    brand_id: int,
    list_id: int,
    payload: BrandSubscriberCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandSubscriberRead:
    """Add a single subscriber (with default & custom fields) directly to this list."""
    return _create_list_subscriber_internal(brand_id, list_id, payload, db)


@router.post("/subscribers/bulk-import", response_model=BulkImportResponse)
def bulk_import_subscribers(
    brand_id: int,
    list_id: int,
    payload: BulkImportRequest,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BulkImportResponse:
    """Bulk import subscribers from CSV text or structured rows."""
    brand, brand_list = _get_brand_and_list(brand_id, list_id, db)

    parsed_rows: list[dict[str, str]] = []
    if payload.csv_text and payload.csv_text.strip():
        reader = csv.DictReader(io.StringIO(payload.csv_text.strip()))
        if not reader.fieldnames:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="CSV header row is required (e.g. name,email,mobile,status).",
            )
        for row in reader:
            cleaned = {
                (k or "").strip(): (v or "").strip()
                for k, v in row.items()
                if k is not None
            }
            parsed_rows.append(cleaned)
    elif payload.rows:
        for row in payload.rows:
            merged: dict[str, str] = {
                "name": row.name.strip(),
                "email": row.email.strip(),
                "mobile": row.mobile.strip(),
                "status": row.status.strip() or "active",
            }
            for k, v in row.custom_fields.items():
                merged[str(k)] = str(v)
            parsed_rows.append(merged)
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide CSV text or subscriber rows to import.",
        )

    existing_emails = {
        row[0].lower()
        for row in _list_subscribers_query(brand_id, brand_list, db)
        .with_entities(BrandSubscriber.email)
        .all()
    }
    custom_defs = db.query(ListCustomField).filter(ListCustomField.list_id == brand_list.id).all()
    custom_keys_by_name = {f.field_name.lower(): f.field_key for f in custom_defs}
    custom_keys = {f.field_key.lower(): f.field_key for f in custom_defs}

    imported = 0
    skipped = 0
    errors: list[str] = []
    now = utc_now()

    for idx, raw in enumerate(parsed_rows, start=1):
        lowered = {k.lower(): v for k, v in raw.items()}
        email_val = lowered.get("email", "").strip().lower()
        if not email_val or "@" not in email_val or "." not in email_val.split("@")[-1]:
            skipped += 1
            errors.append(f"Row {idx}: invalid or missing email '{email_val}'.")
            continue

        if email_val in existing_emails:
            skipped += 1
            continue

        blocked = find_blocklist_match(brand.id, email_val, db)
        if blocked:
            skipped += 1
            errors.append(
                f"Row {idx}: '{email_val}' blocked by {blocked.entry_type} blocklist ({blocked.value})."
            )
            continue

        name_val = lowered.get("name", "").strip() or email_val.split("@")[0]
        mobile_val = lowered.get("mobile", "").strip()
        status_val = lowered.get("status", "active").strip().lower()
        if status_val not in VALID_STATUSES:
            status_val = "active"

        custom_map: dict[str, str] = {}
        reserved = {"name", "email", "mobile", "status"}
        for key, value in raw.items():
            lk = key.lower()
            if lk in reserved or not value:
                continue
            target_key = custom_keys.get(lk) or custom_keys_by_name.get(lk) or _slugify_key(key)
            custom_map[target_key] = value

        db.add(
            BrandSubscriber(
                brand_id=brand.id,
                list_id=brand_list.id,
                name=name_val,
                email=email_val,
                mobile=mobile_val,
                list_name=brand_list.list_name,
                status=status_val,
                custom_fields_json=json.dumps(custom_map),
                subscribed_at=now,
            )
        )
        existing_emails.add(email_val)
        imported += 1

    if imported > 0:
        db.flush()
        sync_matching_brand_segments(brand.id, brand_list.id, db)
        db.add(
            ActivityLog(
                actor_name=brand.from_name,
                actor_email=brand.admin_email,
                action="Bulk imported subscribers",
                target=f"{brand_list.list_name}",
                status="success",
                details=f"Imported={imported}, skipped={skipped}.",
                created_at=now,
            )
        )
    db.commit()
    return BulkImportResponse(imported=imported, skipped=skipped, errors=errors[:10])


@router.post("/subscribers/bulk-delete")
def bulk_delete_subscribers(
    brand_id: int,
    list_id: int,
    payload: BulkDeleteSubscribersRequest,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    """Delete selected subscribers from the list."""
    brand, brand_list = _get_brand_and_list(brand_id, list_id, db)
    targets = (
        _list_subscribers_query(brand_id, brand_list, db)
        .filter(BrandSubscriber.id.in_(payload.subscriber_ids))
        .all()
    )
    deleted_count = len(targets)
    for sub in targets:
        db.delete(sub)

    if deleted_count > 0:
        db.add(
            ActivityLog(
                actor_name=brand.from_name,
                actor_email=brand.admin_email,
                action="Bulk deleted subscribers",
                target=brand_list.list_name,
                status="warning",
                details=f"Removed {deleted_count} subscriber(s).",
                created_at=utc_now(),
            )
        )
    db.commit()
    return {"deleted_count": deleted_count}


@router.post("/subscribers/mass-unsubscribe", response_model=MassUnsubscribeResponse)
def mass_unsubscribe_subscribers(
    brand_id: int,
    list_id: int,
    payload: MassUnsubscribeRequest,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> MassUnsubscribeResponse:
    """Unsubscribe selected IDs, a batch of email addresses, or all active list subscribers."""
    brand, brand_list = _get_brand_and_list(brand_id, list_id, db)
    query = _list_subscribers_query(brand_id, brand_list, db)

    if payload.unsubscribe_all:
        targets = query.filter(BrandSubscriber.status != "unsubscribed").all()
    elif payload.subscriber_ids:
        targets = query.filter(BrandSubscriber.id.in_(payload.subscriber_ids)).all()
    elif payload.emails:
        normalized = [e.strip().lower() for e in payload.emails if e.strip()]
        targets = query.filter(BrandSubscriber.email.in_(normalized)).all()
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Select subscribers, provide email addresses, or choose unsubscribe all.",
        )

    updated = 0
    for sub in targets:
        if sub.status != "unsubscribed":
            sub.status = "unsubscribed"
            updated += 1

    if updated > 0:
        db.flush()
        sync_matching_brand_segments(brand.id, brand_list.id, db)
        db.add(
            ActivityLog(
                actor_name=brand.from_name,
                actor_email=brand.admin_email,
                action="Mass unsubscribed subscribers",
                target=brand_list.list_name,
                status="warning",
                details=f"Marked {updated} subscriber(s) as unsubscribed.",
                created_at=utc_now(),
            )
        )
    db.commit()
    return MassUnsubscribeResponse(updated_count=updated)


@router.get("/subscribers/export")
def export_list_subscribers(
    brand_id: int,
    list_id: int,
    sub_status: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Export subscribers in the list (supporting optional status and search filters) as CSV."""
    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    all_subs = [
        serialize_subscriber(sub)
        for sub in _list_subscribers_query(brand_id, brand_list, db)
        .order_by(BrandSubscriber.subscribed_at.desc())
        .all()
    ]
    subs = _filter_subscribers(all_subs, sub_status, search)
    custom_fields = (
        db.query(ListCustomField)
        .filter(ListCustomField.list_id == brand_list.id)
        .order_by(ListCustomField.id.asc())
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    header = ["Name", "Email", "Mobile", "Status", "Subscribed At"] + [
        f.field_name for f in custom_fields
    ]
    writer.writerow(header)
    for sub in subs:
        row = [
            sub.name,
            str(sub.email),
            sub.mobile,
            sub.status,
            sub.subscribed_at.isoformat(),
        ] + [sub.custom_fields.get(f.field_key, "") for f in custom_fields]
        writer.writerow(row)

    output.seek(0)
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", brand_list.list_name).strip("-") or "subscribers"
    status_suffix = (
        f"-{re.sub(r'[^a-z0-9_-]+', '', sub_status.lower())}"
        if sub_status and sub_status != "all"
        else ""
    )
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}{status_suffix}-subscribers.csv"'
        },
    )


@router.post(
    "/subscribe",
    response_model=BrandSubscriberRead,
    status_code=status.HTTP_201_CREATED,
)
def submit_subscribe_form(
    brand_id: int,
    list_id: int,
    payload: SubscribeFormSubmitRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> BrandSubscriberRead:
    """Handle a Subscribe Form submission with rate limiting, honeypot/CAPTCHA anti-spam checks and Single/Double Opt-In."""
    client_ip = request.client.host if request.client else "local"
    allowed, retry_after = subscribe_rate_limiter.allow(f"{client_ip}:{brand_id}:{list_id}")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded. Retry in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )
    if payload.website_hp.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Automated spam submission rejected.",
        )
    if payload.captcha_expected.strip() and (
        payload.captcha_answer.strip() != payload.captcha_expected.strip()
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Verification check failed. Please solve the math prompt correctly.",
        )

    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    initial_status = "unconfirmed" if brand_list.opt_in_type == "double" else "active"
    created = _create_list_subscriber_internal(
        brand_id=brand_id,
        list_id=list_id,
        payload=BrandSubscriberCreate(
            name=payload.name,
            email=payload.email,
            mobile=payload.mobile,
            list_name=brand_list.list_name,
            list_id=brand_list.id,
            status=initial_status,  # type: ignore[arg-type]
            custom_fields=payload.custom_fields,
        ),
        db=db,
        from_subscribe_form=True,
    )
    dispatch_brand_webhook_event(
        brand_id,
        "subscriber.created",
        {"subscriber_id": created.id, "email": str(created.email), "list_id": list_id, "status": created.status},
        db,
    )
    db.commit()
    return created


@router.get("/subscribers/{subscriber_id}/gdpr-export", response_model=SubscriberGdprExportResponse)
def export_subscriber_gdpr_data(
    brand_id: int,
    list_id: int,
    subscriber_id: int,
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> SubscriberGdprExportResponse:
    """Export complete GDPR-portable profile and delivery/tracking history for a subscriber."""
    _get_brand_and_list(brand_id, list_id, db)
    sub = (
        db.query(BrandSubscriber)
        .filter(BrandSubscriber.id == subscriber_id, BrandSubscriber.brand_id == brand_id)
        .first()
    )
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscriber not found.")
    jobs = (
        db.query(EmailSendJob)
        .filter(EmailSendJob.brand_id == brand_id, EmailSendJob.recipient_email == sub.email.lower())
        .order_by(EmailSendJob.id.desc())
        .all()
    )
    history = [
        {
            "job_id": j.id,
            "send_uuid": j.send_uuid,
            "subject": j.subject,
            "status": j.status,
            "sent_at": j.sent_at.isoformat() if j.sent_at else None,
            "opened_at": j.opened_at.isoformat() if j.opened_at else None,
            "clicked_at": j.clicked_at.isoformat() if j.clicked_at else None,
        }
        for j in jobs
    ]
    return SubscriberGdprExportResponse(
        brand_id=brand_id,
        subscriber=serialize_subscriber(sub),
        send_history=history,
        exported_at=utc_now(),
    )


@router.delete("/subscribers/{subscriber_id}/gdpr-erase")
def erase_subscriber_gdpr_pii(
    brand_id: int,
    list_id: int,
    subscriber_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Anonymize/erase subscriber PII for GDPR Right-to-Erasure while preserving anonymized stats."""
    _get_brand_and_list(brand_id, list_id, db)
    sub = (
        db.query(BrandSubscriber)
        .filter(BrandSubscriber.id == subscriber_id, BrandSubscriber.brand_id == brand_id)
        .first()
    )
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscriber not found.")

    anon_email = f"erased-{sub.id}@redacted.inboxy.dev"
    old_email = sub.email.lower()
    sub.name = "Erased Subscriber"
    sub.email = anon_email
    sub.mobile = ""
    sub.status = "unsubscribed"
    sub.custom_fields_json = "{}"

    for job in (
        db.query(EmailSendJob)
        .filter(EmailSendJob.brand_id == brand_id, EmailSendJob.recipient_email == old_email)
        .all()
    ):
        job.recipient_email = anon_email

    db.add(
        ActivityLog(
            actor_name="GDPR Erasure",
            actor_email="privacy@inboxy.dev",
            action="Anonymized subscriber PII (GDPR)",
            target=f"Subscriber #{sub.id}",
            status="warning",
            details="Personal contact data erased.",
            created_at=utc_now(),
        )
    )
    db.commit()
    return {"status": "erased", "anonymized_email": anon_email}


@router.post(
    "/custom-fields",
    response_model=ListCustomFieldRead,
    status_code=status.HTTP_201_CREATED,
)
def create_custom_field(
    brand_id: int,
    list_id: int,
    payload: ListCustomFieldCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> ListCustomFieldRead:
    """Create a custom field definition for subscribers in this list."""
    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    field_key = _slugify_key(payload.field_name)
    if field_key in {"name", "email", "mobile", "status"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That key conflicts with a default subscriber field.",
        )

    existing = (
        db.query(ListCustomField)
        .filter(ListCustomField.list_id == brand_list.id, ListCustomField.field_key == field_key)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A custom field with this name already exists in this list.",
        )

    field = ListCustomField(
        list_id=brand_list.id,
        field_name=payload.field_name.strip(),
        field_key=field_key,
        field_type=payload.field_type,
        required=payload.required,
        created_at=utc_now(),
    )
    db.add(field)
    db.commit()
    db.refresh(field)
    return field


@router.delete("/custom-fields/{field_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_custom_field(
    brand_id: int,
    list_id: int,
    field_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> None:
    """Remove a custom field definition from this list."""
    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    field = (
        db.query(ListCustomField)
        .filter(ListCustomField.id == field_id, ListCustomField.list_id == brand_list.id)
        .first()
    )
    if not field:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Custom field not found.")
    db.delete(field)
    db.commit()


@router.post(
    "/autoresponders",
    response_model=ListAutoresponderRead,
    status_code=status.HTTP_201_CREATED,
)
def create_autoresponder(
    brand_id: int,
    list_id: int,
    payload: ListAutoresponderCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> ListAutoresponderRead:
    """Create an autoresponder rule for this list."""
    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    responder = ListAutoresponder(
        list_id=brand_list.id,
        name=payload.name.strip(),
        trigger_type=payload.trigger_type,
        delay_hours=0 if payload.trigger_type == "on_subscribe" else payload.delay_hours,
        subject=payload.subject.strip(),
        body=payload.body.strip(),
        is_active=payload.is_active,
        created_at=utc_now(),
    )
    db.add(responder)
    db.commit()
    db.refresh(responder)
    return responder


@router.patch("/autoresponders/{responder_id}", response_model=ListAutoresponderRead)
def update_autoresponder(
    brand_id: int,
    list_id: int,
    responder_id: int,
    payload: ListAutoresponderUpdate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> ListAutoresponderRead:
    """Enable or pause an autoresponder."""
    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    responder = (
        db.query(ListAutoresponder)
        .filter(ListAutoresponder.id == responder_id, ListAutoresponder.list_id == brand_list.id)
        .first()
    )
    if not responder:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Autoresponder not found.")
    responder.is_active = payload.is_active
    db.commit()
    db.refresh(responder)
    return responder


@router.delete("/autoresponders/{responder_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_autoresponder(
    brand_id: int,
    list_id: int,
    responder_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> None:
    """Delete an autoresponder from this list."""
    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    responder = (
        db.query(ListAutoresponder)
        .filter(ListAutoresponder.id == responder_id, ListAutoresponder.list_id == brand_list.id)
        .first()
    )
    if not responder:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Autoresponder not found.")
    db.delete(responder)
    db.commit()


@router.post(
    "/segments",
    response_model=ListSegmentRead,
    status_code=status.HTTP_201_CREATED,
)
def create_segment(
    brand_id: int,
    list_id: int,
    payload: ListSegmentCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> ListSegmentRead:
    """Create a dynamic subscriber segment for this list."""
    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    seg = ListSegment(
        list_id=brand_list.id,
        name=payload.name.strip(),
        match_type=payload.match_type,
        conditions_json=json.dumps([c.model_dump() for c in payload.conditions]),
        created_at=utc_now(),
    )
    db.add(seg)
    db.commit()
    db.refresh(seg)
    all_subs = [
        serialize_subscriber(sub)
        for sub in _list_subscribers_query(brand_id, brand_list, db).all()
    ]
    return _serialize_segment(seg, all_subs)


@router.delete("/segments/{segment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_segment(
    brand_id: int,
    list_id: int,
    segment_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> None:
    """Delete a segment from this list."""
    _, brand_list = _get_brand_and_list(brand_id, list_id, db)
    seg = (
        db.query(ListSegment)
        .filter(ListSegment.id == segment_id, ListSegment.list_id == brand_list.id)
        .first()
    )
    if not seg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Segment not found.")
    db.delete(seg)
    db.commit()
