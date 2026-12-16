from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.templates import (
    DEFAULT_DOUBLE_OPT_IN_MESSAGE,
    DEFAULT_DOUBLE_OPT_IN_SUBJECT,
    DEFAULT_GOODBYE_MESSAGE,
    DEFAULT_GOODBYE_SUBJECT,
    DEFAULT_THANK_YOU_MESSAGE,
    DEFAULT_THANK_YOU_SUBJECT,
)
from app.db.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    """Admin portal user account."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(32), default="viewer", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)
    department: Mapped[str] = mapped_column(String(80), default="Operations", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    assigned_brand_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    last_active: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class ActivityLog(Base):
    """Audit trail entry for administrative actions."""

    __tablename__ = "activity_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    actor_name: Mapped[str] = mapped_column(String(120), nullable=False)
    actor_email: Mapped[str] = mapped_column(String(255), nullable=False)
    action: Mapped[str] = mapped_column(String(120), nullable=False)
    target: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="success", nullable=False)
    details: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class WorkspaceSetting(Base):
    """Singleton workspace configuration for the admin portal."""

    __tablename__ = "workspace_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    workspace_name: Mapped[str] = mapped_column(String(120), default="Inboxy Cloud", nullable=False)
    app_logo: Mapped[str] = mapped_column(Text, default="", nullable=False)
    support_email: Mapped[str] = mapped_column(String(255), default="ops@inboxy.dev", nullable=False)
    maintenance_mode: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    require_mfa: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    audit_retention_days: Mapped[int] = mapped_column(Integer, default=90, nullable=False)
    is_installed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class SystemSetting(Base):
    """Singleton system profile, timezone, and API key settings."""

    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company: Mapped[str] = mapped_column(String(120), default="Inboxy Inc.", nullable=False)
    name: Mapped[str] = mapped_column(String(120), default="Maya Lin", nullable=False)
    email: Mapped[str] = mapped_column(String(255), default="maya.lin@inboxy.dev", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    api_key: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class Brand(Base):
    """Tenant brand sender configuration and linked brand admin account."""

    __tablename__ = "brands"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    brand_name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    from_name: Mapped[str] = mapped_column(String(120), nullable=False)
    from_email: Mapped[str] = mapped_column(String(255), nullable=False)
    reply_to_email: Mapped[str] = mapped_column(String(255), nullable=False)
    brand_logo: Mapped[str] = mapped_column(Text, default="", nullable=False)
    sending_limit_type: Mapped[str] = mapped_column(String(32), default="no_limit", nullable=False)
    sending_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reset_day_of_month: Mapped[int | None] = mapped_column(Integer, nullable=True)
    smtp_server_id: Mapped[int | None] = mapped_column(
        ForeignKey("smtp_servers.id", ondelete="SET NULL"), index=True, nullable=True
    )
    admin_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    admin_email: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class BrandCampaign(Base):
    """Email campaign belonging to a specific brand."""

    __tablename__ = "brand_campaigns"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    from_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    from_email: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    reply_to_email: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    query_string: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    attachments_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    track_opens: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    track_clicks: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    save_as_template: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    check_broken_links: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    body_html: Mapped[str] = mapped_column(Text, default="", nullable=False)
    plain_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_ab_test: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    ab_variant_b_subject: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    ab_variant_b_body_html: Mapped[str] = mapped_column(Text, default="", nullable=False)
    ab_sample_percent: Mapped[int] = mapped_column(Integer, default=20, nullable=False)
    ab_winner_metric: Mapped[str] = mapped_column(String(24), default="open_rate", nullable=False)
    ab_winner_variant: Mapped[str] = mapped_column(String(8), default="", nullable=False)
    list_ids_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    scheduled_at: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="sent", nullable=False)
    recipients_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    open_rate: Mapped[str] = mapped_column(String(16), default="0.0%", nullable=False)
    click_rate: Mapped[str] = mapped_column(String(16), default="0.0%", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class BrandTemplate(Base):
    """Reusable email template saved from a brand campaign."""

    __tablename__ = "brand_templates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    body_html: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class BrandSubscriber(Base):
    """Subscriber belonging to a specific brand and optional mailing list."""

    __tablename__ = "brand_subscribers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    list_id: Mapped[int | None] = mapped_column(ForeignKey("brand_lists.id", ondelete="CASCADE"), index=True, nullable=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    mobile: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    list_name: Mapped[str] = mapped_column(String(80), default="General", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)
    custom_fields_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    subscribed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class BrandList(Base):
    """Subscriber mailing list belonging to a specific brand."""

    __tablename__ = "brand_lists"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    list_name: Mapped[str] = mapped_column(String(120), nullable=False)
    opt_in_type: Mapped[str] = mapped_column(String(32), default="single", nullable=False)
    is_segment: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    segment_source_list_ids_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    segment_events_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    subscribe_form_title: Mapped[str] = mapped_column(String(160), default="Subscribe to updates", nullable=False)
    subscribe_form_description: Mapped[str] = mapped_column(
        Text, default="Enter your details below to join this mailing list.", nullable=False
    )
    confirmation_redirect_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    unsubscribe_redirect_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    send_thank_you_email: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    thank_you_subject: Mapped[str] = mapped_column(
        String(200), default=DEFAULT_THANK_YOU_SUBJECT, nullable=False
    )
    thank_you_message: Mapped[str] = mapped_column(
        Text, default=DEFAULT_THANK_YOU_MESSAGE, nullable=False
    )
    double_opt_in_subject: Mapped[str] = mapped_column(
        String(200), default=DEFAULT_DOUBLE_OPT_IN_SUBJECT, nullable=False
    )
    double_opt_in_message: Mapped[str] = mapped_column(
        Text, default=DEFAULT_DOUBLE_OPT_IN_MESSAGE, nullable=False
    )
    send_unsubscribe_email: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    goodbye_subject: Mapped[str] = mapped_column(
        String(200), default=DEFAULT_GOODBYE_SUBJECT, nullable=False
    )
    goodbye_message: Mapped[str] = mapped_column(
        Text, default=DEFAULT_GOODBYE_MESSAGE, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class ListCustomField(Base):
    """Custom subscriber attribute definition scoped to a mailing list."""

    __tablename__ = "list_custom_fields"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    list_id: Mapped[int] = mapped_column(ForeignKey("brand_lists.id", ondelete="CASCADE"), index=True, nullable=False)
    field_name: Mapped[str] = mapped_column(String(80), nullable=False)
    field_key: Mapped[str] = mapped_column(String(80), nullable=False)
    field_type: Mapped[str] = mapped_column(String(32), default="text", nullable=False)
    required: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class ListAutoresponder(Base):
    """Automated follow-up email rule for a mailing list."""

    __tablename__ = "list_autoresponders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    list_id: Mapped[int] = mapped_column(ForeignKey("brand_lists.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    trigger_type: Mapped[str] = mapped_column(String(32), default="on_subscribe", nullable=False)
    delay_hours: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sent_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class ListSegment(Base):
    """Saved subscriber filter segment scoped to a mailing list."""

    __tablename__ = "list_segments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    list_id: Mapped[int] = mapped_column(ForeignKey("brand_lists.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    match_type: Mapped[str] = mapped_column(String(16), default="all", nullable=False)
    conditions_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class BrandBlocklistEntry(Base):
    """Email address or domain blocklist rule scoped to a brand."""

    __tablename__ = "brand_blocklist_entries"
    __table_args__ = (
        UniqueConstraint("brand_id", "entry_type", "value", name="uq_brand_blocklist_entry"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    entry_type: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    value: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class BrandAutomation(Base):
    """Visual email automation workflow belonging to a specific brand."""

    __tablename__ = "brand_automations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False)
    trigger_type: Mapped[str] = mapped_column(String(48), default="list_subscribe", nullable=False)
    trigger_list_id: Mapped[int | None] = mapped_column(
        ForeignKey("brand_lists.id", ondelete="SET NULL"), index=True, nullable=True
    )
    flow_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    enrolled_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completed_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class SmtpServer(Base):
    """SMTP relay server configuration managed in System Settings."""

    __tablename__ = "smtp_servers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    provider: Mapped[str] = mapped_column(String(32), default="amazon_ses", nullable=False)
    host: Mapped[str] = mapped_column(String(255), nullable=False)
    port: Mapped[int] = mapped_column(Integer, default=587, nullable=False)
    encryption: Mapped[str] = mapped_column(String(16), default="tls", nullable=False)
    region: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    username: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    password_secret: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    from_email: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    rate_limit_per_hour: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )


class EmailSendJob(Base):
    """Queued or dispatched outbound email job with retry/backoff & tracking timestamps."""

    __tablename__ = "email_send_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    send_uuid: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    campaign_id: Mapped[int | None] = mapped_column(
        ForeignKey("brand_campaigns.id", ondelete="CASCADE"), index=True, nullable=True
    )
    automation_id: Mapped[int | None] = mapped_column(
        ForeignKey("brand_automations.id", ondelete="CASCADE"), index=True, nullable=True
    )
    subscriber_id: Mapped[int | None] = mapped_column(
        ForeignKey("brand_subscribers.id", ondelete="SET NULL"), index=True, nullable=True
    )
    smtp_server_id: Mapped[int | None] = mapped_column(
        ForeignKey("smtp_servers.id", ondelete="SET NULL"), index=True, nullable=True
    )
    recipient_email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    from_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    from_email: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    reply_to_email: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    body_html: Mapped[str] = mapped_column(Text, default="", nullable=False)
    plain_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    unsubscribe_token: Mapped[str] = mapped_column(String(96), default="", nullable=False)
    variant: Mapped[str] = mapped_column(String(8), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="queued", index=True, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_attempts: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    next_retry_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    last_error: Mapped[str] = mapped_column(Text, default="", nullable=False)
    opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    clicked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class TrackedLink(Base):
    """Tracked hyperlink target generated during campaign or automation rendering."""

    __tablename__ = "tracked_links"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    link_token: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    send_job_id: Mapped[int] = mapped_column(
        ForeignKey("email_send_jobs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    campaign_id: Mapped[int | None] = mapped_column(
        ForeignKey("brand_campaigns.id", ondelete="CASCADE"), index=True, nullable=True
    )
    subscriber_id: Mapped[int | None] = mapped_column(
        ForeignKey("brand_subscribers.id", ondelete="SET NULL"), index=True, nullable=True
    )
    destination_url: Mapped[str] = mapped_column(String(2000), nullable=False)
    click_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_clicked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class SubscriberToken(Base):
    """One-click Double Opt-In confirmation or Unsubscribe token scoped to a subscriber."""

    __tablename__ = "subscriber_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    token: Mapped[str] = mapped_column(String(96), unique=True, index=True, nullable=False)
    token_type: Mapped[str] = mapped_column(String(24), index=True, nullable=False)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    list_id: Mapped[int | None] = mapped_column(
        ForeignKey("brand_lists.id", ondelete="CASCADE"), index=True, nullable=True
    )
    subscriber_id: Mapped[int] = mapped_column(
        ForeignKey("brand_subscribers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class AutomationEnrollment(Base):
    """Active subscriber execution pointer inside a BrandAutomation workflow."""

    __tablename__ = "automation_enrollments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="CASCADE"), index=True, nullable=False)
    automation_id: Mapped[int] = mapped_column(
        ForeignKey("brand_automations.id", ondelete="CASCADE"), index=True, nullable=False
    )
    subscriber_id: Mapped[int | None] = mapped_column(
        ForeignKey("brand_subscribers.id", ondelete="CASCADE"), index=True, nullable=True
    )
    subscriber_email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    current_node_id: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="active", index=True, nullable=False)
    next_run_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )
