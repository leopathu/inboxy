export type UserRole = 'admin' | 'editor' | 'viewer'
export type UserStatus = 'active' | 'invited' | 'suspended'
export type LogStatus = 'success' | 'warning' | 'failed'
export type SendingLimitType = 'no_limit' | 'daily' | 'monthly'
export type CampaignStatus = 'sent' | 'scheduled' | 'draft'
export type SubscriberStatus =
  | 'active'
  | 'unsubscribed'
  | 'unconfirmed'
  | 'bounced'
  | 'spam'
export type OptInType = 'single' | 'double'
export type SegmentEventType =
  | 'opened'
  | 'clicked'
  | 'subscribed'
  | 'unsubscribed'
  | 'bounced'
  | 'spam'
export type CustomFieldType = 'text' | 'number' | 'date' | 'boolean'
export type AutoresponderTrigger = 'on_subscribe' | 'drip_delay'
export type SegmentMatchType = 'all' | 'any'
export type SegmentOperator = 'equals' | 'contains' | 'not_equals'
export type BlocklistEntryType = 'email' | 'domain'
export type AutomationStatus = 'draft' | 'active' | 'paused'
export type AutomationTriggerType =
  | 'list_subscribe'
  | 'custom_field_update'
  | 'link_clicked'
  | 'date_anniversary'
  | 'api_event'
export type AutomationNodeType =
  | 'trigger'
  | 'send_email'
  | 'delay'
  | 'condition'
  | 'list_action'
  | 'exit'
export type AutomationBranchType = 'default' | 'yes' | 'no'

export interface AutomationNode {
  id: string
  type: AutomationNodeType
  label: string
  config: Record<string, unknown>
}

export interface AutomationEdge {
  id: string
  source: string
  target: string
  branch: AutomationBranchType
}

export interface AutomationFlowGraph {
  nodes: AutomationNode[]
  edges: AutomationEdge[]
}

export interface BrandAutomation {
  id: number
  brand_id: number
  name: string
  description: string
  status: AutomationStatus
  trigger_type: AutomationTriggerType
  trigger_list_id: number | null
  flow: AutomationFlowGraph
  enrolled_count: number
  completed_count: number
  created_at: string
  updated_at: string
}

export interface BrandAutomationCollectionResponse {
  items: BrandAutomation[]
  total: number
  active_count: number
  total_enrolled: number
  total_completed: number
}

export interface BrandAutomationCreatePayload {
  name: string
  description: string
  status: AutomationStatus
  trigger_type: AutomationTriggerType
  trigger_list_id: number | null
  flow?: AutomationFlowGraph
}

export interface BrandAutomationUpdatePayload {
  name: string
  description: string
  status: AutomationStatus
  trigger_type: AutomationTriggerType
  trigger_list_id: number | null
  flow: AutomationFlowGraph
}

export interface AutomationTraceStep {
  node_id: string
  type: AutomationNodeType
  label: string
  branch_taken: AutomationBranchType
  detail: string
}

export interface AutomationSimulateResponse {
  valid: boolean
  warnings: string[]
  steps: AutomationTraceStep[]
  visited_node_ids: string[]
  total_delay_hours: number
}

export interface BrandBlocklistEntry {
  id: number
  brand_id: number
  entry_type: BlocklistEntryType
  value: string
  reason: string
  created_at: string
}

export interface BlocklistCollectionResponse {
  items: BrandBlocklistEntry[]
  total: number
  email_count: number
  domain_count: number
}

export interface BlocklistBulkImportResponse {
  entry_type: BlocklistEntryType
  imported: number
  duplicates: number
  invalid: number
  errors: string[]
}

export interface User {
  id: number
  name: string
  email: string
  role: UserRole
  status: UserStatus
  department: string
  last_active: string
  created_at: string
}

export interface UserCreatePayload {
  name: string
  email: string
  role: UserRole
  status: UserStatus
  department: string
}

export interface UserUpdatePayload {
  name?: string
  email?: string
  role?: UserRole
  status?: UserStatus
  department?: string
}

export interface ActivityLog {
  id: number
  actor_name: string
  actor_email: string
  action: string
  target: string
  status: LogStatus
  details: string
  created_at: string
}

export interface WorkspaceSettings {
  id: number
  workspace_name: string
  app_logo: string
  support_email: string
  maintenance_mode: boolean
  require_mfa: boolean
  audit_retention_days: number
  is_installed?: boolean
  updated_at: string
}

export interface WorkspaceSettingsUpdate {
  workspace_name: string
  app_logo: string
  support_email: string
  maintenance_mode: boolean
  require_mfa: boolean
  audit_retention_days: number
}

export type DatabaseEngineType = 'postgresql' | 'mysql' | 'sqlite' | 'custom'

export interface DatabaseConfigPayload {
  db_type: DatabaseEngineType
  use_configured_env_db?: boolean
  sqlite_path: string
  pg_host: string
  pg_port: number
  pg_database: string
  pg_username: string
  pg_password: string
  pg_sslmode: string
  mysql_host?: string
  mysql_port?: number
  mysql_database?: string
  mysql_username?: string
  mysql_password?: string
  custom_url: string
}

export interface InstallStatusResponse {
  installed: boolean
  app_name: string
  app_logo: string
  current_database_dialect: string
  sqlite_default_path: string
  env_database_configured?: boolean
  masked_database_url?: string
  default_db_config?: {
    db_type?: DatabaseEngineType
    sqlite_path?: string
    pg_host?: string
    pg_port?: number
    pg_database?: string
    pg_username?: string
    mysql_host?: string
    mysql_port?: number
    mysql_database?: string
    mysql_username?: string
  }
}

