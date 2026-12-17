from email.message import EmailMessage
import json
import re
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from typing import Callable

from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session

from app.api.v1.endpoints.blocklist import find_blocklist_match
from app.core.security import decrypt_secret
from app.models.admin import (
    ActivityLog,
    AutomationEnrollment,
    Brand,
    BrandAutomation,
    BrandCampaign,
    BrandList,
    BrandSendingDomain,
    BrandSubscriber,
    EmailSendJob,
    SmtpServer,
    SubscriberToken,
    TrackedLink,
    utc_now,
)
from app.services.dkim import build_dkim_signature_header
from app.services.webhooks_outbound import dispatch_brand_webhook_event

SmtpTransportFn = Callable[[SmtpServer, EmailSendJob], None]

_HREF_PATTERN = re.compile(r'href=(["\'])(https?://[^"\']+)\1', re.IGNORECASE)


def ensure_subscriber_token(
    brand_id: int,
    list_id: int | None,
    subscriber_id: int,
    token_type: str,
    db: Session,
) -> str:
    """Return an active confirmation or unsubscribe token for a subscriber."""
    existing = (
        db.query(SubscriberToken)
        .filter(
            SubscriberToken.subscriber_id == subscriber_id,
            SubscriberToken.token_type == token_type,
            SubscriberToken.used_at.is_(None),
        )
        .first()
    )
    if existing:
        return existing.token

    token = secrets.token_urlsafe(24)
    db.add(
        SubscriberToken(
            token=token,
            token_type=token_type,
            brand_id=brand_id,
            list_id=list_id,
            subscriber_id=subscriber_id,
            created_at=utc_now(),
        )
    )
    db.flush()
    return token


def _append_query_string(url: str, query_string: str) -> str:
    qs = query_string.strip().lstrip("?")
    if not qs:
        return url
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}{qs}"


def _personalize_text(
    raw: str,
    name: str,
    email: str,
    custom_fields_json: str,
    send_uuid: str,
    unsubscribe_token: str,
    confirmation_token: str = "",
) -> str:
    now = datetime.now(timezone.utc)
    try:
        parsed_cf = json.loads(custom_fields_json or "{}")
        cf = {str(k).lower(): str(v) for k, v in parsed_cf.items()} if isinstance(parsed_cf, dict) else {}
    except json.JSONDecodeError:
        cf = {}

    out = raw
    out = re.sub(
        r"\[Name,fallback=([^\]]*)\]",
        lambda m: name or m.group(1),
        out,
    )
    out = out.replace("[Name]", name or "there")
    out = out.replace("[Email]", email)
    out = out.replace("[currentdaynumber]", now.strftime("%d"))
    out = out.replace("[currentday]", now.strftime("%A"))
    out = out.replace("[currentmonthnumber]", now.strftime("%m"))
    out = out.replace("[currentmonth]", now.strftime("%B"))
    out = out.replace("[currentyear]", now.strftime("%Y"))
    out = out.replace("[webversion]", f"/webversion/{send_uuid}")
    out = out.replace("[unsubscribe]", f"/unsubscribe/{unsubscribe_token}")
    if confirmation_token:
        out = out.replace("[ConfirmationLink]", f"/confirm/{confirmation_token}")

    def _replace_cf(match: re.Match[str]) -> str:
        field_key = re.sub(r"[^a-z0-9]+", "_", match.group(1).strip().lower()).strip("_")
        val = cf.get(field_key) or cf.get(match.group(1).strip().lower())
        return val if val else match.group(2)

    out = re.sub(r"\[([^,\]]+),fallback=([^\]]*)\]", _replace_cf, out)
    return out


def _resolve_tracking_base(brand_id: int | None, db: Session) -> str:
    if brand_id is None:
        return ""
    domain_rec = (
        db.query(BrandSendingDomain)
        .filter(
            BrandSendingDomain.brand_id == brand_id,
            BrandSendingDomain.tracking_domain != "",
        )
        .order_by(BrandSendingDomain.tracking_verified.desc(), BrandSendingDomain.id.desc())
        .first()
    )
    if domain_rec and domain_rec.tracking_domain.strip():
        host = domain_rec.tracking_domain.strip().rstrip("/")
        if host.startswith("http://") or host.startswith("https://"):
            return host
        return f"https://{host}"
    return ""


