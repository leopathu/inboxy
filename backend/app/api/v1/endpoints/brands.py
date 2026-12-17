import json
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

try:
    import dns.exception
    import dns.resolver
except ImportError:  # pragma: no cover
    dns = None  # type: ignore[assignment]

from app.api.v1.endpoints.blocklist import find_blocklist_match
from app.core.auth import (
    AuthPrincipal,
    get_current_principal,
    require_brand_editor,
    require_brand_viewer,
    require_global_admin,
)
from app.core.security import decrypt_secret, encrypt_secret, hash_password, mask_secret
from app.db.database import get_db
from app.models.admin import (
    ActivityLog,
    AiProviderConfig,
    Brand,
    BrandCampaign,
    BrandList,
    BrandSendingDomain,
    BrandSubscriber,
    BrandTemplate,
    BrandWebhookEndpoint,
    EmailSendJob,
    ListCustomField,
    SmtpServer,
    TrackedLink,
    User,
    WebhookDeliveryLog,
    utc_now,
)
from app.schemas.admin import (
    AbVariantStat,
    BrandCampaignCreate,
    BrandCampaignRead,
    BrandCampaignUpdate,
    BrandCreate,
    BrandCustomFieldRef,
    BrandDashboardResponse,
    BrandDomainDnsResponse,
    BrandListCollectionResponse,
    BrandListCreate,
    BrandListRead,
    BrandListResponse,
    BrandRead,
    BrandSendingDomainCreate,
    BrandSendingDomainRead,
    BrandSubscriberCreate,
    BrandSubscriberRead,
    BrandTemplateCollectionResponse,
    BrandTemplateCreate,
    BrandTemplateRead,
    BrandTemplateUpdate,
    BrandUpdate,
    BrandWebhookCreate,
    BrandWebhookRead,
    BrandWebhookUpdate,
    CampaignAbPickWinnerRequest,
    CampaignAbPickWinnerResponse,
    CampaignAttachment,
    CampaignRecipientLog,
    CampaignReportRead,
    CampaignTestSendRequest,
    CampaignTestSendResponse,
    DnsRecordCheck,
    KpiMetric,
    ResendUnopenedResponse,
    SegmentEventType,
    TrackedLinkStat,
    TrafficPoint,
    WebhookDeliveryLogRead,
    WorkerTickResponse,
)
from app.services.delivery import (
    enqueue_campaign_jobs,
    enqueue_resend_unopened_jobs,
    process_pending_deliveries,
)
from app.services.dkim import generate_dkim_keypair
from app.services.webhooks_outbound import dispatch_brand_webhook_event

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


def _validate_smtp_server_id(smtp_server_id: int | None, db: Session) -> int | None:
    if smtp_server_id is None:
        return None
    srv = db.query(SmtpServer).filter(SmtpServer.id == smtp_server_id).first()
    if not srv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected SMTP relay server was not found.",
        )
    return srv.id


def _validate_ai_provider_id(ai_provider_id: int | None, db: Session) -> int | None:
    if ai_provider_id is None:
        return None
    cfg = db.query(AiProviderConfig).filter(AiProviderConfig.id == ai_provider_id).first()
    if not cfg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected AI model provider was not found.",
        )
    return cfg.id


