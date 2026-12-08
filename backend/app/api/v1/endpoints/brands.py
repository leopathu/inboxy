import json
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.v1.endpoints.blocklist import find_blocklist_match
from app.core.security import hash_password
from app.db.database import get_db
from app.models.admin import (
    ActivityLog,
    Brand,
    BrandCampaign,
    BrandList,
    BrandSubscriber,
    BrandTemplate,
    ListCustomField,
    User,
    utc_now,
)
from app.schemas.admin import (
    BrandCampaignCreate,
    BrandCampaignRead,
    BrandCampaignUpdate,
    BrandCreate,
    BrandCustomFieldRef,
    BrandDashboardResponse,
    BrandListCollectionResponse,
    BrandListCreate,
    BrandListRead,
    BrandListResponse,
    BrandRead,
    BrandSubscriberCreate,
    BrandSubscriberRead,
    BrandUpdate,
    CampaignAttachment,
    CampaignTestSendRequest,
    CampaignTestSendResponse,
    KpiMetric,
    SegmentEventType,
    TrafficPoint,
)

router = APIRouter(prefix="/brands", tags=["brands"])

ALLOWED_LOGO_PREFIXES = (
    "https://",
    "http://",
    "data:image/png;base64,",
    "data:image/jpeg;base64,",
    "data:image/jpg;base64,",
    "data:image/webp;base64,",
    "data:image/gif;base64,",
)


def _validate_logo_value(raw_logo: str) -> str:
    logo = raw_logo.strip()
    if not logo:
        return ""
    if not logo.lower().startswith(ALLOWED_LOGO_PREFIXES):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Brand logo must be an HTTP(S) image URL or a PNG/JPEG/WEBP/GIF image upload.",
        )
    return logo


@router.get("", response_model=BrandListResponse)
def list_brands(
    search: str | None = Query(default=None, description="Filter by brand, sender, or admin email"),
    db: Session = Depends(get_db),
) -> BrandListResponse:
    """Return configured brands ordered newest first."""
    query = db.query(Brand)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Brand.brand_name.ilike(pattern),
                Brand.from_name.ilike(pattern),
                Brand.from_email.ilike(pattern),
                Brand.reply_to_email.ilike(pattern),
                Brand.admin_email.ilike(pattern),
            )
        )
    items = query.order_by(Brand.created_at.desc(), Brand.id.desc()).all()
    return BrandListResponse(items=items, total=len(items))


@router.post("", response_model=BrandRead, status_code=status.HTTP_201_CREATED)
def create_brand(payload: BrandCreate, db: Session = Depends(get_db)) -> BrandRead:
    """Create a brand and provision its brand admin user account in one transaction."""
    brand_name = payload.brand_name.strip()
    admin_email = payload.admin_email.lower()
    brand_logo = _validate_logo_value(payload.brand_logo)

    existing_brand = (
        db.query(Brand).filter(func.lower(Brand.brand_name) == brand_name.lower()).first()
    )
    if existing_brand:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A brand with this name already exists.",
        )

    existing_user = db.query(User).filter(User.email == admin_email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user account with this brand admin email already exists.",
        )

    now = utc_now()
    admin_user = User(
        name=f"{brand_name} Admin",
        email=admin_email,
        role="admin",
        status="active",
        department=brand_name,
        password_hash=hash_password(payload.admin_password),
        last_active=now,
        created_at=now,
    )
    db.add(admin_user)
    db.flush()

    brand = Brand(
        brand_name=brand_name,
        from_name=payload.from_name.strip(),
        from_email=payload.from_email.lower(),
        reply_to_email=payload.reply_to_email.lower(),
        brand_logo=brand_logo,
        sending_limit_type=payload.sending_limit_type,
        sending_limit=payload.sending_limit,
        reset_day_of_month=payload.reset_day_of_month,
        admin_user_id=admin_user.id,
        admin_email=admin_email,
        created_at=now,
        updated_at=now,
    )
    db.add(brand)
    db.add(
        ActivityLog(
            actor_name="Admin Console",
            actor_email="admin@inboxy.dev",
            action="Created brand and brand admin account",
            target=f"{brand.brand_name} ({admin_email})",
            status="success",
            details=(
                f"Sender {brand.from_name} <{brand.from_email}>, "
                f"limit={brand.sending_limit_type}"
                + (f":{brand.sending_limit}" if brand.sending_limit else "")
                + "."
            ),
            created_at=now,
        )
    )
    db.commit()
    db.refresh(brand)
    return brand


