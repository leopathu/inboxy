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
  support_email: string
  maintenance_mode: boolean
  require_mfa: boolean
  audit_retention_days: number
  updated_at: string
}

export interface WorkspaceSettingsUpdate {
  workspace_name: string
  support_email: string
  maintenance_mode: boolean
  require_mfa: boolean
  audit_retention_days: number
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
  list_ids: number[]
  scheduled_at: string
  status: CampaignStatus
  recipients_count: number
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

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
    ...init,
  })

  if (!response.ok) {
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
    }
  ) =>
    request<BrandSubscriber>(`/brands/${brandId}/lists/${listId}/subscribe`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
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
}