def _rewrite_tracking(
    html: str,
    job: EmailSendJob,
    track_opens: bool,
    track_clicks: bool,
    query_string: str,
    db: Session,
    brand_id: int | None = None,
) -> str:
    rendered = html
    tracking_base = _resolve_tracking_base(brand_id or job.brand_id, db)

    if tracking_base:
        rendered = rendered.replace('href="/webversion/', f'href="{tracking_base}/webversion/')
        rendered = rendered.replace('href="/unsubscribe/', f'href="{tracking_base}/unsubscribe/')

    if track_clicks:
        def _link_sub(match: re.Match[str]) -> str:
            quote = match.group(1)
            dest = _append_query_string(match.group(2), query_string)
            link_token = secrets.token_urlsafe(16)
            db.add(
                TrackedLink(
                    link_token=link_token,
                    send_job_id=job.id,
                    brand_id=job.brand_id,
                    campaign_id=job.campaign_id,
                    subscriber_id=job.subscriber_id,
                    destination_url=dest,
                    created_at=utc_now(),
                )
            )
            return f"href={quote}{tracking_base}/t/click/{link_token}{quote}"

        rendered = _HREF_PATTERN.sub(_link_sub, rendered)
    elif query_string.strip():
        rendered = _HREF_PATTERN.sub(
            lambda m: f"href={m.group(1)}{_append_query_string(m.group(2), query_string)}{m.group(1)}",
            rendered,
        )

    if track_opens:
        pixel = f'<img src="{tracking_base}/t/open/{job.send_uuid}.png" width="1" height="1" alt="" style="display:none" />'
        if "</body>" in rendered.lower():
            rendered = re.sub(r"</body>", f"{pixel}</body>", rendered, count=1, flags=re.IGNORECASE)
        else:
            rendered = f"{rendered}{pixel}"

    return rendered


def recalculate_campaign_metrics(campaign_id: int, db: Session) -> None:
    """Recompute sent count, open rate, and click rate from EmailSendJob tracking records."""
    campaign = db.query(BrandCampaign).filter(BrandCampaign.id == campaign_id).first()
    if not campaign:
        return
    jobs = db.query(EmailSendJob).filter(EmailSendJob.campaign_id == campaign_id).all()
    if not jobs:
        return
    delivered = [j for j in jobs if j.status in {"sent", "bounced", "complained"}]
    denom = len(delivered) or len(jobs)
    opens = sum(1 for j in jobs if j.opened_at is not None)
    clicks = sum(1 for j in jobs if j.clicked_at is not None)
    campaign.open_rate = f"{(opens / denom) * 100:.1f}%"
    campaign.click_rate = f"{(clicks / denom) * 100:.1f}%"


def select_active_smtp_server(db: Session, brand_id: int | None = None) -> SmtpServer | None:
    """Return the brand-mapped SMTP server if active, else the default or first active SMTP server."""
    if brand_id is not None:
        brand = db.query(Brand).filter(Brand.id == brand_id).first()
        if brand and brand.smtp_server_id:
            mapped_srv = (
                db.query(SmtpServer)
                .filter(SmtpServer.id == brand.smtp_server_id, SmtpServer.is_active.is_(True))
                .first()
            )
            if mapped_srv:
                return mapped_srv

    default_srv = (
        db.query(SmtpServer)
        .filter(SmtpServer.is_active.is_(True), SmtpServer.is_default.is_(True))
        .first()
    )
    if default_srv:
        return default_srv
    return (
        db.query(SmtpServer)
        .filter(SmtpServer.is_active.is_(True))
        .order_by(SmtpServer.id.asc())
        .first()
    )


def _brand_window_start(brand: Brand, now: datetime) -> datetime | None:
    if brand.sending_limit_type == "daily":
        return now.replace(hour=0, minute=0, second=0, microsecond=0)
    if brand.sending_limit_type == "monthly":
        reset_day = min(max(brand.reset_day_of_month or 1, 1), 28)
        candidate = now.replace(day=reset_day, hour=0, minute=0, second=0, microsecond=0)
        if candidate > now:
            prev_month = (candidate.replace(day=1) - timedelta(days=1)).replace(day=reset_day)
            return prev_month
        return candidate
    return None