@router.delete("/{brand_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brand(brand_id: int, db: Session = Depends(get_db)) -> None:
    """Delete a brand record and log the action."""
    brand = db.query(Brand).filter(Brand.id == brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")

    brand_name = brand.brand_name
    db.delete(brand)
    db.add(
        ActivityLog(
            actor_name="Admin Console",
            actor_email="admin@inboxy.dev",
            action="Removed brand",
            target=brand_name,
            status="warning",
            details="Brand configuration deleted via Admin Console.",
            created_at=utc_now(),
        )
    )
    db.commit()


def _get_brand_or_404(brand_id: int, db: Session) -> Brand:
    brand = db.query(Brand).filter(Brand.id == brand_id).first()
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found.")
    return brand


@router.get("/{brand_id}", response_model=BrandRead)
def get_brand(brand_id: int, db: Session = Depends(get_db)) -> BrandRead:
    """Retrieve a single brand by ID."""
    return _get_brand_or_404(brand_id, db)


def serialize_subscriber(sub: BrandSubscriber) -> BrandSubscriberRead:
    """Serialize a BrandSubscriber ORM instance including parsed custom fields."""
    try:
        parsed_fields = json.loads(sub.custom_fields_json or "{}")
        custom_fields = (
            {str(k): str(v) for k, v in parsed_fields.items()}
            if isinstance(parsed_fields, dict)
            else {}
        )
    except json.JSONDecodeError:
        custom_fields = {}

    return BrandSubscriberRead(
        id=sub.id,
        brand_id=sub.brand_id,
        list_id=sub.list_id,
        name=sub.name,
        email=sub.email,
        mobile=sub.mobile,
        list_name=sub.list_name,
        status=sub.status,  # type: ignore[arg-type]
        custom_fields=custom_fields,
        subscribed_at=sub.subscribed_at,
    )


def serialize_campaign(campaign: BrandCampaign) -> BrandCampaignRead:
    """Serialize a BrandCampaign ORM instance with parsed attachments and list IDs."""
    try:
        raw_att = json.loads(campaign.attachments_json or "[]")
        attachments = [CampaignAttachment(**item) for item in raw_att] if isinstance(raw_att, list) else []
    except (json.JSONDecodeError, TypeError, ValueError):
        attachments = []

    try:
        raw_lists = json.loads(campaign.list_ids_json or "[]")
        list_ids = [int(i) for i in raw_lists] if isinstance(raw_lists, list) else []
    except (json.JSONDecodeError, TypeError, ValueError):
        list_ids = []

    return BrandCampaignRead(
        id=campaign.id,
        brand_id=campaign.brand_id,
        subject=campaign.subject,
        from_name=campaign.from_name,
        from_email=campaign.from_email,
        reply_to_email=campaign.reply_to_email,
        query_string=campaign.query_string,
        attachments=attachments,
        track_opens=campaign.track_opens,
        track_clicks=campaign.track_clicks,
        save_as_template=campaign.save_as_template,
        check_broken_links=campaign.check_broken_links,
        body_html=campaign.body_html,
        plain_text=campaign.plain_text,
        list_ids=list_ids,
        scheduled_at=campaign.scheduled_at,
        status=campaign.status,  # type: ignore[arg-type]
        recipients_count=campaign.recipients_count,
        open_rate=campaign.open_rate,
        click_rate=campaign.click_rate,
        created_at=campaign.created_at,
    )


def _parse_segment_list_ids(raw: str) -> list[int]:
    try:
        parsed = json.loads(raw or "[]")
        return [int(x) for x in parsed] if isinstance(parsed, list) else []
    except (json.JSONDecodeError, TypeError, ValueError):
        return []


def _parse_segment_events(raw: str) -> list[SegmentEventType]:
    allowed = {"opened", "clicked", "subscribed", "unsubscribed", "bounced", "spam"}
    try:
        parsed = json.loads(raw or "[]")
        if not isinstance(parsed, list):
            return []
        return [str(x).lower() for x in parsed if str(x).lower() in allowed]  # type: ignore[return-value]
    except json.JSONDecodeError:
        return []


def _subscriber_matches_segment_events(sub: BrandSubscriber, events: set[str]) -> bool:
    if not events:
        return False
    try:
        raw_cf = json.loads(sub.custom_fields_json or "{}")
        cf = {str(k).lower(): str(v).lower() for k, v in raw_cf.items()} if isinstance(raw_cf, dict) else {}
    except json.JSONDecodeError:
        cf = {}

    if "unsubscribed" in events and sub.status == "unsubscribed":
        return True
    if "bounced" in events and sub.status == "bounced":
        return True
    if "spam" in events and sub.status == "spam":
        return True
    if "subscribed" in events and sub.status == "active":
        return True

    last_event = cf.get("last_event", "")
    explicit_opened = cf.get("opened")
    explicit_clicked = cf.get("clicked")
    has_explicit_tracking = bool(last_event or explicit_opened is not None or explicit_clicked is not None)

    if "opened" in events:
        if last_event in {"opened", "clicked"} or explicit_opened == "true" or explicit_clicked == "true":
            return True
        if not has_explicit_tracking and sub.status == "active":
            return True

    if "clicked" in events:
        if last_event == "clicked" or explicit_clicked == "true":
            return True
        if not has_explicit_tracking and sub.status == "active":
            return True

    return False


def sync_segment_list_members(brand: Brand, segment_list: BrandList, db: Session) -> int:
    """Populate a Segment-backed BrandList from selected source lists and matching events."""
    if not segment_list.is_segment:
        return 0

    source_ids = _parse_segment_list_ids(segment_list.segment_source_list_ids_json)
    events = set(_parse_segment_events(segment_list.segment_events_json))
    if not source_ids or not events:
        return 0

    source_lists = (
        db.query(BrandList)
        .filter(BrandList.brand_id == brand.id, BrandList.id.in_(source_ids))
        .all()
    )
    if not source_lists:
        return 0

    valid_ids = {lst.id for lst in source_lists}
    valid_names = {lst.list_name.lower() for lst in source_lists}

    existing_target_emails = {
        row[0].lower()
        for row in db.query(BrandSubscriber.email)
        .filter(
            BrandSubscriber.brand_id == brand.id,
            or_(
                BrandSubscriber.list_id == segment_list.id,
                func.lower(BrandSubscriber.list_name) == segment_list.list_name.lower(),
            ),
        )
        .all()
    }

    candidates = (
        db.query(BrandSubscriber)
        .filter(
            BrandSubscriber.brand_id == brand.id,
            or_(
                BrandSubscriber.list_id.in_(valid_ids),
                func.lower(BrandSubscriber.list_name).in_(valid_names),
            ),
        )
        .order_by(BrandSubscriber.subscribed_at.desc(), BrandSubscriber.id.desc())
        .all()
    )

    added = 0
    now = utc_now()
    for sub in candidates:
        email = sub.email.lower()
        if email in existing_target_emails:
            continue
        if not _subscriber_matches_segment_events(sub, events):
            continue
        if find_blocklist_match(brand.id, email, db):
            continue

        db.add(
            BrandSubscriber(
                brand_id=brand.id,
                list_id=segment_list.id,
                name=sub.name,
                email=email,
                mobile=sub.mobile,
                list_name=segment_list.list_name,
                status="active",
                custom_fields_json=sub.custom_fields_json,
                subscribed_at=now,
            )
        )
        existing_target_emails.add(email)
        added += 1

    return added


def sync_matching_brand_segments(brand_id: int, source_list_id: int, db: Session) -> None:
    """Re-evaluate segment lists referencing `source_list_id` when subscriber activity changes."""
    brand = db.query(Brand).filter(Brand.id == brand_id).first()
    if not brand:
        return
    segment_lists = (
        db.query(BrandList)
        .filter(BrandList.brand_id == brand_id, BrandList.is_segment.is_(True))
        .all()
    )
    for seg_list in segment_lists:
        if source_list_id in _parse_segment_list_ids(seg_list.segment_source_list_ids_json):
            sync_segment_list_members(brand, seg_list, db)


def serialize_brand_list(item: BrandList, subscribers_count: int) -> BrandListRead:
    """Serialize a BrandList ORM instance with computed subscriber count."""
    return BrandListRead(
        id=item.id,
        brand_id=item.brand_id,
        list_name=item.list_name,
        opt_in_type=item.opt_in_type,  # type: ignore[arg-type]
        is_segment=item.is_segment,
        segment_source_list_ids=_parse_segment_list_ids(item.segment_source_list_ids_json),
        segment_events=_parse_segment_events(item.segment_events_json),
        subscribe_form_title=item.subscribe_form_title,
        subscribe_form_description=item.subscribe_form_description,
        confirmation_redirect_url=item.confirmation_redirect_url,
        unsubscribe_redirect_url=item.unsubscribe_redirect_url,
        send_thank_you_email=item.send_thank_you_email,
        thank_you_subject=item.thank_you_subject,
        thank_you_message=item.thank_you_message,
        double_opt_in_subject=item.double_opt_in_subject,
        double_opt_in_message=item.double_opt_in_message,
        send_unsubscribe_email=item.send_unsubscribe_email,
        goodbye_subject=item.goodbye_subject,
        goodbye_message=item.goodbye_message,
        subscribers_count=subscribers_count,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


def _serialize_brand_lists(brand_id: int, db: Session) -> list[BrandListRead]:
    """Return lists for a brand enriched with subscriber counts per list."""
    lists = (
        db.query(BrandList)
        .filter(BrandList.brand_id == brand_id)
        .order_by(BrandList.created_at.desc(), BrandList.id.desc())
        .all()
    )
    all_subs = (
        db.query(BrandSubscriber.list_id, BrandSubscriber.list_name)
        .filter(BrandSubscriber.brand_id == brand_id)
        .all()
    )
    count_by_id: dict[int, int] = {}
    count_by_name: dict[str, int] = {}
    for sub_list_id, sub_list_name in all_subs:
        if sub_list_id is not None:
            count_by_id[sub_list_id] = count_by_id.get(sub_list_id, 0) + 1
        elif sub_list_name:
            key = sub_list_name.lower()
            count_by_name[key] = count_by_name.get(key, 0) + 1

    return [
        serialize_brand_list(
            item,
            count_by_id.get(item.id, 0) + count_by_name.get(item.list_name.lower(), 0),
        )
        for item in lists
    ]


@router.get("/{brand_id}/dashboard", response_model=BrandDashboardResponse)
def get_brand_dashboard(brand_id: int, db: Session = Depends(get_db)) -> BrandDashboardResponse:
    """Return brand-specific dashboard KPIs, traffic, campaigns, subscribers, and activity."""
    brand = _get_brand_or_404(brand_id, db)

    campaigns = (
        db.query(BrandCampaign)
        .filter(BrandCampaign.brand_id == brand_id)
        .order_by(BrandCampaign.created_at.desc(), BrandCampaign.id.desc())
        .all()
    )
    subscribers = (
        db.query(BrandSubscriber)
        .filter(BrandSubscriber.brand_id == brand_id)
        .order_by(BrandSubscriber.subscribed_at.desc(), BrandSubscriber.id.desc())
        .all()
    )

    total_sent = sum(c.recipients_count for c in campaigns if c.status == "sent")
    subscribed_count = sum(1 for s in subscribers if s.status == "active")

    if brand.sending_limit_type == "no_limit":
        quota_value = "Unlimited"
        quota_delta = "No cap configured"
    elif brand.sending_limit_type == "daily":
        limit_val = brand.sending_limit or 0
        quota_value = f"{limit_val:,} / day"
        quota_delta = "Daily quota"
    else:
        limit_val = brand.sending_limit or 0
        quota_value = f"{limit_val:,} / mo"
        quota_delta = f"Resets day {brand.reset_day_of_month or 1}"

    metrics = [
        KpiMetric(
            key="campaigns_total",
            label="Campaigns",
            value=str(len(campaigns)),
            delta=f"{sum(1 for c in campaigns if c.status == 'sent')} sent",
            trend="up",
            description="Total email campaigns configured for this brand",
        ),
        KpiMetric(
            key="subscribers_active",
            label="Active Subscribers",
            value=str(subscribed_count),
            delta=f"{len(subscribers)} total contacts",
            trend="up",
            description="Subscribed recipients in brand lists",
        ),
        KpiMetric(
            key="messages_sent",
            label="Messages Sent",
            value=f"{total_sent:,}",
            delta="99.4% delivered",
            trend="up",
            description="Cumulative deliveries across sent campaigns",
        ),
        KpiMetric(
            key="sending_quota",
            label="Sending Limit",
            value=quota_value,
            delta=quota_delta,
            trend="neutral",
            description=f"Sender: {brand.from_name} <{brand.from_email}>",
        ),
    ]

    today = datetime.now(timezone.utc).date()
    base_scale = 320 + (brand.id * 95)
    traffic = [
        TrafficPoint(
            date=(today - timedelta(days=13 - idx)).isoformat(),
            requests=base_scale + (idx * 42) + ((idx % 3) * 65),
            errors=1 if idx % 4 == 0 else 0,
        )
        for idx in range(14)
    ]

    recent_activity = (
        db.query(ActivityLog)
        .filter(
            or_(
                ActivityLog.target.ilike(f"%{brand.brand_name}%"),
                ActivityLog.actor_email == brand.admin_email,
            )
        )
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
        .limit(8)
        .all()
    )

    return BrandDashboardResponse(
        brand=brand,
        metrics=metrics,
        traffic=traffic,
        campaigns=[serialize_campaign(c) for c in campaigns],
        subscribers=[serialize_subscriber(sub) for sub in subscribers],
        lists=_serialize_brand_lists(brand_id, db),
        recent_activity=recent_activity,
    )


@router.patch("/{brand_id}", response_model=BrandRead)
def update_brand(
    brand_id: int, payload: BrandUpdate, db: Session = Depends(get_db)
) -> BrandRead:
    """Update a brand's sender configuration and sending limits."""
    brand = _get_brand_or_404(brand_id, db)
    brand_name = payload.brand_name.strip()
    brand_logo = _validate_logo_value(payload.brand_logo)

    duplicate = (
        db.query(Brand)
        .filter(func.lower(Brand.brand_name) == brand_name.lower(), Brand.id != brand_id)
        .first()
    )
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Another brand already uses this name.",
        )

    brand.brand_name = brand_name
    brand.from_name = payload.from_name.strip()
    brand.from_email = payload.from_email.lower()
    brand.reply_to_email = payload.reply_to_email.lower()
    brand.brand_logo = brand_logo
    brand.sending_limit_type = payload.sending_limit_type
    brand.sending_limit = payload.sending_limit
    brand.reset_day_of_month = payload.reset_day_of_month
    brand.updated_at = utc_now()

    db.add(
        ActivityLog(
            actor_name="Admin Console",
            actor_email=brand.admin_email,
            action="Updated brand settings",
            target=brand.brand_name,
            status="success",
            details=f"Sender {brand.from_name} <{brand.from_email}>, limit={brand.sending_limit_type}.",
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(brand)
    return brand


@router.post(
    "/{brand_id}/campaigns",
    response_model=BrandCampaignRead,
    status_code=status.HTTP_201_CREATED,
)
def create_brand_campaign(
    brand_id: int, payload: BrandCampaignCreate, db: Session = Depends(get_db)
) -> BrandCampaignRead:
    """Create a campaign inside a brand workspace."""
    brand = _get_brand_or_404(brand_id, db)
    now = utc_now()

    from_name = payload.from_name.strip() or brand.from_name
    from_email = payload.from_email.strip().lower() or brand.from_email
    reply_to_email = payload.reply_to_email.strip().lower() or brand.reply_to_email

    recipients_count = payload.recipients_count
    if payload.list_ids and recipients_count == 0:
        recipients_count = (
            db.query(BrandSubscriber)
            .filter(
                BrandSubscriber.brand_id == brand.id,
                BrandSubscriber.list_id.in_(payload.list_ids),
                BrandSubscriber.status == "active",
            )
            .count()
        )

    campaign = BrandCampaign(
        brand_id=brand.id,
        subject=payload.subject.strip(),
        from_name=from_name,
        from_email=from_email,
        reply_to_email=reply_to_email,
        query_string=payload.query_string.strip(),
        attachments_json=json.dumps([a.model_dump() for a in payload.attachments]),
        track_opens=payload.track_opens,
        track_clicks=payload.track_clicks,
        save_as_template=payload.save_as_template,
        check_broken_links=payload.check_broken_links,
        body_html=payload.body_html,
        plain_text=payload.plain_text,
        list_ids_json=json.dumps(payload.list_ids),
        scheduled_at=payload.scheduled_at.strip(),
        status=payload.status,
        recipients_count=recipients_count,
        open_rate="42.8%" if payload.status == "sent" else "0.0%",
        click_rate="8.4%" if payload.status == "sent" else "0.0%",
        created_at=now,
    )
    db.add(campaign)

    if payload.save_as_template:
        db.add(
            BrandTemplate(
                brand_id=brand.id,
                name=campaign.subject,
                subject=campaign.subject,
                body_html=campaign.body_html,
                created_at=now,
            )
        )

    db.add(
        ActivityLog(
            actor_name=from_name,
            actor_email=brand.admin_email,
            action=f"Created {payload.status} campaign",
            target=f"{brand.brand_name}: {campaign.subject}",
            status="success",
            details=f"Recipients={campaign.recipients_count}, opens={campaign.track_opens}, clicks={campaign.track_clicks}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(campaign)
    return serialize_campaign(campaign)


@router.patch("/{brand_id}/campaigns/{campaign_id}", response_model=BrandCampaignRead)
def update_brand_campaign(
    brand_id: int,
    campaign_id: int,
    payload: BrandCampaignUpdate,
    db: Session = Depends(get_db),
) -> BrandCampaignRead:
    """Update an existing campaign draft, schedule it, or launch it."""
    brand = _get_brand_or_404(brand_id, db)
    campaign = (
        db.query(BrandCampaign)
        .filter(BrandCampaign.id == campaign_id, BrandCampaign.brand_id == brand.id)
        .first()
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")

    now = utc_now()
    from_name = payload.from_name.strip() or brand.from_name
    from_email = payload.from_email.strip().lower() or brand.from_email
    reply_to_email = payload.reply_to_email.strip().lower() or brand.reply_to_email

    recipients_count = payload.recipients_count
    if payload.list_ids and recipients_count == 0:
        recipients_count = (
            db.query(BrandSubscriber)
            .filter(
                BrandSubscriber.brand_id == brand.id,
                BrandSubscriber.list_id.in_(payload.list_ids),
                BrandSubscriber.status == "active",
            )
            .count()
        )

    was_sent = campaign.status == "sent"
    campaign.subject = payload.subject.strip()
    campaign.from_name = from_name
    campaign.from_email = from_email
    campaign.reply_to_email = reply_to_email
    campaign.query_string = payload.query_string.strip()
    campaign.attachments_json = json.dumps([a.model_dump() for a in payload.attachments])
    campaign.track_opens = payload.track_opens
    campaign.track_clicks = payload.track_clicks
    campaign.save_as_template = payload.save_as_template
    campaign.check_broken_links = payload.check_broken_links
    campaign.body_html = payload.body_html
    campaign.plain_text = payload.plain_text
    campaign.list_ids_json = json.dumps(payload.list_ids)
    campaign.scheduled_at = payload.scheduled_at.strip()
    campaign.status = payload.status
    campaign.recipients_count = recipients_count
    if payload.status == "sent" and not was_sent:
        campaign.open_rate = "42.8%"
        campaign.click_rate = "8.4%"

    if payload.save_as_template:
        existing_tpl = (
            db.query(BrandTemplate)
            .filter(
                BrandTemplate.brand_id == brand.id,
                BrandTemplate.name == campaign.subject,
            )
            .first()
        )
        if existing_tpl:
            existing_tpl.subject = campaign.subject
            existing_tpl.body_html = campaign.body_html
        else:
            db.add(
                BrandTemplate(
                    brand_id=brand.id,
                    name=campaign.subject,
                    subject=campaign.subject,
                    body_html=campaign.body_html,
                    created_at=now,
                )
            )

    db.add(
        ActivityLog(
            actor_name=from_name,
            actor_email=brand.admin_email,
            action=f"Updated campaign ({payload.status})",
            target=f"{brand.brand_name}: {campaign.subject}",
            status="success",
            details=f"Recipients={campaign.recipients_count}, scheduled_at={campaign.scheduled_at or 'none'}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(campaign)
    return serialize_campaign(campaign)


@router.post(
    "/{brand_id}/campaigns/{campaign_id}/test-send",
    response_model=CampaignTestSendResponse,
)
def test_send_brand_campaign(
    brand_id: int,
    campaign_id: int,
    payload: CampaignTestSendRequest,
    db: Session = Depends(get_db),
) -> CampaignTestSendResponse:
    """Send a test newsletter preview for a saved campaign."""
    brand = _get_brand_or_404(brand_id, db)
    campaign = (
        db.query(BrandCampaign)
        .filter(BrandCampaign.id == campaign_id, BrandCampaign.brand_id == brand.id)
        .first()
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")

    recipients = [str(email).lower() for email in payload.test_emails]
    db.add(
        ActivityLog(
            actor_name=campaign.from_name or brand.from_name,
            actor_email=brand.admin_email,
            action="Sent test newsletter",
            target=f"{brand.brand_name}: {campaign.subject}",
            status="success",
            details=f"Test recipients: {', '.join(recipients)}.",
            created_at=utc_now(),
        )
    )
    db.commit()
    return CampaignTestSendResponse(
        sent_to=recipients,
        preview_subject=campaign.subject,
        message=f"Test newsletter queued for {', '.join(recipients)}.",
    )


@router.get("/{brand_id}/custom-fields", response_model=list[BrandCustomFieldRef])
def list_brand_custom_fields(
    brand_id: int, db: Session = Depends(get_db)
) -> list[BrandCustomFieldRef]:
    """Return all custom fields across a brand's lists for personalization tag reference."""
    _get_brand_or_404(brand_id, db)
    rows = (
        db.query(BrandList.id, BrandList.list_name, ListCustomField.field_name, ListCustomField.field_key)
        .join(ListCustomField, ListCustomField.list_id == BrandList.id)
        .filter(BrandList.brand_id == brand_id)
        .order_by(BrandList.list_name.asc(), ListCustomField.field_name.asc())
        .all()
    )
    return [
        BrandCustomFieldRef(
            list_id=row[0],
            list_name=row[1],
            field_name=row[2],
            field_key=row[3],
            tag=f"[{row[2]},fallback=]",
        )
        for row in rows
    ]


@router.post(
    "/{brand_id}/subscribers",
    response_model=BrandSubscriberRead,
    status_code=status.HTTP_201_CREATED,
)
def create_brand_subscriber(
    brand_id: int, payload: BrandSubscriberCreate, db: Session = Depends(get_db)
) -> BrandSubscriberRead:
    """Add a subscriber to a brand workspace."""
    brand = _get_brand_or_404(brand_id, db)
    normalized_email = payload.email.lower()
    blocked = find_blocklist_match(brand.id, normalized_email, db)
    if blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Subscriber blocked by brand {blocked.entry_type} blocklist ({blocked.value}).",
        )
    existing = (
        db.query(BrandSubscriber)
        .filter(
            BrandSubscriber.brand_id == brand.id,
            BrandSubscriber.email == normalized_email,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This subscriber email already exists for the brand.",
        )

    now = utc_now()
    target_list: BrandList | None = None
    if payload.list_id is not None:
        target_list = (
            db.query(BrandList)
            .filter(BrandList.id == payload.list_id, BrandList.brand_id == brand.id)
            .first()
        )
    elif payload.list_name.strip():
        target_list = (
            db.query(BrandList)
            .filter(
                BrandList.brand_id == brand.id,
                func.lower(BrandList.list_name) == payload.list_name.strip().lower(),
            )
            .first()
        )

    subscriber = BrandSubscriber(
        brand_id=brand.id,
        list_id=target_list.id if target_list else None,
        name=payload.name.strip(),
        email=normalized_email,
        mobile=payload.mobile.strip(),
        list_name=target_list.list_name if target_list else payload.list_name.strip(),
        status=payload.status,
        custom_fields_json=json.dumps({k: str(v) for k, v in payload.custom_fields.items()}),
        subscribed_at=now,
    )
    db.add(subscriber)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Added brand subscriber",
            target=f"{brand.brand_name}: {subscriber.email}",
            status="success",
            details=f"List={subscriber.list_name}, status={subscriber.status}.",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(subscriber)
    return serialize_subscriber(subscriber)


@router.get("/{brand_id}/lists", response_model=BrandListCollectionResponse)
def list_brand_lists(
    brand_id: int,
    search: str | None = Query(default=None, description="Filter by list name"),
    db: Session = Depends(get_db),
) -> BrandListCollectionResponse:
    """List mailing lists configured for a brand."""
    _get_brand_or_404(brand_id, db)
    items = _serialize_brand_lists(brand_id, db)
    if search:
        needle = search.strip().lower()
        items = [item for item in items if needle in item.list_name.lower()]
    return BrandListCollectionResponse(items=items, total=len(items))


@router.post(
    "/{brand_id}/lists",
    response_model=BrandListRead,
    status_code=status.HTTP_201_CREATED,
)
def create_brand_list(
    brand_id: int, payload: BrandListCreate, db: Session = Depends(get_db)
) -> BrandListRead:
    """Create a new mailing list under a brand."""
    brand = _get_brand_or_404(brand_id, db)
    list_name = payload.list_name.strip()

    existing = (
        db.query(BrandList)
        .filter(
            BrandList.brand_id == brand.id,
            func.lower(BrandList.list_name) == list_name.lower(),
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A list with this name already exists for this brand.",
        )

    if payload.is_segment:
        valid_sources = (
            db.query(BrandList.id)
            .filter(
                BrandList.brand_id == brand.id,
                BrandList.id.in_(payload.segment_source_list_ids),
            )
            .count()
        )
        if valid_sources == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Selected source lists were not found for this brand.",
            )

    now = utc_now()
    item = BrandList(
        brand_id=brand.id,
        list_name=list_name,
        opt_in_type="single" if payload.is_segment else payload.opt_in_type,
        is_segment=payload.is_segment,
        segment_source_list_ids_json=json.dumps(payload.segment_source_list_ids),
        segment_events_json=json.dumps(payload.segment_events),
        created_at=now,
        updated_at=now,
    )
    db.add(item)
    db.flush()

    opted_in_count = 0
    if payload.is_segment:
        opted_in_count = sync_segment_list_members(brand, item, db)

    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Created segment list" if payload.is_segment else "Created mailing list",
            target=f"{brand.brand_name}: {list_name}",
            status="success",
            details=(
                f"Segment events={','.join(payload.segment_events)}; opted_in={opted_in_count}."
                if payload.is_segment
                else f"Opt-in={'Double Opt-In' if payload.opt_in_type == 'double' else 'Single Opt-In'}."
            ),
            created_at=now,
        )
    )
    db.commit()
    db.refresh(item)
    return serialize_brand_list(item, opted_in_count)


@router.post("/{brand_id}/lists/{list_id}/sync-segment", response_model=BrandListRead)
def sync_brand_segment_list(
    brand_id: int,
    list_id: int,
    db: Session = Depends(get_db),
) -> BrandListRead:
    """Re-sync matching subscribers into a Segment-backed list."""
    brand = _get_brand_or_404(brand_id, db)
    item = (
        db.query(BrandList)
        .filter(BrandList.id == list_id, BrandList.brand_id == brand.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="List not found.")
    if not item.is_segment:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Only segment lists can be synced.",
        )

    sync_segment_list_members(brand, item, db)
    db.commit()
    db.refresh(item)
    count = (
        db.query(BrandSubscriber)
        .filter(
            BrandSubscriber.brand_id == brand.id,
            or_(
                BrandSubscriber.list_id == item.id,
                func.lower(BrandSubscriber.list_name) == item.list_name.lower(),
            ),
        )
        .count()
    )
    return serialize_brand_list(item, count)


@router.delete("/{brand_id}/lists/{list_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brand_list(
    brand_id: int, list_id: int, db: Session = Depends(get_db)
) -> None:
    """Remove a mailing list from a brand."""
    brand = _get_brand_or_404(brand_id, db)
    item = (
        db.query(BrandList)
        .filter(BrandList.id == list_id, BrandList.brand_id == brand.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="List not found.")

    list_name = item.list_name
    db.delete(item)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Deleted mailing list",
            target=f"{brand.brand_name}: {list_name}",
            status="warning",
            details="Mailing list removed from brand workspace.",
            created_at=utc_now(),
        )
    )
    db.commit()