export interface InstallTestDatabaseResponse {
  ok: boolean
  dialect: string
  masked_url: string
  message: string
}

export interface InstallCompletePayload {
  app_name: string
  app_logo: string
  company: string
  support_email: string
  timezone: string
  require_mfa: boolean
  seed_demo_data: boolean
  admin_name: string
  admin_email: string
  admin_password: string
  database: DatabaseConfigPayload
}

export interface InstallCompleteResponse {
  installed: boolean
  app_name: string
  app_logo: string
  masked_database_url: string
  access_token: string
  token_type: 'bearer'
  user: AuthUser
}

export interface SystemSettings {
  id: number
  company: string
  name: string
  email: string
  has_password: boolean
  timezone: string
  api_key: string
  updated_at: string
}

export interface SystemSettingsUpdate {
  company: string
  name: string
  email: string
  password?: string
  timezone: string
  api_key?: string
}

export type AbWinnerMetric = 'open_rate' | 'click_rate'
export type AbWinnerVariant = '' | 'A' | 'B'

export interface Brand {
  id: number
  brand_name: string
  from_name: string
  from_email: string
  reply_to_email: string
  brand_logo: string
  sending_limit_type: SendingLimitType
  sending_limit: number | null
  reset_day_of_month: number | null
  smtp_server_id: number | null
  ai_provider_id?: number | null
  admin_user_id: number
  admin_email: string
  created_at: string
  updated_at: string
}

export interface BrandCreatePayload {
  brand_name: string
  from_name: string
  from_email: string
  reply_to_email: string
  brand_logo: string
  sending_limit_type: SendingLimitType
  sending_limit: number | null
  reset_day_of_month: number | null
  smtp_server_id?: number | null
  ai_provider_id?: number | null
  admin_email: string
  admin_password: string
}

export interface BrandUpdatePayload {
  brand_name: string
  from_name: string
  from_email: string
  reply_to_email: string
  brand_logo: string
  sending_limit_type: SendingLimitType
  sending_limit: number | null
  reset_day_of_month: number | null
  smtp_server_id?: number | null
  ai_provider_id?: number | null
}

export interface CampaignAttachment {
  name: string
  size: number
  type: string
}

export interface BrandCampaign {
  id: number
  brand_id: number
  subject: string
  from_name: string
  from_email: string
  reply_to_email: string
  query_string: string
  attachments: CampaignAttachment[]
  track_opens: boolean
  track_clicks: boolean
  save_as_template: boolean
  check_broken_links: boolean
  body_html: string
  plain_text: string
  is_ab_test?: boolean
  ab_variant_b_subject?: string
  ab_variant_b_body_html?: string
  ab_sample_percent?: number
  ab_winner_metric?: AbWinnerMetric
  ab_winner_variant?: AbWinnerVariant
  ab_wait_hours?: number
  ab_auto_pick_winner?: boolean
  blocks_json?: string
  timezone_send_local?: boolean
  list_ids: number[]
  scheduled_at: string
  status: CampaignStatus
  recipients_count: number
  open_rate: string
  click_rate: string
  created_at: string
}

export interface BrandCampaignCreatePayload {
  subject: string
  from_name: string
  from_email: string
  reply_to_email: string
  query_string: string
  attachments: CampaignAttachment[]
  track_opens: boolean
  track_clicks: boolean
  save_as_template: boolean
  check_broken_links: boolean
  body_html: string
  plain_text: string
  is_ab_test?: boolean
  ab_variant_b_subject?: string
  ab_variant_b_body_html?: string
  ab_sample_percent?: number
  ab_winner_metric?: AbWinnerMetric
  ab_wait_hours?: number
  ab_auto_pick_winner?: boolean
  blocks_json?: string
  timezone_send_local?: boolean
  list_ids: number[]
  scheduled_at: string
  status: CampaignStatus
  recipients_count: number
}

export interface BrandTemplate {
  id: number
  brand_id: number
  name: string
  subject: string
  body_html: string
  blocks_json?: string
  created_at: string
}

export interface BrandTemplatePayload {
  name: string
  subject: string
  body_html: string
  blocks_json?: string
}

export interface TrackedLinkStat {
  destination_url: string
  total_clicks: number
  unique_clicks: number
}

export interface AbVariantStat {
  variant: 'A' | 'B'
  subject: string
  sent_count: number
  unique_opens: number
  unique_clicks: number
  open_rate_pct: number
  click_rate_pct: number
}

export interface CampaignRecipientLog {
  id: number
  recipient_email: string
  variant: string
  status: string
  opened_at: string | null
  clicked_at: string | null
  sent_at: string | null
  last_error: string
}

export interface CampaignReport {
  campaign: BrandCampaign
  total_jobs: number
  sent_count: number
  queued_count: number
  failed_count: number
  delivery_rate_pct: number
  unique_opens: number
  total_opens: number
  open_rate_pct: number
  unique_clicks: number
  total_clicks: number
  click_rate_pct: number
  bounced_count: number
  unsubscribed_count: number
  spam_count: number
  unopened_count: number
  top_links: TrackedLinkStat[]
  ab_variants: AbVariantStat[]
  recent_logs: CampaignRecipientLog[]
}

export interface ResendUnopenedResponse {
  campaign_id: number
  queued_count: number
  message: string
}

export interface CampaignAbPickWinnerResponse {
  campaign_id: number
  winner_variant: 'A' | 'B'
  queued_remaining: number
  message: string
}

export interface DnsRecordCheck {
  record_type: 'SPF' | 'DKIM' | 'DMARC'
  hostname: string
  expected_value: string
  found_values: string[]
  status: 'verified' | 'warning' | 'missing' | 'offline'
  detail: string
}

