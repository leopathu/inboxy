from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.core.templates import (
    DEFAULT_DOUBLE_OPT_IN_MESSAGE,
    DEFAULT_DOUBLE_OPT_IN_SUBJECT,
    DEFAULT_GOODBYE_MESSAGE,
    DEFAULT_GOODBYE_SUBJECT,
    DEFAULT_THANK_YOU_MESSAGE,
    DEFAULT_THANK_YOU_SUBJECT,
)

UserRole = Literal["admin", "editor", "viewer"]
UserStatus = Literal["active", "invited", "suspended"]
LogStatus = Literal["success", "warning", "failed"]
SendingLimitType = Literal["no_limit", "daily", "monthly"]
CampaignStatus = Literal["sent", "scheduled", "draft"]
SubscriberStatus = Literal["active", "unsubscribed", "unconfirmed", "bounced", "spam"]
OptInType = Literal["single", "double"]
SegmentEventType = Literal["opened", "clicked", "subscribed", "unsubscribed", "bounced", "spam"]
CustomFieldType = Literal["text", "number", "date", "boolean"]
AutoresponderTrigger = Literal["on_subscribe", "drip_delay"]
SegmentMatchType = Literal["all", "any"]
SegmentOperator = Literal["equals", "contains", "not_equals"]
BlocklistEntryType = Literal["email", "domain"]
AutomationStatus = Literal["draft", "active", "paused"]
AutomationTriggerType = Literal[
    "list_subscribe",
    "custom_field_update",
    "link_clicked",
    "date_anniversary",
    "api_event",
]
AutomationNodeType = Literal["trigger", "send_email", "delay", "condition", "list_action", "exit"]
AutomationBranchType = Literal["default", "yes", "no"]
SmtpProvider = Literal[
    "amazon_ses",
    "sendgrid",
    "mailgun",
    "postmark",
    "brevo",
    "resend",
    "mailjet",
    "custom",
]
SmtpEncryption = Literal["tls", "ssl", "none"]


class UserBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    role: UserRole = "viewer"
    status: UserStatus = "active"
    department: str = Field(default="Operations", min_length=2, max_length=80)


class UserCreate(UserBase):
    pass


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr | None = None
    role: UserRole | None = None
    status: UserStatus | None = None
    department: str | None = Field(default=None, min_length=2, max_length=80)


class UserRead(UserBase):
    id: int
    last_active: datetime
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserListResponse(BaseModel):
    items: list[UserRead]
    total: int


class ActivityLogRead(BaseModel):
    id: int
    actor_name: str
    actor_email: str
    action: str
    target: str
    status: LogStatus
    details: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ActivityListResponse(BaseModel):
    items: list[ActivityLogRead]
    total: int


class WorkspaceSettingRead(BaseModel):
    id: int
    workspace_name: str
    support_email: EmailStr
    maintenance_mode: bool
    require_mfa: bool
    audit_retention_days: int
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WorkspaceSettingUpdate(BaseModel):
    workspace_name: str = Field(..., min_length=2, max_length=120)
    support_email: EmailStr
    maintenance_mode: bool
    require_mfa: bool
    audit_retention_days: int = Field(..., ge=7, le=3650)


class SystemSettingRead(BaseModel):
    id: int
    company: str
    name: str
    email: EmailStr
    has_password: bool
    timezone: str
    api_key: str
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SystemSettingUpdate(BaseModel):
    company: str = Field(..., min_length=2, max_length=120)
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str | None = Field(default=None, max_length=128)
    timezone: str = Field(..., min_length=2, max_length=64)
    api_key: str | None = Field(default=None, min_length=8, max_length=128)


class BrandBase(BaseModel):
    brand_name: str = Field(..., min_length=2, max_length=120)
    from_name: str = Field(..., min_length=2, max_length=120)
    from_email: EmailStr
    reply_to_email: EmailStr
    brand_logo: str = Field(default="", max_length=700_000)
    sending_limit_type: SendingLimitType = "no_limit"
    sending_limit: int | None = Field(default=None, ge=1, le=100_000_000)
    reset_day_of_month: int | None = Field(default=None, ge=1, le=31)

    @model_validator(mode="after")
    def validate_sending_limits(self) -> "BrandBase":
        if self.sending_limit_type == "no_limit":
            self.sending_limit = None
            self.reset_day_of_month = None
        elif self.sending_limit_type == "daily":
            if self.sending_limit is None:
                raise ValueError("Sending limit is required for Daily Limit.")
            self.reset_day_of_month = None
        elif self.sending_limit_type == "monthly":
            if self.sending_limit is None:
                raise ValueError("Sending limit is required for Monthly Limit.")
            if self.reset_day_of_month is None:
                raise ValueError("Reset day of the month (1-31) is required for Monthly Limit.")
        return self