def _within_brand_and_smtp_quotas(
    brand: Brand, smtp_server: SmtpServer | None, db: Session, now: datetime
) -> tuple[bool, str]:
    if brand.sending_limit_type in {"daily", "monthly"} and brand.sending_limit:
        win_start = _brand_window_start(brand, now)
        if win_start is not None:
            sent_in_window = (
                db.query(EmailSendJob)
                .filter(
                    EmailSendJob.brand_id == brand.id,
                    EmailSendJob.status == "sent",
                    EmailSendJob.sent_at >= win_start,
                )
                .count()
            )
            if sent_in_window >= brand.sending_limit:
                return False, f"Brand {brand.sending_limit_type} quota reached ({brand.sending_limit})."

    if smtp_server and smtp_server.rate_limit_per_hour:
        hour_ago = now - timedelta(hours=1)
        smtp_sent = (
            db.query(EmailSendJob)
            .filter(
                EmailSendJob.smtp_server_id == smtp_server.id,
                EmailSendJob.status == "sent",
                EmailSendJob.sent_at >= hour_ago,
            )
            .count()
        )
        if smtp_sent >= smtp_server.rate_limit_per_hour:
            return False, f"SMTP hourly rate limit reached ({smtp_server.rate_limit_per_hour}/hr)."

    return True, ""


def build_outbound_email_message(job: EmailSendJob, db: Session | None = None) -> EmailMessage:
    """Assemble RFC 5322 EmailMessage and attach DKIM-Signature when a brand DKIM domain key exists."""
    msg = EmailMessage()
    msg["Subject"] = job.subject
    msg["From"] = f"{job.from_name} <{job.from_email}>" if job.from_name else job.from_email
    msg["To"] = job.recipient_email
    if job.reply_to_email:
        msg["Reply-To"] = job.reply_to_email
    if job.unsubscribe_token:
        msg["List-Unsubscribe"] = f"</unsubscribe/{job.unsubscribe_token}>"
        msg["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"

    msg.set_content(job.plain_text or "View the HTML version of this email.")
    if job.body_html:
        msg.add_alternative(job.body_html, subtype="html")

    if db is not None and "@" in (job.from_email or ""):
        sender_domain = job.from_email.split("@")[-1].strip().lower()
        sending_domain = (
            db.query(BrandSendingDomain)
            .filter(
                BrandSendingDomain.brand_id == job.brand_id,
                func.lower(BrandSendingDomain.domain) == sender_domain,
                BrandSendingDomain.dkim_private_key_encrypted != "",
            )
            .first()
        )
        if sending_domain:
            private_pem = decrypt_secret(sending_domain.dkim_private_key_encrypted)
            if private_pem:
                sig_header = build_dkim_signature_header(
                    bytes(msg),
                    domain=sending_domain.domain,
                    selector=sending_domain.dkim_selector,
                    private_pem=private_pem,
                )
                msg["DKIM-Signature"] = sig_header

    return msg


def default_smtp_transport(
    smtp_server: SmtpServer, job: EmailSendJob, db: Session | None = None
) -> None:
    """Transmit a single EmailSendJob over SMTP/SMTPS using standard library smtplib."""
    msg = build_outbound_email_message(job, db=db)

    password = decrypt_secret(smtp_server.password_secret)
    if smtp_server.encryption == "ssl":
        with smtplib.SMTP_SSL(smtp_server.host, smtp_server.port, timeout=15) as conn:
            if smtp_server.username and password:
                conn.login(smtp_server.username, password)
            conn.send_message(msg)
    else:
        with smtplib.SMTP(smtp_server.host, smtp_server.port, timeout=15) as conn:
            if smtp_server.encryption == "tls":
                conn.starttls()
            if smtp_server.username and password:
                conn.login(smtp_server.username, password)
            conn.send_message(msg)


def _enqueue_job_for_subscriber(
    brand: Brand,
    campaign: BrandCampaign,
    sub: BrandSubscriber,
    smtp_srv: SmtpServer | None,
    variant: str,
    subject_template: str,
    body_template: str,
    db: Session,
    now: datetime,
) -> EmailSendJob:
    email = sub.email.lower()
    unsub_token = ensure_subscriber_token(brand.id, sub.list_id, sub.id, "unsubscribe", db)
    send_uuid = secrets.token_urlsafe(18)

    personalized_html = _personalize_text(
        body_template,
        sub.name,
        email,
        sub.custom_fields_json,
        send_uuid,
        unsub_token,
    )
    personalized_text = _personalize_text(
        campaign.plain_text or subject_template,
        sub.name,
        email,
        sub.custom_fields_json,
        send_uuid,
        unsub_token,
    )

    job = EmailSendJob(
        send_uuid=send_uuid,
        brand_id=brand.id,
        campaign_id=campaign.id,
        subscriber_id=sub.id,
        smtp_server_id=smtp_srv.id if smtp_srv else None,
        recipient_email=email,
        subject=subject_template,
        from_name=campaign.from_name or brand.from_name,
        from_email=campaign.from_email or brand.from_email,
        reply_to_email=campaign.reply_to_email or brand.reply_to_email,
        body_html=personalized_html,
        plain_text=personalized_text,
        unsubscribe_token=unsub_token,
        variant=variant,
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
        campaign.track_opens,
        campaign.track_clicks,
        campaign.query_string,
        db,
    )
    return job


def enqueue_campaign_jobs(
    brand: Brand,
    campaign: BrandCampaign,
    db: Session,
    now: datetime | None = None,
) -> int:
    """Create queued EmailSendJob rows for active, unblocked subscribers in campaign lists (with A/B split support)."""
    try:
        raw_lists = json.loads(campaign.list_ids_json or "[]")
        list_ids = [int(x) for x in raw_lists] if isinstance(raw_lists, list) else []
    except (json.JSONDecodeError, TypeError, ValueError):
        list_ids = []

    if not list_ids:
        return 0

    existing_emails = {
        row[0].lower()
        for row in db.query(EmailSendJob.recipient_email)
        .filter(EmailSendJob.campaign_id == campaign.id)
        .all()
    }

    lists = db.query(BrandList).filter(BrandList.brand_id == brand.id, BrandList.id.in_(list_ids)).all()
    list_names = {lst.list_name.lower() for lst in lists}

    subscribers = (
        db.query(BrandSubscriber)
        .filter(
            BrandSubscriber.brand_id == brand.id,
            BrandSubscriber.status == "active",
            or_(
                BrandSubscriber.list_id.in_(list_ids),
                func.lower(BrandSubscriber.list_name).in_(list_names),
            ),
        )
        .order_by(BrandSubscriber.id.asc())
        .all()
    )

    eligible: list[BrandSubscriber] = []
    seen_batch: set[str] = set()
    for sub in subscribers:
        email = sub.email.lower()
        if email in existing_emails or email in seen_batch:
            continue
        if find_blocklist_match(brand.id, email, db):
            continue
        seen_batch.add(email)
        eligible.append(sub)

    if not eligible:
        return 0

    smtp_srv = select_active_smtp_server(db, brand_id=brand.id)
    created_count = 0
    now = now or utc_now()

    if campaign.is_ab_test and not campaign.ab_winner_variant:
        if len(eligible) == 1:
            dispatch_subs = eligible
        elif campaign.ab_sample_percent >= 100:
            dispatch_subs = eligible
        else:
            sample_n = max(2, round(len(eligible) * (campaign.ab_sample_percent / 100)))
            dispatch_subs = eligible[: min(len(eligible), sample_n)]

        for idx, sub in enumerate(dispatch_subs):
            variant = "A" if idx % 2 == 0 else "B"
            subj = (
                campaign.ab_variant_b_subject.strip() or campaign.subject
                if variant == "B"
                else campaign.subject
            )
            html_body = (
                campaign.ab_variant_b_body_html or campaign.body_html
                if variant == "B"
                else campaign.body_html
            )
            _enqueue_job_for_subscriber(brand, campaign, sub, smtp_srv, variant, subj, html_body, db, now)
            existing_emails.add(sub.email.lower())
            created_count += 1
        if campaign.ab_auto_pick_winner and campaign.ab_eval_at is None:
            campaign.ab_eval_at = now + timedelta(hours=max(1, campaign.ab_wait_hours))
    else:
        chosen_variant = campaign.ab_winner_variant if campaign.is_ab_test else ""
        if chosen_variant == "B":
            subj = campaign.ab_variant_b_subject.strip() or campaign.subject
            html_body = campaign.ab_variant_b_body_html or campaign.body_html
        else:
            subj = campaign.subject
            html_body = campaign.body_html

        for sub in eligible:
            _enqueue_job_for_subscriber(brand, campaign, sub, smtp_srv, chosen_variant, subj, html_body, db, now)
            existing_emails.add(sub.email.lower())
            created_count += 1

    if created_count > 0:
        campaign.recipients_count = len(existing_emails)
    db.flush()
    return created_count


def enqueue_resend_unopened_jobs(brand: Brand, campaign: BrandCampaign, db: Session) -> int:
    """Queue a follow-up send for subscribers who were sent the campaign cleanly but never opened it."""
    unopened_jobs = (
        db.query(EmailSendJob)
        .filter(
            EmailSendJob.campaign_id == campaign.id,
            EmailSendJob.status == "sent",
            EmailSendJob.opened_at.is_(None),
        )
        .all()
    )
    if not unopened_jobs:
        return 0

    smtp_srv = select_active_smtp_server(db, brand_id=brand.id)
    now = utc_now()
    queued = 0
    seen_emails: set[str] = set()

    for prev_job in unopened_jobs:
        email = prev_job.recipient_email.lower()
        if email in seen_emails:
            continue
        seen_emails.add(email)
        if find_blocklist_match(brand.id, email, db):
            continue
        sub = (
            db.query(BrandSubscriber)
            .filter(BrandSubscriber.id == prev_job.subscriber_id, BrandSubscriber.status == "active")
            .first()
            if prev_job.subscriber_id
            else None
        )
        if not sub:
            continue

        variant = campaign.ab_winner_variant or prev_job.variant
        subj = (
            campaign.ab_variant_b_subject.strip() or campaign.subject
            if variant == "B"
            else campaign.subject
        )
        html_body = (
            campaign.ab_variant_b_body_html or campaign.body_html
            if variant == "B"
            else campaign.body_html
        )
        _enqueue_job_for_subscriber(brand, campaign, sub, smtp_srv, variant, subj, html_body, db, now)
        queued += 1

    db.flush()
    return queued


def _delay_delta(amount: int, unit: str) -> timedelta:
    if unit == "minutes":
        return timedelta(minutes=amount)
    if unit == "hours":
        return timedelta(hours=amount)
    if unit == "weeks":
        return timedelta(weeks=amount)
    return timedelta(days=amount)


def enroll_subscriber_in_automations(
    brand_id: int,
    list_id: int | None,
    trigger_type: str,
    subscriber: BrandSubscriber,
    db: Session,
) -> int:
    """Enroll a subscriber into active BrandAutomation workflows matching the trigger."""
    automations = (
        db.query(BrandAutomation)
        .filter(
            BrandAutomation.brand_id == brand_id,
            BrandAutomation.status == "active",
            BrandAutomation.trigger_type == trigger_type,
        )
        .all()
    )
    enrolled = 0
    now = utc_now()
    for auto in automations:
        if auto.trigger_list_id is not None and auto.trigger_list_id != list_id:
            continue
        existing = (
            db.query(AutomationEnrollment)
            .filter(
                AutomationEnrollment.automation_id == auto.id,
                AutomationEnrollment.subscriber_email == subscriber.email.lower(),
                AutomationEnrollment.status == "active",
            )
            .first()
        )
        if existing:
            continue

        try:
            flow = json.loads(auto.flow_json or "{}")
            edges = flow.get("edges", [])
            nodes = flow.get("nodes", [])
        except json.JSONDecodeError:
            continue

        trigger_node = next((n for n in nodes if n.get("type") == "trigger"), None)
        if not trigger_node:
            continue
        first_edge = next((e for e in edges if e.get("source") == trigger_node.get("id")), None)
        if not first_edge:
            continue

        db.add(
            AutomationEnrollment(
                brand_id=brand_id,
                automation_id=auto.id,
                subscriber_id=subscriber.id,
                subscriber_email=subscriber.email.lower(),
                current_node_id=str(first_edge["target"]),
                status="active",
                next_run_at=now,
                created_at=now,
                updated_at=now,
            )
        )
        auto.enrolled_count += 1
        enrolled += 1

    db.flush()
    return enrolled


def _advance_due_automations(db: Session, now: datetime) -> int:
    due = (
        db.query(AutomationEnrollment)
        .filter(
            AutomationEnrollment.status == "active",
            AutomationEnrollment.next_run_at <= now,
        )
        .limit(100)
        .all()
    )
    advanced = 0

    for enr in due:
        auto = db.query(BrandAutomation).filter(BrandAutomation.id == enr.automation_id).first()
        brand = db.query(Brand).filter(Brand.id == enr.brand_id).first()
        if not auto or not brand or auto.status != "active":
            continue
        smtp_srv = select_active_smtp_server(db, brand_id=brand.id)
        sub = (
            db.query(BrandSubscriber).filter(BrandSubscriber.id == enr.subscriber_id).first()
            if enr.subscriber_id
            else None
        )

        try:
            flow = json.loads(auto.flow_json or "{}")
            nodes_by_id = {n["id"]: n for n in flow.get("nodes", [])}
            edges = flow.get("edges", [])
        except (json.JSONDecodeError, KeyError, TypeError):
            enr.status = "exited"
            continue

        hops = 0
        while enr.status == "active" and hops < 12:
            hops += 1
            node = nodes_by_id.get(enr.current_node_id)
            if not node:
                enr.status = "completed"
                auto.completed_count += 1
                break

            ntype = node.get("type")
            cfg = node.get("config", {}) or {}
            advanced += 1

            if ntype == "send_email":
                send_uuid = secrets.token_urlsafe(18)
                unsub_token = (
                    ensure_subscriber_token(brand.id, sub.list_id, sub.id, "unsubscribe", db)
                    if sub
                    else ""
                )
                raw_html = str(cfg.get("body_html", "<p>Automation update</p>"))
                p_html = _personalize_text(
                    raw_html,
                    sub.name if sub else "there",
                    enr.subscriber_email,
                    sub.custom_fields_json if sub else "{}",
                    send_uuid,
                    unsub_token,
                )
                job = EmailSendJob(
                    send_uuid=send_uuid,
                    brand_id=brand.id,
                    automation_id=auto.id,
                    subscriber_id=sub.id if sub else None,
                    smtp_server_id=smtp_srv.id if smtp_srv else None,
                    recipient_email=enr.subscriber_email,
                    subject=str(cfg.get("subject", auto.name)),
                    from_name=str(cfg.get("from_name") or brand.from_name),
                    from_email=str(cfg.get("from_email") or brand.from_email),
                    reply_to_email=str(cfg.get("reply_to_email") or brand.reply_to_email),
                    body_html=p_html,
                    plain_text="",
                    unsubscribe_token=unsub_token,
                    status="queued",
                    attempts=0,
                    max_attempts=3,
                    next_retry_at=now,
                    created_at=now,
                )
                db.add(job)
                db.flush()
                job.body_html = _rewrite_tracking(
                    p_html,
                    job,
                    bool(cfg.get("track_opens", True)),
                    bool(cfg.get("track_clicks", True)),
                    "",
                    db,
                )
                next_edge = next((e for e in edges if e.get("source") == node["id"]), None)
                if next_edge:
                    enr.current_node_id = str(next_edge["target"])
                else:
                    enr.status = "completed"
                    auto.completed_count += 1
                    break

            elif ntype == "delay":
                amount = max(1, int(cfg.get("amount", 1) or 1))
                unit = str(cfg.get("unit", "days"))
                next_edge = next((e for e in edges if e.get("source") == node["id"]), None)
                if next_edge:
                    enr.current_node_id = str(next_edge["target"])
                    enr.next_run_at = now + _delay_delta(amount, unit)
                else:
                    enr.status = "completed"
                    auto.completed_count += 1
                enr.updated_at = now
                break

            elif ntype == "condition":
                rule = str(cfg.get("rule", "opened_email"))
                branch = "no"
                if sub:
                    recent_auto_job = (
                        db.query(EmailSendJob)
                        .filter(
                            EmailSendJob.subscriber_id == sub.id,
                            EmailSendJob.automation_id == auto.id,
                        )
                        .order_by(EmailSendJob.id.desc())
                        .first()
                    )
                    if rule == "opened_email" and recent_auto_job and recent_auto_job.opened_at:
                        branch = "yes"
                    elif rule == "clicked_link" and recent_auto_job and recent_auto_job.clicked_at:
                        branch = "yes"
                    elif rule == "subscriber_status" and sub.status == str(cfg.get("value", "active")):
                        branch = "yes"

                next_edge = next(
                    (e for e in edges if e.get("source") == node["id"] and e.get("branch") == branch),
                    None,
                )
                if next_edge:
                    enr.current_node_id = str(next_edge["target"])
                else:
                    enr.status = "completed"
                    auto.completed_count += 1
                    break

            elif ntype == "list_action":
                if sub and str(cfg.get("action")) == "add_tag":
                    try:
                        parsed = json.loads(sub.custom_fields_json or "{}")
                        if not isinstance(parsed, dict):
                            parsed = {}
                    except json.JSONDecodeError:
                        parsed = {}
                    parsed["tag"] = str(cfg.get("value", "engaged"))
                    sub.custom_fields_json = json.dumps(parsed)
                next_edge = next((e for e in edges if e.get("source") == node["id"]), None)
                if next_edge:
                    enr.current_node_id = str(next_edge["target"])
                else:
                    enr.status = "completed"
                    auto.completed_count += 1
                    break

            else:
                enr.status = "completed"
                auto.completed_count += 1
                break

        enr.updated_at = now

    db.flush()
    return advanced


def _parse_schedule_dt(value: str) -> datetime | None:
    raw = value.strip()
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def _evaluate_due_ab_tests(db: Session, now: datetime) -> int:
    """Automatically select the winning A/B variant once ab_eval_at expires and queue remaining recipients."""
    due_campaigns = (
        db.query(BrandCampaign)
        .filter(
            BrandCampaign.is_ab_test.is_(True),
            BrandCampaign.ab_auto_pick_winner.is_(True),
            BrandCampaign.ab_winner_variant == "",
            BrandCampaign.ab_eval_at.is_not(None),
            BrandCampaign.ab_eval_at <= now,
        )
        .all()
    )
    resolved = 0
    for camp in due_campaigns:
        brand = db.query(Brand).filter(Brand.id == camp.brand_id).first()
        if not brand:
            continue
        jobs = db.query(EmailSendJob).filter(EmailSendJob.campaign_id == camp.id).all()
        score_a = 0.0
        score_b = 0.0
        for var in ("A", "B"):
            vjobs = [j for j in jobs if j.variant == var]
            denom = len(vjobs) or 1
            if camp.ab_winner_metric == "click_rate":
                val = sum(1 for j in vjobs if j.clicked_at is not None) / denom
            else:
                val = sum(1 for j in vjobs if j.opened_at is not None) / denom
            if var == "A":
                score_a = val
            else:
                score_b = val
        winner = "B" if score_b > score_a else "A"
        camp.ab_winner_variant = winner
        camp.status = "sent"
        db.flush()
        queued = enqueue_campaign_jobs(brand, camp, db, now=now)
        db.add(
            ActivityLog(
                actor_name="Delivery Worker",
                actor_email=brand.admin_email,
                action=f"Auto-selected A/B winner Variant {winner}",
                target=f"{brand.brand_name}: {camp.subject}",
                status="success",
                details=f"Metric={camp.ab_winner_metric} (A={score_a:.2%}, B={score_b:.2%}); queued {queued} remaining.",
                created_at=now,
            )
        )
        resolved += 1
    return resolved


def process_pending_deliveries(
    db: Session,
    transport: SmtpTransportFn | None = None,
    batch_size: int = 50,
) -> dict[str, int]:
    """Execute scheduled campaigns, evaluate A/B tests, advance automations, and dispatch SMTP jobs."""
    now = utc_now()
    sender = transport or (lambda srv, j: default_smtp_transport(srv, j, db=db))

    # 1. Start due scheduled campaigns
    scheduled_started = 0
    scheduled_campaigns = (
        db.query(BrandCampaign)
        .filter(BrandCampaign.status == "scheduled", BrandCampaign.scheduled_at != "")
        .all()
    )
    for camp in scheduled_campaigns:
        sched_dt = _parse_schedule_dt(camp.scheduled_at)
        if sched_dt is not None and sched_dt <= now:
            brand = db.query(Brand).filter(Brand.id == camp.brand_id).first()
            if brand:
                enqueue_campaign_jobs(brand, camp, db, now=now)
                camp.status = "sent"
                scheduled_started += 1

    # 1b. Evaluate due A/B split test winners
    _evaluate_due_ab_tests(db, now)

    # 2. Advance due automation workflows
    automations_advanced = _advance_due_automations(db, now)

    # 3. Dispatch due EmailSendJob items (prioritize transactional emails ahead of bulk campaigns)
    due_jobs = (
        db.query(EmailSendJob)
        .filter(
            EmailSendJob.status == "queued",
            EmailSendJob.next_retry_at <= now,
        )
        .order_by(
            case((EmailSendJob.job_type == "transactional", 0), else_=1),
            EmailSendJob.created_at.asc(),
            EmailSendJob.id.asc(),
        )
        .limit(batch_size)
        .all()
    )

    jobs_attempted = 0
    jobs_sent = 0
    jobs_requeued = 0
    jobs_failed = 0
    touched_campaigns: set[int] = set()

    for job in due_jobs:
        brand = db.query(Brand).filter(Brand.id == job.brand_id).first()
        if not brand:
            job.status = "failed"
            job.last_error = "Brand no longer exists."
            jobs_failed += 1
            continue

        if find_blocklist_match(brand.id, job.recipient_email, db):
            job.status = "failed"
            job.last_error = "Suppressed by brand blocklist."
            jobs_failed += 1
            continue

        smtp_srv = (
            db.query(SmtpServer).filter(SmtpServer.id == job.smtp_server_id, SmtpServer.is_active.is_(True)).first()
            if job.smtp_server_id
            else None
        ) or select_active_smtp_server(db, brand_id=brand.id)

        if not smtp_srv:
            job.status = "queued"
            job.next_retry_at = now + timedelta(minutes=5)
            job.last_error = "No active SMTP server configured."
            jobs_requeued += 1
            continue

        job.smtp_server_id = smtp_srv.id
        within_quota, quota_msg = _within_brand_and_smtp_quotas(brand, smtp_srv, db, now)
        if not within_quota:
            job.status = "queued"
            job.next_retry_at = now + timedelta(minutes=15)
            job.last_error = quota_msg
            jobs_requeued += 1
            continue

        jobs_attempted += 1
        job.attempts += 1
        try:
            sender(smtp_srv, job)
            job.status = "sent"
            job.sent_at = now
            job.last_error = ""
            db.flush()
            jobs_sent += 1
            if job.campaign_id:
                touched_campaigns.add(job.campaign_id)
        except Exception as exc:
            job.last_error = str(exc)[:500]
            if job.attempts >= job.max_attempts:
                job.status = "failed"
                jobs_failed += 1
                db.add(
                    ActivityLog(
                        actor_name=brand.from_name,
                        actor_email=brand.admin_email,
                        action="Email delivery failed permanently",
                        target=job.recipient_email,
                        status="failed",
                        details=f"After {job.attempts} attempts: {job.last_error}",
                        created_at=now,
                    )
                )
            else:
                backoff_secs = 60 * (2 ** (job.attempts - 1))
                job.status = "queued"
                job.next_retry_at = now + timedelta(seconds=backoff_secs)
                jobs_requeued += 1

    for cid in touched_campaigns:
        recalculate_campaign_metrics(cid, db)
        camp_obj = db.query(BrandCampaign).filter(BrandCampaign.id == cid).first()
        if camp_obj:
            dispatch_brand_webhook_event(
                camp_obj.brand_id,
                "campaign.sent",
                {"campaign_id": camp_obj.id, "subject": camp_obj.subject, "status": camp_obj.status},
                db,
            )

    db.commit()
    return {
        "scheduled_campaigns_started": scheduled_started,
        "automations_advanced": automations_advanced,
        "jobs_attempted": jobs_attempted,
        "jobs_sent": jobs_sent,
        "jobs_requeued": jobs_requeued,
        "jobs_failed": jobs_failed,
    }