export interface BrandDomainDnsResponse {
  brand_id: number
  domain: string
  checked_at: string
  resolver_available: boolean
  overall_status: 'verified' | 'partial' | 'unverified' | 'offline'
  records: DnsRecordCheck[]
}

export interface PublicSubscribeForm {
  brand_id: number
  brand_name: string
  brand_slug: string
  brand_logo: string
  list_id: number
  list_name: string
  opt_in_type: OptInType
  subscribe_form_title: string
  subscribe_form_description: string
  custom_fields: ListCustomField[]
}

export interface BrandCustomFieldRef {
  list_id: number
  list_name: string
  field_name: string
  field_key: string
  tag: string
}

export interface CampaignTestSendResponse {
  sent_to: string[]
  preview_subject: string
  message: string
}

export interface BrandSubscriber {
  id: number
  brand_id: number
  list_id: number | null
  name: string
  email: string
  mobile: string
  list_name: string
  status: SubscriberStatus
  custom_fields: Record<string, string>
  subscribed_at: string
}

export interface BrandSubscriberCreatePayload {
  name: string
  email: string
  mobile: string
  list_name: string
  list_id?: number | null
  status: SubscriberStatus
  custom_fields?: Record<string, string>
}

export interface BrandList {
  id: number
  brand_id: number
  list_name: string
  opt_in_type: OptInType
  is_segment: boolean
  segment_source_list_ids: number[]
  segment_events: SegmentEventType[]
  subscribe_form_title: string
  subscribe_form_description: string
  confirmation_redirect_url: string
  unsubscribe_redirect_url: string
  send_thank_you_email: boolean
  thank_you_subject: string
  thank_you_message: string
  double_opt_in_subject: string
  double_opt_in_message: string
  send_unsubscribe_email: boolean
  goodbye_subject: string
  goodbye_message: string
  subscribers_count: number
  created_at: string
  updated_at: string
}

export interface BrandListCreatePayload {
  list_name: string
  opt_in_type: OptInType
  is_segment?: boolean
  segment_source_list_ids?: number[]
  segment_events?: SegmentEventType[]
}

export interface BrandListUpdatePayload {
  list_name: string
  opt_in_type: OptInType
  subscribe_form_title: string
  subscribe_form_description: string
  confirmation_redirect_url: string
  unsubscribe_redirect_url: string
  send_thank_you_email: boolean
  thank_you_subject: string
  thank_you_message: string
  double_opt_in_subject: string
  double_opt_in_message: string
  send_unsubscribe_email: boolean
  goodbye_subject: string
  goodbye_message: string
}

export interface ListCustomField {
  id: number
  list_id: number
  field_name: string
  field_key: string
  field_type: CustomFieldType
  required: boolean
  created_at: string
}

export interface ListCustomFieldCreatePayload {
  field_name: string
  field_type: CustomFieldType
  required: boolean
}

export interface ListAutoresponder {
  id: number
  list_id: number
  name: string
  trigger_type: AutoresponderTrigger
  delay_hours: number
  subject: string
  body: string
  is_active: boolean
  sent_count: number
  created_at: string
}

export interface ListAutoresponderCreatePayload {
  name: string
  trigger_type: AutoresponderTrigger
  delay_hours: number
  subject: string
  body: string
  is_active: boolean
}

export interface SegmentCondition {
  field: string
  operator: SegmentOperator
  value: string
}

export interface ListSegment {
  id: number
  list_id: number
  name: string
  match_type: SegmentMatchType
  conditions: SegmentCondition[]
  matching_count: number
  created_at: string
}

export interface ListSegmentCreatePayload {
  name: string
  match_type: SegmentMatchType
  conditions: SegmentCondition[]
}

export interface DailyGrowthPoint {
  date: string
  added: number
}

export interface BulkImportResponse {
  imported: number
  skipped: number
  errors: string[]
}

export interface MassUnsubscribeResponse {
  updated_count: number
}

export interface ListDetailResponse {
  brand: Brand
  list: BrandList
  status_breakdown: Record<SubscriberStatus, number>
  daily_growth: DailyGrowthPoint[]
  subscribers: BrandSubscriber[]
  custom_fields: ListCustomField[]
  autoresponders: ListAutoresponder[]
  segments: ListSegment[]
}

export interface BrandDashboardResponse {
  brand: Brand
  metrics: KpiMetric[]
  traffic: TrafficPoint[]
  campaigns: BrandCampaign[]
  subscribers: BrandSubscriber[]
  lists: BrandList[]
  recent_activity: ActivityLog[]
}

export interface KpiMetric {
  key: string
  label: string
  value: string
  delta: string
  trend: 'up' | 'down' | 'neutral'
  description: string
}

export interface TrafficPoint {
  date: string
  requests: number
  errors: number
}

export interface DashboardOverview {
  metrics: KpiMetric[]
  traffic: TrafficPoint[]
  recent_activity: ActivityLog[]
  role_breakdown: Record<string, number>
}

export type SmtpProvider =
  | 'amazon_ses'
  | 'sendgrid'
  | 'mailgun'
  | 'postmark'
  | 'brevo'
  | 'resend'
  | 'mailjet'
  | 'custom'

export type SmtpEncryption = 'tls' | 'ssl' | 'none'

export interface SmtpServer {
  id: number
  name: string
  provider: SmtpProvider
  host: string
  port: number
  encryption: SmtpEncryption
  region: string
  username: string
  from_email: string
  rate_limit_per_hour: number | null
  is_default: boolean
  is_active: boolean
  has_password: boolean
  password_masked: string
  created_at: string
  updated_at: string
}

export interface SmtpServerCreatePayload {
  name: string
  provider: SmtpProvider
  host: string
  port: number
  encryption: SmtpEncryption
  region: string
  username: string
  password?: string
  from_email: string
  rate_limit_per_hour: number | null
  is_default: boolean
  is_active: boolean
}

export interface SmtpServerCollectionResponse {
  items: SmtpServer[]
  total: number
  default_server_id: number | null
}

export interface SmtpTestConnectionResponse {
  ok: boolean
  server_id: number
  provider: SmtpProvider
  host: string
  port: number
  encryption: SmtpEncryption
  message: string
}

export interface AuthUser {
  kind: 'user' | 'api_key'
  user_id: number | null
  email: string
  name: string
  role: UserRole
  assigned_brand_id: number | null
  totp_enabled?: boolean
}

export interface LoginResponse {
  access_token: string
  token_type: 'bearer'
  user: AuthUser
  mfa_required?: boolean
  mfa_token?: string
}

export interface MfaSetupResponse {
  secret: string
  otpauth_uri: string
  enabled: boolean
}

export type AiProviderType =
  | 'openai'
  | 'anthropic'
  | 'aws_bedrock'
  | 'azure_foundry'
  | 'gemini'
  | 'custom'

export interface AiProviderPreset {
  label: string
  default_model: string
  base_url: string
  region: string
  api_version: string
  models: string[]
}

export interface AiProvider {
  id: number
  name: string
  provider: AiProviderType
  model_id: string
  base_url: string
  region: string
  deployment_name: string
  api_version: string
  access_key_id: string
  temperature: number
  max_tokens: number
  is_default: boolean
  is_active: boolean
  has_api_key: boolean
  api_key_masked: string
  has_extra_secret: boolean
  created_at: string
  updated_at: string
}

export interface AiProviderCreatePayload {
  name: string
  provider: AiProviderType
  model_id: string
  base_url?: string
  region?: string
  deployment_name?: string
  api_version?: string
  access_key_id?: string
  api_key?: string
  extra_secret?: string
  temperature?: number
  max_tokens?: number
  is_default?: boolean
  is_active?: boolean
}

export interface AiProviderCollectionResponse {
  items: AiProvider[]
  total: number
  default_provider_id: number | null
}

export interface AiProviderTestResponse {
  ok: boolean
  provider_id: number
  provider: AiProviderType
  model_id: string
  message: string
}

export interface AiPendingAction {
  tool: string
  arguments: Record<string, unknown>
  brand_id?: number | null
  summary: string
}

export interface AiMessage {
  id: number
  conversation_id: number
  role: 'user' | 'assistant' | 'system' | string
  content: string
  tool_calls: Array<Record<string, unknown>>
  pending_action: AiPendingAction | null
  action_status: '' | 'pending' | 'executed' | 'cancelled' | string
  created_at: string
}

export interface AiConversation {
  id: number
  user_email: string
  brand_id: number | null
  title: string
  created_at: string
  updated_at: string
}

export interface AiConversationDetail {
  conversation: AiConversation
  messages: AiMessage[]
}

export interface AiChatResponse {
  conversation: AiConversation
  user_message: AiMessage
  assistant_message: AiMessage
}

export type AiGenerateAction =
  | 'draft_campaign'
  | 'suggest_ab_subjects'
  | 'rewrite_tone'
  | 'generate_template'

export interface AiGenerateEmailPayload {
  brand_id: number
  action: AiGenerateAction
  prompt?: string
  current_subject?: string
  current_body?: string
}

export interface AiGenerateEmailResponse {
  subject: string
  ab_variant_b_subject: string
  body_html: string
  suggestions: string[]
  provider_used: string
}

export interface BrandSendingDomain {
  id: number
  brand_id: number
  domain: string
  dkim_selector: string
  dkim_dns_txt: string
  tracking_domain: string
  dkim_verified: boolean
  tracking_verified: boolean
  created_at: string
  updated_at: string
}

export interface BrandSendingDomainPayload {
  domain: string
  dkim_selector: string
  tracking_domain: string
}