class BrandCreate(BrandBase):
    admin_email: EmailStr
    admin_password: str = Field(..., min_length=8, max_length=128)


class BrandRead(BaseModel):
    id: int
    brand_name: str
    from_name: str
    from_email: EmailStr
    reply_to_email: EmailStr
    brand_logo: str
    sending_limit_type: SendingLimitType
    sending_limit: int | None
    reset_day_of_month: int | None
    admin_user_id: int
    admin_email: EmailStr
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BrandListResponse(BaseModel):
    items: list[BrandRead]
    total: int


class BrandUpdate(BrandBase):
    pass


class CampaignAttachment(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    size: int = Field(default=0, ge=0)
    type: str = Field(default="", max_length=120)


class BrandCampaignCreate(BaseModel):
    subject: str = Field(..., min_length=2, max_length=200)
    from_name: str = Field(default="", max_length=120)
    from_email: str = Field(default="", max_length=255)
    reply_to_email: str = Field(default="", max_length=255)
    query_string: str = Field(default="", max_length=500)
    attachments: list[CampaignAttachment] = Field(default_factory=list)
    track_opens: bool = True
    track_clicks: bool = True
    save_as_template: bool = False
    check_broken_links: bool = False
    body_html: str = Field(default="", max_length=200000)
    plain_text: str = Field(default="", max_length=100000)
    list_ids: list[int] = Field(default_factory=list)
    scheduled_at: str = Field(default="", max_length=64)
    status: CampaignStatus = "draft"
    recipients_count: int = Field(default=0, ge=0, le=100_000_000)


class BrandCampaignUpdate(BrandCampaignCreate):
    pass


class CampaignTestSendRequest(BaseModel):
    test_emails: list[EmailStr] = Field(..., min_length=1, max_length=20)


class CampaignTestSendResponse(BaseModel):
    sent_to: list[str]
    preview_subject: str
    message: str


class BrandCampaignRead(BaseModel):
    id: int
    brand_id: int
    subject: str
    from_name: str = ""
    from_email: str = ""
    reply_to_email: str = ""
    query_string: str = ""
    attachments: list[CampaignAttachment] = Field(default_factory=list)
    track_opens: bool = True
    track_clicks: bool = True
    save_as_template: bool = False
    check_broken_links: bool = False
    body_html: str = ""
    plain_text: str = ""
    list_ids: list[int] = Field(default_factory=list)
    scheduled_at: str = ""
    status: CampaignStatus
    recipients_count: int
    open_rate: str
    click_rate: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BrandCustomFieldRef(BaseModel):
    list_id: int
    list_name: str
    field_name: str
    field_key: str
    tag: str


class BrandSubscriberCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    mobile: str = Field(default="", max_length=40)
    list_name: str = Field(default="General", min_length=1, max_length=80)
    list_id: int | None = None
    status: SubscriberStatus = "active"
    custom_fields: dict[str, str] = Field(default_factory=dict)


class BrandSubscriberRead(BaseModel):
    id: int
    brand_id: int
    list_id: int | None
    name: str
    email: EmailStr
    mobile: str
    list_name: str
    status: SubscriberStatus
    custom_fields: dict[str, str] = Field(default_factory=dict)
    subscribed_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BrandListCreate(BaseModel):
    list_name: str = Field(..., min_length=2, max_length=120)
    opt_in_type: OptInType = "single"
    is_segment: bool = False
    segment_source_list_ids: list[int] = Field(default_factory=list)
    segment_events: list[SegmentEventType] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_segment_rules(self) -> "BrandListCreate":
        if self.is_segment:
            if not self.segment_source_list_ids:
                raise ValueError("Select at least one source list for a Segment.")
            if not self.segment_events:
                raise ValueError("Choose at least one event (e.g. Opened, Clicked, Unsubscribed, Bounced).")
            self.segment_source_list_ids = list(dict.fromkeys(self.segment_source_list_ids))
            self.segment_events = list(dict.fromkeys(self.segment_events))
        else:
            self.segment_source_list_ids = []
            self.segment_events = []
        return self


class BrandListUpdate(BaseModel):
    list_name: str = Field(..., min_length=2, max_length=120)
    opt_in_type: OptInType = "single"
    subscribe_form_title: str = Field(default="Subscribe to updates", min_length=2, max_length=160)
    subscribe_form_description: str = Field(default="", max_length=500)
    confirmation_redirect_url: str = Field(default="", max_length=500)
    unsubscribe_redirect_url: str = Field(default="", max_length=500)
    send_thank_you_email: bool = True
    thank_you_subject: str = Field(default=DEFAULT_THANK_YOU_SUBJECT, max_length=200)
    thank_you_message: str = Field(default=DEFAULT_THANK_YOU_MESSAGE, max_length=50000)
    double_opt_in_subject: str = Field(default=DEFAULT_DOUBLE_OPT_IN_SUBJECT, max_length=200)
    double_opt_in_message: str = Field(default=DEFAULT_DOUBLE_OPT_IN_MESSAGE, max_length=50000)
    send_unsubscribe_email: bool = True
    goodbye_subject: str = Field(default=DEFAULT_GOODBYE_SUBJECT, max_length=200)
    goodbye_message: str = Field(default=DEFAULT_GOODBYE_MESSAGE, max_length=50000)


class BrandListRead(BaseModel):
    id: int
    brand_id: int
    list_name: str
    opt_in_type: OptInType
    is_segment: bool = False
    segment_source_list_ids: list[int] = Field(default_factory=list)
    segment_events: list[SegmentEventType] = Field(default_factory=list)
    subscribe_form_title: str = "Subscribe to updates"
    subscribe_form_description: str = ""
    confirmation_redirect_url: str = ""
    unsubscribe_redirect_url: str = ""
    send_thank_you_email: bool = True
    thank_you_subject: str = DEFAULT_THANK_YOU_SUBJECT
    thank_you_message: str = DEFAULT_THANK_YOU_MESSAGE
    double_opt_in_subject: str = DEFAULT_DOUBLE_OPT_IN_SUBJECT
    double_opt_in_message: str = DEFAULT_DOUBLE_OPT_IN_MESSAGE
    send_unsubscribe_email: bool = True
    goodbye_subject: str = DEFAULT_GOODBYE_SUBJECT
    goodbye_message: str = DEFAULT_GOODBYE_MESSAGE
    subscribers_count: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BrandListCollectionResponse(BaseModel):
    items: list[BrandListRead]
    total: int


class ListCustomFieldCreate(BaseModel):
    field_name: str = Field(..., min_length=1, max_length=80)
    field_type: CustomFieldType = "text"
    required: bool = False


class ListCustomFieldRead(BaseModel):
    id: int
    list_id: int
    field_name: str
    field_key: str
    field_type: CustomFieldType
    required: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ListAutoresponderCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    trigger_type: AutoresponderTrigger = "on_subscribe"
    delay_hours: int = Field(default=0, ge=0, le=8760)
    subject: str = Field(..., min_length=2, max_length=200)
    body: str = Field(default="", max_length=5000)
    is_active: bool = True


class ListAutoresponderUpdate(BaseModel):
    is_active: bool


class ListAutoresponderRead(BaseModel):
    id: int
    list_id: int
    name: str
    trigger_type: AutoresponderTrigger
    delay_hours: int
    subject: str
    body: str
    is_active: bool
    sent_count: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SegmentCondition(BaseModel):
    field: str = Field(..., min_length=1, max_length=80)
    operator: SegmentOperator = "equals"
    value: str = Field(default="", max_length=200)


class ListSegmentCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    match_type: SegmentMatchType = "all"
    conditions: list[SegmentCondition] = Field(..., min_length=1)


class ListSegmentRead(BaseModel):
    id: int
    list_id: int
    name: str
    match_type: SegmentMatchType
    conditions: list[SegmentCondition]
    matching_count: int = 0
    created_at: datetime


class BulkImportRow(BaseModel):
    name: str = ""
    email: str
    mobile: str = ""
    status: str = "active"
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class BulkImportRequest(BaseModel):
    csv_text: str | None = None
    rows: list[BulkImportRow] | None = None


class BulkImportResponse(BaseModel):
    imported: int
    skipped: int
    errors: list[str]


class BulkDeleteSubscribersRequest(BaseModel):
    subscriber_ids: list[int] = Field(..., min_length=1)


class MassUnsubscribeRequest(BaseModel):
    subscriber_ids: list[int] | None = None
    emails: list[str] | None = None
    unsubscribe_all: bool = False


class MassUnsubscribeResponse(BaseModel):
    updated_count: int


class DailyGrowthPoint(BaseModel):
    date: str
    added: int


class SubscribeFormSubmitRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    mobile: str = Field(default="", max_length=40)
    custom_fields: dict[str, str] = Field(default_factory=dict)


class KpiMetric(BaseModel):
    key: str
    label: str
    value: str
    delta: str
    trend: Literal["up", "down", "neutral"]
    description: str


class TrafficPoint(BaseModel):
    date: str
    requests: int
    errors: int


class DashboardOverviewResponse(BaseModel):
    metrics: list[KpiMetric]
    traffic: list[TrafficPoint]
    recent_activity: list[ActivityLogRead]
    role_breakdown: dict[str, int]


class BrandDashboardResponse(BaseModel):
    brand: BrandRead
    metrics: list[KpiMetric]
    traffic: list[TrafficPoint]
    campaigns: list[BrandCampaignRead]
    subscribers: list[BrandSubscriberRead]
    lists: list[BrandListRead]
    recent_activity: list[ActivityLogRead]


class ListDetailResponse(BaseModel):
    brand: BrandRead
    list: BrandListRead
    status_breakdown: dict[str, int]
    daily_growth: list[DailyGrowthPoint]
    subscribers: list[BrandSubscriberRead]
    custom_fields: list[ListCustomFieldRead]
    autoresponders: list[ListAutoresponderRead]
    segments: list[ListSegmentRead]


class BrandBlocklistCreate(BaseModel):
    entry_type: BlocklistEntryType
    value: str = Field(..., min_length=2, max_length=255)
    reason: str = Field(default="", max_length=255)


class BrandBlocklistEntryRead(BaseModel):
    id: int
    brand_id: int
    entry_type: BlocklistEntryType
    value: str
    reason: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BlocklistCollectionResponse(BaseModel):
    items: list[BrandBlocklistEntryRead]
    total: int
    email_count: int
    domain_count: int


class BlocklistBulkImportRequest(BaseModel):
    entry_type: BlocklistEntryType
    csv_text: str = Field(..., min_length=1, max_length=2_000_000)
    default_reason: str = Field(default="", max_length=255)


class BlocklistBulkImportResponse(BaseModel):
    entry_type: BlocklistEntryType
    imported: int
    duplicates: int
    invalid: int
    errors: list[str]


class BlocklistBulkDeleteRequest(BaseModel):
    entry_ids: list[int] = Field(..., min_length=1)


class AutomationNode(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    type: AutomationNodeType
    label: str = Field(..., min_length=1, max_length=160)
    config: dict[str, Any] = Field(default_factory=dict)


class AutomationEdge(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    source: str = Field(..., min_length=1, max_length=64)
    target: str = Field(..., min_length=1, max_length=64)
    branch: AutomationBranchType = "default"


class AutomationFlowGraph(BaseModel):
    nodes: list[AutomationNode] = Field(default_factory=list)
    edges: list[AutomationEdge] = Field(default_factory=list)


class BrandAutomationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    description: str = Field(default="", max_length=500)
    status: AutomationStatus = "draft"
    trigger_type: AutomationTriggerType = "list_subscribe"
    trigger_list_id: int | None = None
    flow: AutomationFlowGraph | None = None


class BrandAutomationUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    description: str = Field(default="", max_length=500)
    status: AutomationStatus = "draft"
    trigger_type: AutomationTriggerType = "list_subscribe"
    trigger_list_id: int | None = None
    flow: AutomationFlowGraph


class BrandAutomationRead(BaseModel):
    id: int
    brand_id: int
    name: str
    description: str
    status: AutomationStatus
    trigger_type: AutomationTriggerType
    trigger_list_id: int | None
    flow: AutomationFlowGraph
    enrolled_count: int
    completed_count: int
    created_at: datetime
    updated_at: datetime


class BrandAutomationCollectionResponse(BaseModel):
    items: list[BrandAutomationRead]
    total: int
    active_count: int
    total_enrolled: int
    total_completed: int


class AutomationSimulateRequest(BaseModel):
    contact_email: EmailStr = "alex@example.com"
    branch_choices: dict[str, Literal["yes", "no"]] = Field(default_factory=dict)


class AutomationTraceStep(BaseModel):
    node_id: str
    type: AutomationNodeType
    label: str
    branch_taken: AutomationBranchType = "default"
    detail: str


class AutomationSimulateResponse(BaseModel):
    valid: bool
    warnings: list[str]
    steps: list[AutomationTraceStep]
    visited_node_ids: list[str]
    total_delay_hours: float


class SmtpServerBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    provider: SmtpProvider = "amazon_ses"
    host: str = Field(..., min_length=3, max_length=255)
    port: int = Field(default=587, ge=1, le=65535)
    encryption: SmtpEncryption = "tls"
    region: str = Field(default="", max_length=64)
    username: str = Field(default="", max_length=255)
    from_email: str = Field(default="", max_length=255)
    rate_limit_per_hour: int | None = Field(default=None, ge=1, le=10_000_000)
    is_default: bool = False
    is_active: bool = True


class SmtpServerCreate(SmtpServerBase):
    password: str = Field(default="", max_length=512)


class SmtpServerUpdate(SmtpServerBase):
    password: str | None = Field(default=None, max_length=512)


class SmtpServerRead(SmtpServerBase):
    id: int
    has_password: bool
    password_masked: str
    created_at: datetime
    updated_at: datetime


class SmtpServerCollectionResponse(BaseModel):
    items: list[SmtpServerRead]
    total: int
    default_server_id: int | None


class SmtpTestConnectionResponse(BaseModel):
    ok: bool
    server_id: int
    provider: SmtpProvider
    host: str
    port: int
    encryption: SmtpEncryption
    message: str