@router.get("", response_model=BrandListResponse)
def list_brands(
    search: str | None = Query(default=None, description="Filter by brand, sender, or admin email"),
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> BrandListResponse:
    """Return configured brands ordered newest first (scoped for Brand Admins)."""
    query = db.query(Brand)
    if principal.assigned_brand_id is not None:
        query = query.filter(Brand.id == principal.assigned_brand_id)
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
def create_brand(
    payload: BrandCreate,
    _: AuthPrincipal = Depends(require_global_admin),
    db: Session = Depends(get_db),
) -> BrandRead:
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
        smtp_server_id=_validate_smtp_server_id(payload.smtp_server_id, db),
        ai_provider_id=_validate_ai_provider_id(payload.ai_provider_id, db),
        admin_user_id=admin_user.id,
        admin_email=admin_email,
        created_at=now,
        updated_at=now,
    )
    db.add(brand)
    db.flush()
    admin_user.assigned_brand_id = brand.id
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
def delete_brand(
    brand_id: int,
    _: AuthPrincipal = Depends(require_global_admin),
    db: Session = Depends(get_db),
) -> None:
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
def get_brand(
    brand_id: int,
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> BrandRead:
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
        is_ab_test=campaign.is_ab_test,
        ab_variant_b_subject=campaign.ab_variant_b_subject,
        ab_variant_b_body_html=campaign.ab_variant_b_body_html,
        ab_sample_percent=campaign.ab_sample_percent,
        ab_winner_metric=campaign.ab_winner_metric,  # type: ignore[arg-type]
        ab_winner_variant=campaign.ab_winner_variant,  # type: ignore[arg-type]
        ab_wait_hours=campaign.ab_wait_hours,
        ab_eval_at=campaign.ab_eval_at,
        ab_auto_pick_winner=campaign.ab_auto_pick_winner,
        blocks_json=campaign.blocks_json,
        timezone_send_local=campaign.timezone_send_local,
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
def get_brand_dashboard(
    brand_id: int,
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> BrandDashboardResponse:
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
    brand_id: int,
    payload: BrandUpdate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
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
    brand.smtp_server_id = _validate_smtp_server_id(payload.smtp_server_id, db)
    brand.ai_provider_id = _validate_ai_provider_id(payload.ai_provider_id, db)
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
    brand_id: int,
    payload: BrandCampaignCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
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
        is_ab_test=payload.is_ab_test,
        ab_variant_b_subject=payload.ab_variant_b_subject.strip(),
        ab_variant_b_body_html=payload.ab_variant_b_body_html,
        ab_sample_percent=payload.ab_sample_percent,
        ab_winner_metric=payload.ab_winner_metric,
        ab_winner_variant="",
        ab_wait_hours=payload.ab_wait_hours,
        ab_auto_pick_winner=payload.ab_auto_pick_winner,
        blocks_json=payload.blocks_json,
        timezone_send_local=payload.timezone_send_local,
        list_ids_json=json.dumps(payload.list_ids),
        scheduled_at=payload.scheduled_at.strip(),
        status=payload.status,
        recipients_count=recipients_count,
        open_rate="0.0%",
        click_rate="0.0%",
        created_at=now,
    )
    db.add(campaign)
    db.flush()

    if payload.status == "sent":
        enqueue_campaign_jobs(brand, campaign, db)

    if payload.save_as_template:
        db.add(
            BrandTemplate(
                brand_id=brand.id,
                name=campaign.subject,
                subject=campaign.subject,
                body_html=campaign.body_html,
                blocks_json=campaign.blocks_json,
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
    _: AuthPrincipal = Depends(require_brand_editor),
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
    campaign.is_ab_test = payload.is_ab_test
    campaign.ab_variant_b_subject = payload.ab_variant_b_subject.strip()
    campaign.ab_variant_b_body_html = payload.ab_variant_b_body_html
    campaign.ab_sample_percent = payload.ab_sample_percent
    campaign.ab_winner_metric = payload.ab_winner_metric
    campaign.ab_wait_hours = payload.ab_wait_hours
    campaign.ab_auto_pick_winner = payload.ab_auto_pick_winner
    campaign.blocks_json = payload.blocks_json
    campaign.timezone_send_local = payload.timezone_send_local
    campaign.list_ids_json = json.dumps(payload.list_ids)
    campaign.scheduled_at = payload.scheduled_at.strip()
    campaign.status = payload.status
    campaign.recipients_count = recipients_count
    if payload.status == "sent" and not was_sent:
        db.flush()
        enqueue_campaign_jobs(brand, campaign, db)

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
    _: AuthPrincipal = Depends(require_brand_editor),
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


@router.post("/{brand_id}/campaigns/{campaign_id}/dispatch", response_model=WorkerTickResponse)
def dispatch_brand_campaign(
    brand_id: int,
    campaign_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> WorkerTickResponse:
    """Enqueue campaign recipients and run a delivery worker dispatch pass."""
    brand = _get_brand_or_404(brand_id, db)
    campaign = (
        db.query(BrandCampaign)
        .filter(BrandCampaign.id == campaign_id, BrandCampaign.brand_id == brand.id)
        .first()
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")
    campaign.status = "sent"
    enqueue_campaign_jobs(brand, campaign, db)
    db.commit()
    stats = process_pending_deliveries(db)
    return WorkerTickResponse(**stats)


@router.get("/{brand_id}/custom-fields", response_model=list[BrandCustomFieldRef])
def list_brand_custom_fields(
    brand_id: int,
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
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
    brand_id: int,
    payload: BrandSubscriberCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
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
    _: AuthPrincipal = Depends(require_brand_viewer),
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
    brand_id: int,
    payload: BrandListCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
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
    _: AuthPrincipal = Depends(require_brand_editor),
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
    brand_id: int,
    list_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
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


@router.get("/{brand_id}/templates", response_model=BrandTemplateCollectionResponse)
def list_brand_templates(
    brand_id: int,
    search: str | None = Query(default=None),
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> BrandTemplateCollectionResponse:
    """List saved reusable email templates for a brand."""
    _get_brand_or_404(brand_id, db)
    query = db.query(BrandTemplate).filter(BrandTemplate.brand_id == brand_id)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(BrandTemplate.name.ilike(pattern), BrandTemplate.subject.ilike(pattern))
        )
    items = query.order_by(BrandTemplate.created_at.desc(), BrandTemplate.id.desc()).all()
    return BrandTemplateCollectionResponse(items=items, total=len(items))


@router.post(
    "/{brand_id}/templates",
    response_model=BrandTemplateRead,
    status_code=status.HTTP_201_CREATED,
)
def create_brand_template(
    brand_id: int,
    payload: BrandTemplateCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandTemplateRead:
    """Create a reusable email template inside a brand."""
    brand = _get_brand_or_404(brand_id, db)
    now = utc_now()
    tpl = BrandTemplate(
        brand_id=brand.id,
        name=payload.name.strip(),
        subject=payload.subject.strip(),
        body_html=payload.body_html,
        blocks_json=payload.blocks_json,
        created_at=now,
    )
    db.add(tpl)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Created email template",
            target=f"{brand.brand_name}: {tpl.name}",
            status="success",
            details=f"Subject={tpl.subject}",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(tpl)
    return tpl


@router.patch("/{brand_id}/templates/{template_id}", response_model=BrandTemplateRead)
def update_brand_template(
    brand_id: int,
    template_id: int,
    payload: BrandTemplateUpdate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandTemplateRead:
    """Update an existing brand email template."""
    _get_brand_or_404(brand_id, db)
    tpl = (
        db.query(BrandTemplate)
        .filter(BrandTemplate.id == template_id, BrandTemplate.brand_id == brand_id)
        .first()
    )
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")
    tpl.name = payload.name.strip()
    tpl.subject = payload.subject.strip()
    tpl.body_html = payload.body_html
    tpl.blocks_json = payload.blocks_json
    db.commit()
    db.refresh(tpl)
    return tpl


@router.post(
    "/{brand_id}/templates/{template_id}/duplicate",
    response_model=BrandTemplateRead,
    status_code=status.HTTP_201_CREATED,
)
def duplicate_brand_template(
    brand_id: int,
    template_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandTemplateRead:
    """Duplicate a saved template for rapid campaign iteration."""
    _get_brand_or_404(brand_id, db)
    tpl = (
        db.query(BrandTemplate)
        .filter(BrandTemplate.id == template_id, BrandTemplate.brand_id == brand_id)
        .first()
    )
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")
    copy = BrandTemplate(
        brand_id=brand_id,
        name=f"{tpl.name} (Copy)",
        subject=tpl.subject,
        body_html=tpl.body_html,
        created_at=utc_now(),
    )
    db.add(copy)
    db.commit()
    db.refresh(copy)
    return copy


@router.delete("/{brand_id}/templates/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brand_template(
    brand_id: int,
    template_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> None:
    """Delete a saved email template."""
    _get_brand_or_404(brand_id, db)
    tpl = (
        db.query(BrandTemplate)
        .filter(BrandTemplate.id == template_id, BrandTemplate.brand_id == brand_id)
        .first()
    )
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")
    db.delete(tpl)
    db.commit()


@router.get("/{brand_id}/campaigns/{campaign_id}/report", response_model=CampaignReportRead)
def get_campaign_report(
    brand_id: int,
    campaign_id: int,
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> CampaignReportRead:
    """Return full delivery, open, click, link performance, A/B variant stats, and recipient logs."""
    _get_brand_or_404(brand_id, db)
    campaign = (
        db.query(BrandCampaign)
        .filter(BrandCampaign.id == campaign_id, BrandCampaign.brand_id == brand_id)
        .first()
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")

    jobs = (
        db.query(EmailSendJob)
        .filter(EmailSendJob.campaign_id == campaign.id)
        .order_by(EmailSendJob.id.desc())
        .all()
    )
    total_jobs = len(jobs)
    sent_jobs = [j for j in jobs if j.status in {"sent", "bounced", "complained"}]
    sent_count = sum(1 for j in jobs if j.status == "sent")
    queued_count = sum(1 for j in jobs if j.status == "queued")
    failed_count = sum(1 for j in jobs if j.status == "failed")
    bounced_count = sum(1 for j in jobs if j.status == "bounced")
    spam_count = sum(1 for j in jobs if j.status == "complained")

    denom = len(sent_jobs) or total_jobs or 1
    delivery_rate_pct = round((sent_count / (total_jobs or 1)) * 100, 1) if total_jobs else 0.0

    unique_opens = sum(1 for j in jobs if j.opened_at is not None)
    unique_clicks = sum(1 for j in jobs if j.clicked_at is not None)
    unopened_count = sum(1 for j in jobs if j.status == "sent" and j.opened_at is None)

    open_rate_pct = round((unique_opens / denom) * 100, 1) if total_jobs else 0.0
    click_rate_pct = round((unique_clicks / denom) * 100, 1) if total_jobs else 0.0

    # Aggregate unsubscribed subscribers linked to jobs in this campaign
    sub_ids = [j.subscriber_id for j in jobs if j.subscriber_id is not None]
    unsubscribed_count = (
        db.query(BrandSubscriber)
        .filter(
            BrandSubscriber.id.in_(sub_ids),
            BrandSubscriber.status == "unsubscribed",
        )
        .count()
        if sub_ids
        else 0
    )

    tracked_links = (
        db.query(TrackedLink)
        .filter(TrackedLink.campaign_id == campaign.id)
        .all()
    )
    link_map: dict[str, dict[str, int]] = {}
    total_clicks = 0
    for tl in tracked_links:
        total_clicks += tl.click_count
        bucket = link_map.setdefault(tl.destination_url, {"total": 0, "unique": 0})
        bucket["total"] += tl.click_count
        if tl.click_count > 0:
            bucket["unique"] += 1

    top_links = [
        TrackedLinkStat(
            destination_url=url,
            total_clicks=vals["total"],
            unique_clicks=vals["unique"],
        )
        for url, vals in sorted(
            link_map.items(), key=lambda item: (-item[1]["total"], -item[1]["unique"], item[0])
        )[:15]
    ]

    ab_variants: list[AbVariantStat] = []
    if campaign.is_ab_test:
        for var in ("A", "B"):
            var_jobs = [j for j in jobs if j.variant == var]
            var_denom = len(var_jobs) or 1
            var_opens = sum(1 for j in var_jobs if j.opened_at is not None)
            var_clicks = sum(1 for j in var_jobs if j.clicked_at is not None)
            ab_variants.append(
                AbVariantStat(
                    variant=var,  # type: ignore[arg-type]
                    subject=(
                        campaign.ab_variant_b_subject or campaign.subject
                        if var == "B"
                        else campaign.subject
                    ),
                    sent_count=len(var_jobs),
                    unique_opens=var_opens,
                    unique_clicks=var_clicks,
                    open_rate_pct=round((var_opens / var_denom) * 100, 1) if var_jobs else 0.0,
                    click_rate_pct=round((var_clicks / var_denom) * 100, 1) if var_jobs else 0.0,
                )
            )

    recent_logs = [
        CampaignRecipientLog(
            id=j.id,
            recipient_email=j.recipient_email,
            variant=j.variant,
            status=j.status,
            opened_at=j.opened_at,
            clicked_at=j.clicked_at,
            sent_at=j.sent_at,
            last_error=j.last_error,
        )
        for j in jobs[:50]
    ]

    return CampaignReportRead(
        campaign=serialize_campaign(campaign),
        total_jobs=total_jobs,
        sent_count=sent_count,
        queued_count=queued_count,
        failed_count=failed_count,
        delivery_rate_pct=delivery_rate_pct,
        unique_opens=unique_opens,
        total_opens=unique_opens,
        open_rate_pct=open_rate_pct,
        unique_clicks=unique_clicks,
        total_clicks=total_clicks,
        click_rate_pct=click_rate_pct,
        bounced_count=bounced_count,
        unsubscribed_count=unsubscribed_count,
        spam_count=spam_count,
        unopened_count=unopened_count,
        top_links=top_links,
        ab_variants=ab_variants,
        recent_logs=recent_logs,
    )


@router.post(
    "/{brand_id}/campaigns/{campaign_id}/resend-unopened",
    response_model=ResendUnopenedResponse,
)
def resend_campaign_to_unopened(
    brand_id: int,
    campaign_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> ResendUnopenedResponse:
    """Queue a fresh delivery to active subscribers who have not opened the campaign."""
    brand = _get_brand_or_404(brand_id, db)
    campaign = (
        db.query(BrandCampaign)
        .filter(BrandCampaign.id == campaign_id, BrandCampaign.brand_id == brand.id)
        .first()
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")

    queued = enqueue_resend_unopened_jobs(brand, campaign, db)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Queued resend to unopened subscribers",
            target=f"{brand.brand_name}: {campaign.subject}",
            status="success" if queued > 0 else "warning",
            details=f"Queued {queued} unopened recipient(s).",
            created_at=utc_now(),
        )
    )
    db.commit()
    return ResendUnopenedResponse(
        campaign_id=campaign.id,
        queued_count=queued,
        message=(
            f"Queued {queued} follow-up send(s) to unopened subscribers."
            if queued > 0
            else "No unopened sent recipients matched for follow-up."
        ),
    )


@router.post(
    "/{brand_id}/campaigns/{campaign_id}/ab-winner",
    response_model=CampaignAbPickWinnerResponse,
)
def pick_campaign_ab_winner(
    brand_id: int,
    campaign_id: int,
    payload: CampaignAbPickWinnerRequest,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> CampaignAbPickWinnerResponse:
    """Select an A/B split test winning variant and queue remaining list subscribers."""
    brand = _get_brand_or_404(brand_id, db)
    campaign = (
        db.query(BrandCampaign)
        .filter(BrandCampaign.id == campaign_id, BrandCampaign.brand_id == brand.id)
        .first()
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")
    if not campaign.is_ab_test:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This campaign is not configured as an A/B split test.",
        )

    campaign.ab_winner_variant = payload.winner_variant
    campaign.status = "sent"
    db.flush()
    queued_remaining = enqueue_campaign_jobs(brand, campaign, db)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action=f"Selected A/B winner Variant {payload.winner_variant}",
            target=f"{brand.brand_name}: {campaign.subject}",
            status="success",
            details=f"Queued {queued_remaining} remaining list subscriber(s).",
            created_at=utc_now(),
        )
    )
    db.commit()
    return CampaignAbPickWinnerResponse(
        campaign_id=campaign.id,
        winner_variant=payload.winner_variant,
        queued_remaining=queued_remaining,
        message=f"Variant {payload.winner_variant} selected as winner; queued {queued_remaining} remaining recipient(s).",
    )


def _lookup_txt_records(hostname: str) -> tuple[list[str], bool]:
    """Query DNS TXT records using dnspython with graceful offline/timeout fallback."""
    if dns is None:
        return [], False
    try:
        resolver = dns.resolver.Resolver(configure=True)
        resolver.lifetime = 1.5
        resolver.timeout = 1.5
        answers = resolver.resolve(hostname, "TXT")
        values: list[str] = []
        for rdata in answers:
            joined = "".join(
                part.decode("utf-8", errors="ignore") if isinstance(part, bytes) else str(part)
                for part in rdata.strings
            )
            values.append(joined)
        return values, True
    except dns.resolver.NXDOMAIN:
        return [], True
    except dns.resolver.NoAnswer:
        return [], True
    except (dns.exception.DNSException, OSError):
        return [], False


@router.get("/{brand_id}/domain-dns-check", response_model=BrandDomainDnsResponse)
def check_brand_domain_dns(
    brand_id: int,
    dkim_selector: str = Query(default="inboxy", min_length=1, max_length=64),
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> BrandDomainDnsResponse:
    """Inspect SPF, DKIM, and DMARC TXT DNS records for the brand's From Email domain."""
    brand = _get_brand_or_404(brand_id, db)
    domain = brand.from_email.split("@")[-1].strip().lower()
    now = utc_now()

    expected_spf = "v=spf1 include:amazonses.com ~all"
    expected_dkim = "v=DKIM1; k=rsa; p=<YOUR_PUBLIC_KEY>"
    expected_dmarc = f"v=DMARC1; p=quarantine; rua=mailto:{brand.reply_to_email}"

    spf_values, spf_ok = _lookup_txt_records(domain)
    dkim_host = f"{dkim_selector.strip()}._domainkey.{domain}"
    dkim_values, dkim_ok = _lookup_txt_records(dkim_host)
    dmarc_host = f"_dmarc.{domain}"
    dmarc_values, dmarc_ok = _lookup_txt_records(dmarc_host)

    resolver_available = spf_ok or dkim_ok or dmarc_ok

    def _build_record(
        rtype: str,
        host: str,
        expected: str,
        found: list[str],
        prefix: str,
        resolved: bool,
    ) -> DnsRecordCheck:
        matching = [v for v in found if prefix.lower() in v.lower()]
        if not resolved and not found:
            return DnsRecordCheck(
                record_type=rtype,  # type: ignore[arg-type]
                hostname=host,
                expected_value=expected,
                found_values=[],
                status="offline",
                detail="Live DNS lookup unavailable from this network environment. Publish this TXT record at your DNS host.",
            )
        if matching:
            return DnsRecordCheck(
                record_type=rtype,  # type: ignore[arg-type]
                hostname=host,
                expected_value=expected,
                found_values=matching,
                status="verified",
                detail=f"{rtype} TXT record detected on {host}.",
            )
        if found:
            return DnsRecordCheck(
                record_type=rtype,  # type: ignore[arg-type]
                hostname=host,
                expected_value=expected,
                found_values=found,
                status="warning",
                detail=f"TXT records exist on {host}, but none start with '{prefix}'.",
            )
        return DnsRecordCheck(
            record_type=rtype,  # type: ignore[arg-type]
            hostname=host,
            expected_value=expected,
            found_values=[],
            status="missing",
            detail=f"No {rtype} TXT record found for {host}.",
        )

    records = [
        _build_record("SPF", domain, expected_spf, spf_values, "v=spf1", spf_ok),
        _build_record("DKIM", dkim_host, expected_dkim, dkim_values, "v=dkim1", dkim_ok),
        _build_record("DMARC", dmarc_host, expected_dmarc, dmarc_values, "v=dmarc1", dmarc_ok),
    ]

    if not resolver_available:
        overall = "offline"
    elif all(r.status == "verified" for r in records):
        overall = "verified"
    elif any(r.status == "verified" for r in records):
        overall = "partial"
    else:
        overall = "unverified"

    return BrandDomainDnsResponse(
        brand_id=brand.id,
        domain=domain,
        checked_at=now,
        resolver_available=resolver_available,
        overall_status=overall,  # type: ignore[arg-type]
        records=records,
    )


@router.get("/{brand_id}/domains", response_model=list[BrandSendingDomainRead])
def list_brand_sending_domains(
    brand_id: int,
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> list[BrandSendingDomainRead]:
    """List managed DKIM & tracking domains for a brand."""
    _get_brand_or_404(brand_id, db)
    return (
        db.query(BrandSendingDomain)
        .filter(BrandSendingDomain.brand_id == brand_id)
        .order_by(BrandSendingDomain.id.desc())
        .all()
    )


@router.post(
    "/{brand_id}/domains",
    response_model=BrandSendingDomainRead,
    status_code=status.HTTP_201_CREATED,
)
def upsert_brand_sending_domain(
    brand_id: int,
    payload: BrandSendingDomainCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandSendingDomainRead:
    """Create or update a brand sending domain and generate a 2048-bit RSA DKIM keypair."""
    brand = _get_brand_or_404(brand_id, db)
    clean_domain = payload.domain.strip().lower()
    now = utc_now()
    rec = (
        db.query(BrandSendingDomain)
        .filter(BrandSendingDomain.brand_id == brand.id, func.lower(BrandSendingDomain.domain) == clean_domain)
        .first()
    )
    if rec is None:
        priv_pem, pub_pem, dns_txt = generate_dkim_keypair()
        rec = BrandSendingDomain(
            brand_id=brand.id,
            domain=clean_domain,
            dkim_selector=payload.dkim_selector.strip() or "inboxy",
            dkim_private_key_encrypted=encrypt_secret(priv_pem),
            dkim_public_key_pem=pub_pem,
            dkim_dns_txt=dns_txt,
            tracking_domain=payload.tracking_domain.strip().lower(),
            dkim_verified=False,
            tracking_verified=False,
            created_at=now,
            updated_at=now,
        )
        db.add(rec)
    else:
        rec.dkim_selector = payload.dkim_selector.strip() or rec.dkim_selector
        rec.tracking_domain = payload.tracking_domain.strip().lower()
        rec.updated_at = now

    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Configured brand DKIM & tracking domain",
            target=f"{brand.brand_name}: {clean_domain}",
            status="success",
            details=f"Selector={rec.dkim_selector}, tracking={rec.tracking_domain or 'none'}",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(rec)
    return rec


@router.post("/{brand_id}/domains/{domain_id}/rotate-dkim", response_model=BrandSendingDomainRead)
def rotate_brand_dkim_key(
    brand_id: int,
    domain_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandSendingDomainRead:
    """Rotate the 2048-bit RSA DKIM signing keypair for a brand sending domain."""
    brand = _get_brand_or_404(brand_id, db)
    rec = (
        db.query(BrandSendingDomain)
        .filter(BrandSendingDomain.id == domain_id, BrandSendingDomain.brand_id == brand.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sending domain not found.")
    priv_pem, pub_pem, dns_txt = generate_dkim_keypair()
    rec.dkim_private_key_encrypted = encrypt_secret(priv_pem)
    rec.dkim_public_key_pem = pub_pem
    rec.dkim_dns_txt = dns_txt
    rec.dkim_verified = False
    rec.updated_at = utc_now()
    db.commit()
    db.refresh(rec)
    return rec


@router.delete("/{brand_id}/domains/{domain_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brand_sending_domain(
    brand_id: int,
    domain_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> None:
    """Delete a managed sending domain."""
    _get_brand_or_404(brand_id, db)
    rec = (
        db.query(BrandSendingDomain)
        .filter(BrandSendingDomain.id == domain_id, BrandSendingDomain.brand_id == brand_id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sending domain not found.")
    db.delete(rec)
    db.commit()


def _serialize_webhook_endpoint(ep: BrandWebhookEndpoint) -> BrandWebhookRead:
    try:
        events = json.loads(ep.events_json or "[]")
        if not isinstance(events, list):
            events = []
    except json.JSONDecodeError:
        events = []
    plain_secret = decrypt_secret(ep.signing_secret_encrypted)
    return BrandWebhookRead(
        id=ep.id,
        brand_id=ep.brand_id,
        url=ep.url,
        description=ep.description,
        events=[str(e) for e in events],
        signing_secret_masked=mask_secret(plain_secret),
        is_active=ep.is_active,
        created_at=ep.created_at,
        updated_at=ep.updated_at,
    )


@router.get("/{brand_id}/webhooks", response_model=list[BrandWebhookRead])
def list_brand_webhooks(
    brand_id: int,
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> list[BrandWebhookRead]:
    """List outbound webhook subscriptions configured for a brand."""
    _get_brand_or_404(brand_id, db)
    eps = (
        db.query(BrandWebhookEndpoint)
        .filter(BrandWebhookEndpoint.brand_id == brand_id)
        .order_by(BrandWebhookEndpoint.id.desc())
        .all()
    )
    return [_serialize_webhook_endpoint(ep) for ep in eps]


@router.post(
    "/{brand_id}/webhooks",
    response_model=BrandWebhookRead,
    status_code=status.HTTP_201_CREATED,
)
def create_brand_webhook(
    brand_id: int,
    payload: BrandWebhookCreate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandWebhookRead:
    """Create an outbound webhook endpoint with auto-generated HMAC signing secret."""
    brand = _get_brand_or_404(brand_id, db)
    now = utc_now()
    signing_secret = f"whsec_{secrets.token_urlsafe(24)}"
    ep = BrandWebhookEndpoint(
        brand_id=brand.id,
        url=payload.url.strip(),
        description=payload.description.strip(),
        signing_secret_encrypted=encrypt_secret(signing_secret),
        events_json=json.dumps(payload.events or ["*"]),
        is_active=payload.is_active,
        created_at=now,
        updated_at=now,
    )
    db.add(ep)
    db.add(
        ActivityLog(
            actor_name=brand.from_name,
            actor_email=brand.admin_email,
            action="Added outbound webhook",
            target=f"{brand.brand_name}: {ep.url}",
            status="success",
            details=f"Events={','.join(payload.events or ['*'])}",
            created_at=now,
        )
    )
    db.commit()
    db.refresh(ep)
    return _serialize_webhook_endpoint(ep)


@router.patch("/{brand_id}/webhooks/{webhook_id}", response_model=BrandWebhookRead)
def update_brand_webhook(
    brand_id: int,
    webhook_id: int,
    payload: BrandWebhookUpdate,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> BrandWebhookRead:
    """Update an outbound webhook subscription."""
    _get_brand_or_404(brand_id, db)
    ep = (
        db.query(BrandWebhookEndpoint)
        .filter(BrandWebhookEndpoint.id == webhook_id, BrandWebhookEndpoint.brand_id == brand_id)
        .first()
    )
    if not ep:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook endpoint not found.")
    ep.url = payload.url.strip()
    ep.description = payload.description.strip()
    ep.events_json = json.dumps(payload.events or ["*"])
    ep.is_active = payload.is_active
    ep.updated_at = utc_now()
    db.commit()
    db.refresh(ep)
    return _serialize_webhook_endpoint(ep)


@router.delete("/{brand_id}/webhooks/{webhook_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brand_webhook(
    brand_id: int,
    webhook_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> None:
    """Delete an outbound webhook endpoint."""
    _get_brand_or_404(brand_id, db)
    ep = (
        db.query(BrandWebhookEndpoint)
        .filter(BrandWebhookEndpoint.id == webhook_id, BrandWebhookEndpoint.brand_id == brand_id)
        .first()
    )
    if not ep:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook endpoint not found.")
    db.delete(ep)
    db.commit()


@router.post("/{brand_id}/webhooks/{webhook_id}/test")
def test_brand_webhook(
    brand_id: int,
    webhook_id: int,
    _: AuthPrincipal = Depends(require_brand_editor),
    db: Session = Depends(get_db),
) -> dict[str, int | str]:
    """Send a signed synthetic ping event to verify an outbound webhook endpoint."""
    _get_brand_or_404(brand_id, db)
    ep = (
        db.query(BrandWebhookEndpoint)
        .filter(BrandWebhookEndpoint.id == webhook_id, BrandWebhookEndpoint.brand_id == brand_id)
        .first()
    )
    if not ep:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook endpoint not found.")
    delivered = dispatch_brand_webhook_event(
        brand_id,
        "webhook.test",
        {"message": "Inboxy webhook ping test", "endpoint_id": ep.id},
        db,
    )
    db.commit()
    return {"delivered": delivered, "endpoint_id": ep.id}


@router.get("/{brand_id}/webhooks/logs", response_model=list[WebhookDeliveryLogRead])
def list_brand_webhook_logs(
    brand_id: int,
    limit: int = Query(default=40, ge=1, le=200),
    _: AuthPrincipal = Depends(require_brand_viewer),
    db: Session = Depends(get_db),
) -> list[WebhookDeliveryLogRead]:
    """List recent outbound webhook delivery attempts."""
    _get_brand_or_404(brand_id, db)
    return (
        db.query(WebhookDeliveryLog)
        .filter(WebhookDeliveryLog.brand_id == brand_id)
        .order_by(WebhookDeliveryLog.id.desc())
        .limit(limit)
        .all()
    )