export interface BrandWebhookEndpoint {
  id: number
  brand_id: number
  url: string
  description: string
  events: string[]
  signing_secret_masked: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface BrandWebhookCreatePayload {
  url: string
  description: string
  events: string[]
  is_active: boolean
}

export interface WebhookDeliveryLog {
  id: number
  endpoint_id: number
  event_type: string
  response_status: number | null
  response_body: string
  attempts: number
  status: string
  created_at: string
}

export interface TransactionalSendPayload {
  brand_id: number
  to: string
  subject?: string
  template_id?: number | null
  variables?: Record<string, string>
  body_html?: string
  idempotency_key?: string
}

export interface TransactionalSendResponse {
  job_id: number
  send_uuid: string
  recipient_email: string
  status: string
  deduplicated: boolean
}

export interface TransactionalJob {
  id: number
  send_uuid: string
  recipient_email: string
  subject: string
  status: string
  attempts: number
  last_error: string
  opened_at: string | null
  clicked_at: string | null
  sent_at: string | null
  created_at: string
}

export interface SubscriberGdprExport {
  exported_at: string
  subscriber: BrandSubscriber
  delivery_history: Array<{
    send_uuid: string
    subject: string
    status: string
    sent_at: string | null
    opened_at: string | null
    clicked_at: string | null
  }>
}

export interface WorkerTickResponse {
  scheduled_campaigns_started: number
  automations_advanced: number
  jobs_attempted: number
  jobs_sent: number
  jobs_requeued: number
  jobs_failed: number
}

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'
const TOKEN_STORAGE_KEY = 'inboxy_access_token'

let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

export function getStoredAccessToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setStoredAccessToken(token: string | null) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota issues
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredAccessToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  }
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`
  }

  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers,
  })

  if (!response.ok) {
    if (
      response.status === 401 &&
      path !== '/auth/login' &&
      path !== '/auth/me' &&
      unauthorizedHandler
    ) {
      setStoredAccessToken(null)
      unauthorizedHandler()
    }
    let detail = `Request failed (${response.status})`
    try {
      const data = (await response.json()) as { detail?: string }
      if (data.detail) detail = data.detail
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(detail)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export const adminApi = {
  getHealth: () => request<{ status: string; service: string; version: string }>('/health'),
  getInstallStatus: () => request<InstallStatusResponse>('/install/status'),
  testInstallDatabase: (payload: DatabaseConfigPayload) =>
    request<InstallTestDatabaseResponse>('/install/test-database', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  completeInstall: async (payload: InstallCompletePayload) => {
    const res = await request<InstallCompleteResponse>('/install/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    setStoredAccessToken(res.access_token)
    return res
  },
  login: async (email: string, password: string) => {
    const res = await request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    setStoredAccessToken(res.access_token)
    return res
  },
  logout: async () => {
    try {
      await request<{ ok: boolean }>('/auth/logout', { method: 'POST' })
    } finally {
      setStoredAccessToken(null)
    }
  },
  getMe: () => request<AuthUser>('/auth/me'),
  getOverview: () => request<DashboardOverview>('/dashboard/overview'),
  listUsers: (params?: { search?: string; role?: string; status?: string }) => {
    const query = new URLSearchParams()
    if (params?.search) query.set('search', params.search)
    if (params?.role && params.role !== 'all') query.set('role', params.role)
    if (params?.status && params.status !== 'all') query.set('status', params.status)
    const qs = query.toString()
    return request<{ items: User[]; total: number }>(`/users${qs ? `?${qs}` : ''}`)
  },
  createUser: (payload: UserCreatePayload) =>
    request<User>('/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id: number, payload: UserUpdatePayload) =>
    request<User>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteUser: (id: number) => request<void>(`/users/${id}`, { method: 'DELETE' }),
  listActivity: (params?: { search?: string; status?: string }) => {
    const query = new URLSearchParams()
    if (params?.search) query.set('search', params.search)
    if (params?.status && params.status !== 'all') query.set('status', params.status)
    const qs = query.toString()
    return request<{ items: ActivityLog[]; total: number }>(`/activity${qs ? `?${qs}` : ''}`)
  },
  getSettings: () => request<WorkspaceSettings>('/settings'),
  updateSettings: (payload: WorkspaceSettingsUpdate) =>
    request<WorkspaceSettings>('/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  getSystemSettings: () => request<SystemSettings>('/system-settings'),
  updateSystemSettings: (payload: SystemSettingsUpdate) =>
    request<SystemSettings>('/system-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  rotateSystemApiKey: () =>
    request<SystemSettings>('/system-settings/rotate-api-key', {
      method: 'POST',
    }),
  listBrands: (params?: { search?: string }) => {
    const query = new URLSearchParams()
    if (params?.search) query.set('search', params.search)
    const qs = query.toString()
    return request<{ items: Brand[]; total: number }>(`/brands${qs ? `?${qs}` : ''}`)
  },
  createBrand: (payload: BrandCreatePayload) =>
    request<Brand>('/brands', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteBrand: (id: number) =>
    request<void>(`/brands/${id}`, {
      method: 'DELETE',
    }),
  getBrand: (id: number) => request<Brand>(`/brands/${id}`),
  getBrandDashboard: (id: number) =>
    request<BrandDashboardResponse>(`/brands/${id}/dashboard`),
  updateBrand: (id: number, payload: BrandUpdatePayload) =>
    request<Brand>(`/brands/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  createBrandCampaign: (id: number, payload: BrandCampaignCreatePayload) =>
    request<BrandCampaign>(`/brands/${id}/campaigns`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBrandCampaign: (
    id: number,
    campaignId: number,
    payload: BrandCampaignCreatePayload
  ) =>
    request<BrandCampaign>(`/brands/${id}/campaigns/${campaignId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  testSendBrandCampaign: (
    id: number,
    campaignId: number,
    testEmails: string[]
  ) =>
    request<CampaignTestSendResponse>(
      `/brands/${id}/campaigns/${campaignId}/test-send`,
      {
        method: 'POST',
        body: JSON.stringify({ test_emails: testEmails }),
      }
    ),
  listBrandCustomFields: (id: number) =>
    request<BrandCustomFieldRef[]>(`/brands/${id}/custom-fields`),
  createBrandSubscriber: (id: number, payload: BrandSubscriberCreatePayload) =>
    request<BrandSubscriber>(`/brands/${id}/subscribers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listBrandLists: (id: number, params?: { search?: string }) => {
    const query = new URLSearchParams()
    if (params?.search) query.set('search', params.search)
    const qs = query.toString()
    return request<{ items: BrandList[]; total: number }>(
      `/brands/${id}/lists${qs ? `?${qs}` : ''}`
    )
  },
  createBrandList: (id: number, payload: BrandListCreatePayload) =>
    request<BrandList>(`/brands/${id}/lists`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  syncBrandSegmentList: (id: number, listId: number) =>
    request<BrandList>(`/brands/${id}/lists/${listId}/sync-segment`, {
      method: 'POST',
    }),
  deleteBrandList: (id: number, listId: number) =>
    request<void>(`/brands/${id}/lists/${listId}`, {
      method: 'DELETE',
    }),
  getListDetail: (
    brandId: number,
    listId: number,
    params?: { status?: string; search?: string }
  ) => {
    const query = new URLSearchParams()
    if (params?.status && params.status !== 'all') query.set('status', params.status)
    if (params?.search) query.set('search', params.search)
    const qs = query.toString()
    return request<ListDetailResponse>(
      `/brands/${brandId}/lists/${listId}${qs ? `?${qs}` : ''}`
    )
  },
  updateListSettings: (
    brandId: number,
    listId: number,
    payload: BrandListUpdatePayload
  ) =>
    request<BrandList>(`/brands/${brandId}/lists/${listId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  addListSubscriber: (
    brandId: number,
    listId: number,
    payload: Omit<BrandSubscriberCreatePayload, 'list_name' | 'list_id'>
  ) =>
    request<BrandSubscriber>(`/brands/${brandId}/lists/${listId}/subscribers`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, list_name: 'list', list_id: listId }),
    }),
  bulkImportListSubscribers: (
    brandId: number,
    listId: number,
    payload: { csv_text?: string }
  ) =>
    request<BulkImportResponse>(
      `/brands/${brandId}/lists/${listId}/subscribers/bulk-import`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  bulkDeleteListSubscribers: (
    brandId: number,
    listId: number,
    subscriberIds: number[]
  ) =>
    request<{ deleted_count: number }>(
      `/brands/${brandId}/lists/${listId}/subscribers/bulk-delete`,
      { method: 'POST', body: JSON.stringify({ subscriber_ids: subscriberIds }) }
    ),
  massUnsubscribeListSubscribers: (
    brandId: number,
    listId: number,
    payload: {
      subscriber_ids?: number[]
      emails?: string[]
      unsubscribe_all?: boolean
    }
  ) =>
    request<MassUnsubscribeResponse>(
      `/brands/${brandId}/lists/${listId}/subscribers/mass-unsubscribe`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  getListExportUrl: (
    brandId: number,
    listId: number,
    params?: { status?: string; search?: string }
  ) => {
    const query = new URLSearchParams()
    if (params?.status && params.status !== 'all') {
      query.set('status', params.status)
    }
    if (params?.search?.trim()) {
      query.set('search', params.search.trim())
    }
    const qs = query.toString()
    return `${API_BASE}/brands/${brandId}/lists/${listId}/subscribers/export${qs ? `?${qs}` : ''}`
  },
  submitListSubscribeForm: (
    brandId: number,
    listId: number,
    payload: {
      name: string
      email: string
      mobile: string
      custom_fields: Record<string, string>
      website_hp?: string
      captcha_answer?: string
      captcha_expected?: string
    }
  ) =>
    request<BrandSubscriber>(`/brands/${brandId}/lists/${listId}/subscribe`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPublicSubscribeForm: (listId: number) =>
    request<PublicSubscribeForm>(`/public/subscribe-form/${listId}`),
  createListCustomField: (
    brandId: number,
    listId: number,
    payload: ListCustomFieldCreatePayload
  ) =>
    request<ListCustomField>(`/brands/${brandId}/lists/${listId}/custom-fields`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteListCustomField: (brandId: number, listId: number, fieldId: number) =>
    request<void>(`/brands/${brandId}/lists/${listId}/custom-fields/${fieldId}`, {
      method: 'DELETE',
    }),
  createListAutoresponder: (
    brandId: number,
    listId: number,
    payload: ListAutoresponderCreatePayload
  ) =>
    request<ListAutoresponder>(
      `/brands/${brandId}/lists/${listId}/autoresponders`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  updateListAutoresponder: (
    brandId: number,
    listId: number,
    responderId: number,
    isActive: boolean
  ) =>
    request<ListAutoresponder>(
      `/brands/${brandId}/lists/${listId}/autoresponders/${responderId}`,
      { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) }
    ),
  deleteListAutoresponder: (
    brandId: number,
    listId: number,
    responderId: number
  ) =>
    request<void>(
      `/brands/${brandId}/lists/${listId}/autoresponders/${responderId}`,
      { method: 'DELETE' }
    ),
  createListSegment: (
    brandId: number,
    listId: number,
    payload: ListSegmentCreatePayload
  ) =>
    request<ListSegment>(`/brands/${brandId}/lists/${listId}/segments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteListSegment: (brandId: number, listId: number, segmentId: number) =>
    request<void>(`/brands/${brandId}/lists/${listId}/segments/${segmentId}`, {
      method: 'DELETE',
    }),
  listBrandBlocklist: (
    brandId: number,
    params?: { entry_type?: 'all' | BlocklistEntryType; search?: string }
  ) => {
    const query = new URLSearchParams()
    if (params?.entry_type && params.entry_type !== 'all') {
      query.set('entry_type', params.entry_type)
    }
    if (params?.search?.trim()) {
      query.set('search', params.search.trim())
    }
    const qs = query.toString()
    return request<BlocklistCollectionResponse>(
      `/brands/${brandId}/blocklist${qs ? `?${qs}` : ''}`
    )
  },
  createBrandBlocklistEntry: (
    brandId: number,
    payload: { entry_type: BlocklistEntryType; value: string; reason: string }
  ) =>
    request<BrandBlocklistEntry>(`/brands/${brandId}/blocklist`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkImportBrandBlocklist: (
    brandId: number,
    payload: {
      entry_type: BlocklistEntryType
      csv_text: string
      default_reason: string
    }
  ) =>
    request<BlocklistBulkImportResponse>(
      `/brands/${brandId}/blocklist/bulk-import`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  bulkDeleteBrandBlocklist: (brandId: number, entryIds: number[]) =>
    request<{ deleted_count: number }>(
      `/brands/${brandId}/blocklist/bulk-delete`,
      {
        method: 'POST',
        body: JSON.stringify({ entry_ids: entryIds }),
      }
    ),
  deleteBrandBlocklistEntry: (brandId: number, entryId: number) =>
    request<void>(`/brands/${brandId}/blocklist/${entryId}`, {
      method: 'DELETE',
    }),
  getBrandBlocklistExportUrl: (
    brandId: number,
    params?: { entry_type?: 'all' | BlocklistEntryType; search?: string }
  ) => {
    const query = new URLSearchParams()
    if (params?.entry_type && params.entry_type !== 'all') {
      query.set('entry_type', params.entry_type)
    }
    if (params?.search?.trim()) {
      query.set('search', params.search.trim())
    }
    const qs = query.toString()
    return `${API_BASE}/brands/${brandId}/blocklist/export${qs ? `?${qs}` : ''}`
  },
  listBrandAutomations: (
    brandId: number,
    params?: { status?: 'all' | AutomationStatus; search?: string }
  ) => {
    const query = new URLSearchParams()
    if (params?.status && params.status !== 'all') {
      query.set('status', params.status)
    }
    if (params?.search?.trim()) {
      query.set('search', params.search.trim())
    }
    const qs = query.toString()
    return request<BrandAutomationCollectionResponse>(
      `/brands/${brandId}/automations${qs ? `?${qs}` : ''}`
    )
  },
  createBrandAutomation: (
    brandId: number,
    payload: BrandAutomationCreatePayload
  ) =>
    request<BrandAutomation>(`/brands/${brandId}/automations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getBrandAutomation: (brandId: number, automationId: number) =>
    request<BrandAutomation>(`/brands/${brandId}/automations/${automationId}`),
  updateBrandAutomation: (
    brandId: number,
    automationId: number,
    payload: BrandAutomationUpdatePayload
  ) =>
    request<BrandAutomation>(
      `/brands/${brandId}/automations/${automationId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),
  duplicateBrandAutomation: (brandId: number, automationId: number) =>
    request<BrandAutomation>(
      `/brands/${brandId}/automations/${automationId}/duplicate`,
      { method: 'POST' }
    ),
  deleteBrandAutomation: (brandId: number, automationId: number) =>
    request<void>(`/brands/${brandId}/automations/${automationId}`, {
      method: 'DELETE',
    }),
  simulateBrandAutomation: (
    brandId: number,
    automationId: number,
    payload: {
      contact_email: string
      branch_choices: Record<string, 'yes' | 'no'>
    }
  ) =>
    request<AutomationSimulateResponse>(
      `/brands/${brandId}/automations/${automationId}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  listSmtpServers: () =>
    request<SmtpServerCollectionResponse>('/system-settings/smtp-servers'),
  createSmtpServer: (payload: SmtpServerCreatePayload) =>
    request<SmtpServer>('/system-settings/smtp-servers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSmtpServer: (serverId: number, payload: SmtpServerCreatePayload) =>
    request<SmtpServer>(`/system-settings/smtp-servers/${serverId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  setDefaultSmtpServer: (serverId: number) =>
    request<SmtpServer>(
      `/system-settings/smtp-servers/${serverId}/set-default`,
      { method: 'POST' }
    ),
  testSmtpServer: (serverId: number) =>
    request<SmtpTestConnectionResponse>(
      `/system-settings/smtp-servers/${serverId}/test`,
      { method: 'POST' }
    ),
  deleteSmtpServer: (serverId: number) =>
    request<void>(`/system-settings/smtp-servers/${serverId}`, {
      method: 'DELETE',
    }),
  runWorkerTick: () =>
    request<WorkerTickResponse>('/system-settings/worker/run-tick', {
      method: 'POST',
    }),
  dispatchBrandCampaign: (brandId: number, campaignId: number) =>
    request<WorkerTickResponse>(
      `/brands/${brandId}/campaigns/${campaignId}/dispatch`,
      { method: 'POST' }
    ),
  listBrandTemplates: (brandId: number, search?: string) => {
    const query = new URLSearchParams()
    if (search?.trim()) {
      query.set('search', search.trim())
    }
    const qs = query.toString()
    return request<{ items: BrandTemplate[]; total: number }>(
      `/brands/${brandId}/templates${qs ? `?${qs}` : ''}`
    )
  },
  createBrandTemplate: (brandId: number, payload: BrandTemplatePayload) =>
    request<BrandTemplate>(`/brands/${brandId}/templates`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBrandTemplate: (
    brandId: number,
    templateId: number,
    payload: BrandTemplatePayload
  ) =>
    request<BrandTemplate>(`/brands/${brandId}/templates/${templateId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  duplicateBrandTemplate: (brandId: number, templateId: number) =>
    request<BrandTemplate>(
      `/brands/${brandId}/templates/${templateId}/duplicate`,
      { method: 'POST' }
    ),
  deleteBrandTemplate: (brandId: number, templateId: number) =>
    request<void>(`/brands/${brandId}/templates/${templateId}`, {
      method: 'DELETE',
    }),
  getCampaignReport: (brandId: number, campaignId: number) =>
    request<CampaignReport>(`/brands/${brandId}/campaigns/${campaignId}/report`),
  resendCampaignToUnopened: (brandId: number, campaignId: number) =>
    request<ResendUnopenedResponse>(
      `/brands/${brandId}/campaigns/${campaignId}/resend-unopened`,
      { method: 'POST' }
    ),
  pickCampaignAbWinner: (
    brandId: number,
    campaignId: number,
    winner_variant: 'A' | 'B'
  ) =>
    request<CampaignAbPickWinnerResponse>(
      `/brands/${brandId}/campaigns/${campaignId}/ab-winner`,
      {
        method: 'POST',
        body: JSON.stringify({ winner_variant }),
      }
    ),
  checkBrandDomainDns: (brandId: number, dkimSelector = 'inboxy') =>
    request<BrandDomainDnsResponse>(
      `/brands/${brandId}/domain-dns-check?dkim_selector=${encodeURIComponent(dkimSelector)}`
    ),
  verifyLoginMfa: (mfa_token: string, code: string) =>
    request<LoginResponse>('/auth/login/mfa', {
      method: 'POST',
      body: JSON.stringify({ mfa_token, code }),
    }),
  setupMfa: () =>
    request<MfaSetupResponse>('/auth/mfa/setup', { method: 'POST' }),
  enableMfa: (code: string) =>
    request<MfaSetupResponse>('/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  disableMfa: (code: string) =>
    request<MfaSetupResponse>('/auth/mfa/disable', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  getAiProviderPresets: () =>
    request<Record<string, AiProviderPreset>>('/system-settings/ai-providers/presets'),
  listAiProviders: () =>
    request<AiProviderCollectionResponse>('/system-settings/ai-providers'),
  createAiProvider: (payload: AiProviderCreatePayload) =>
    request<AiProvider>('/system-settings/ai-providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAiProvider: (providerId: number, payload: AiProviderCreatePayload) =>
    request<AiProvider>(`/system-settings/ai-providers/${providerId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  setDefaultAiProvider: (providerId: number) =>
    request<AiProvider>(`/system-settings/ai-providers/${providerId}/set-default`, {
      method: 'POST',
    }),
  testAiProvider: (providerId: number) =>
    request<AiProviderTestResponse>(`/system-settings/ai-providers/${providerId}/test`, {
      method: 'POST',
    }),
  deleteAiProvider: (providerId: number) =>
    request<void>(`/system-settings/ai-providers/${providerId}`, {
      method: 'DELETE',
    }),
  listAiConversations: () =>
    request<AiConversation[]>('/ai/conversations'),
  getAiConversation: (conversationId: number) =>
    request<AiConversationDetail>(`/ai/conversations/${conversationId}`),
  deleteAiConversation: (conversationId: number) =>
    request<void>(`/ai/conversations/${conversationId}`, {
      method: 'DELETE',
    }),
  sendAiChat: (payload: {
    conversation_id?: number | null
    brand_id?: number | null
    message: string
    auto_approve?: boolean
  }) =>
    request<AiChatResponse>('/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirmAiAction: (conversationId: number, messageId: number) =>
    request<AiMessage>(
      `/ai/conversations/${conversationId}/messages/${messageId}/confirm`,
      { method: 'POST' }
    ),
  cancelAiAction: (conversationId: number, messageId: number) =>
    request<AiMessage>(
      `/ai/conversations/${conversationId}/messages/${messageId}/cancel`,
      { method: 'POST' }
    ),
  generateAiEmail: (payload: AiGenerateEmailPayload) =>
    request<AiGenerateEmailResponse>('/ai/generate-email', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listBrandDomains: (brandId: number) =>
    request<BrandSendingDomain[]>(`/brands/${brandId}/domains`),
  upsertBrandDomain: (brandId: number, payload: BrandSendingDomainPayload) =>
    request<BrandSendingDomain>(`/brands/${brandId}/domains`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  rotateBrandDkim: (brandId: number, domainId: number) =>
    request<BrandSendingDomain>(
      `/brands/${brandId}/domains/${domainId}/rotate-dkim`,
      { method: 'POST' }
    ),
  deleteBrandDomain: (brandId: number, domainId: number) =>
    request<void>(`/brands/${brandId}/domains/${domainId}`, {
      method: 'DELETE',
    }),
  listBrandWebhooks: (brandId: number) =>
    request<BrandWebhookEndpoint[]>(`/brands/${brandId}/webhooks`),
  createBrandWebhook: (brandId: number, payload: BrandWebhookCreatePayload) =>
    request<BrandWebhookEndpoint>(`/brands/${brandId}/webhooks`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBrandWebhook: (
    brandId: number,
    webhookId: number,
    payload: BrandWebhookCreatePayload
  ) =>
    request<BrandWebhookEndpoint>(`/brands/${brandId}/webhooks/${webhookId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteBrandWebhook: (brandId: number, webhookId: number) =>
    request<void>(`/brands/${brandId}/webhooks/${webhookId}`, {
      method: 'DELETE',
    }),
  testBrandWebhook: (brandId: number, webhookId: number) =>
    request<{ delivered_endpoints: number }>(`/brands/${brandId}/webhooks/${webhookId}/test`, {
      method: 'POST',
    }),
  listBrandWebhookLogs: (brandId: number) =>
    request<WebhookDeliveryLog[]>(`/brands/${brandId}/webhooks/logs`),
  sendTransactionalEmail: (payload: TransactionalSendPayload) =>
    request<TransactionalSendResponse>('/transactional/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listTransactionalLogs: (brandId: number, limit = 50) =>
    request<TransactionalJob[]>(`/transactional/${brandId}/logs?limit=${limit}`),
  exportSubscriberGdpr: (brandId: number, listId: number, subscriberId: number) =>
    request<SubscriberGdprExport>(
      `/brands/${brandId}/lists/${listId}/subscribers/${subscriberId}/gdpr-export`
    ),
  eraseSubscriberGdpr: (brandId: number, listId: number, subscriberId: number) =>
    request<{ status: string; anonymized_email: string }>(
      `/brands/${brandId}/lists/${listId}/subscribers/${subscriberId}/gdpr-erase`,
      { method: 'DELETE' }
    ),
}
