import {
  useCallback,
  useEffect,
  useId,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Globe,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react'
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  adminApi,
  type CustomFieldType,
  type ListDetailResponse,
  type SubscriberStatus,
} from '@/lib/api'
import type { ListTab } from '@/lib/router'

interface ListDetailPageProps {
  brandId: number
  listId: number
  activeTab: ListTab
  onTabChange: (tab: ListTab) => void
  onOpenSettings: () => void
  onBackToLists: () => void
  onDataChanged: () => void
}

const SUBSCRIBER_STATUSES: Array<{
  value: SubscriberStatus
  label: string
  color: string
}> = [
  { value: 'active', label: 'Active', color: 'var(--chart-2)' },
  { value: 'unsubscribed', label: 'Unsubscribed', color: 'var(--chart-3)' },
  { value: 'unconfirmed', label: 'Unconfirmed', color: 'var(--chart-4)' },
  { value: 'bounced', label: 'Bounced', color: 'var(--chart-5)' },
  { value: 'spam', label: 'Spam', color: 'var(--destructive)' },
]

const statusChartConfig = {
  active: { label: 'Active', color: 'var(--chart-2)' },
  unsubscribed: { label: 'Unsubscribed', color: 'var(--chart-3)' },
  unconfirmed: { label: 'Unconfirmed', color: 'var(--chart-4)' },
  bounced: { label: 'Bounced', color: 'var(--chart-5)' },
  spam: { label: 'Spam', color: 'var(--destructive)' },
} satisfies ChartConfig

const growthChartConfig = {
  added: { label: 'Subscribers Added', color: 'var(--chart-1)' },
} satisfies ChartConfig

function statusBadgeVariant(
  status: SubscriberStatus
): 'secondary' | 'outline' | 'destructive' {
  if (status === 'active') return 'secondary'
  if (status === 'unconfirmed' || status === 'unsubscribed') return 'outline'
  return 'destructive'
}

function formatShortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export function ListDetailPage({
  brandId,
  listId,
  activeTab,
  onTabChange,
  onOpenSettings,
  onBackToLists,
  onDataChanged,
}: ListDetailPageProps) {
  const [detail, setDetail] = useState<ListDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  // Table filter & bulk selection
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  // Add Subscribers Dialog (Single + Bulk Import)
  const [addSubOpen, setAddSubOpen] = useState(false)
  const [addMode, setAddMode] = useState<'single' | 'bulk'>('single')
  const [subName, setSubName] = useState('')
  const [subEmail, setSubEmail] = useState('')
  const [subMobile, setSubMobile] = useState('')
  const [subStatus, setSubStatus] = useState<SubscriberStatus>('active')
  const [subCustomValues, setSubCustomValues] = useState<Record<string, string>>({})
  const [csvText, setCsvText] = useState('')
  const [addSubError, setAddSubError] = useState<string | null>(null)
  const [addingSub, setAddingSub] = useState(false)

  // Bulk Delete & Mass Unsubscribe Dialogs
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [massUnsubOpen, setMassUnsubOpen] = useState(false)
  const [massUnsubMode, setMassUnsubMode] = useState<'selected' | 'emails' | 'all'>('selected')
  const [massUnsubEmails, setMassUnsubEmails] = useState('')
  const [massUnsubSubmitting, setMassUnsubSubmitting] = useState(false)

  // Custom Fields Dialog
  const [cfOpen, setCfOpen] = useState(false)
  const [cfName, setCfName] = useState('')
  const [cfType, setCfType] = useState<CustomFieldType>('text')
  const [cfRequired, setCfRequired] = useState(false)
  const [cfSubmitting, setCfSubmitting] = useState(false)

  // Subscribe Form Preview state
  const [previewName, setPreviewName] = useState('')
  const [previewEmail, setPreviewEmail] = useState('')
  const [previewMobile, setPreviewMobile] = useState('')
  const [previewCustom, setPreviewCustom] = useState<Record<string, string>>({})
  const [previewSubmitting, setPreviewSubmitting] = useState(false)
  const [copiedEmbed, setCopiedEmbed] = useState(false)
  const [copiedHostedUrl, setCopiedHostedUrl] = useState(false)

  const searchInputId = useId()
  const subNameId = useId()
  const subEmailId = useId()
  const subMobileId = useId()
  const subStatusId = useId()
  const csvFileId = useId()
  const csvTextareaId = useId()
  const massUnsubTextareaId = useId()
  const cfNameId = useId()
  const cfTypeId = useId()
  const cfRequiredId = useId()
  const previewNameId = useId()
  const previewEmailId = useId()
  const previewMobileId = useId()

  const loadDetail = useCallback(async () => {
    try {
      const res = await adminApi.getListDetail(brandId, listId, {
        status: statusFilter,
        search,
      })
      setDetail(res)
      setError(null)
      setSelectedIds((prev) =>
        prev.filter((id) => res.subscribers.some((sub) => sub.id === id))
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load list view')
    } finally {
      setLoading(false)
    }
  }, [brandId, listId, statusFilter, search])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDetail()
    }, 120)
    return () => clearTimeout(timer)
  }, [loadDetail])

  function openAddSubscribers(mode: 'single' | 'bulk') {
    setAddMode(mode)
    setSubName('')
    setSubEmail('')
    setSubMobile('')
    setSubStatus('active')
    setSubCustomValues({})
    setCsvText('')
    setAddSubError(null)
    setAddSubOpen(true)
  }

  async function handleGdprExport(subscriberId: number, subscriberEmail: string) {
    try {
      const data = await adminApi.exportSubscriberGdpr(brandId, listId, subscriberId)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `gdpr-export-${subscriberEmail.replace(/[^a-z0-9]/gi, '_')}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export subscriber GDPR JSON')
    }
  }

  async function handleGdprErase(subscriberId: number, subscriberEmail: string) {
    try {
      await adminApi.eraseSubscriberGdpr(brandId, listId, subscriberId)
      await loadDetail()
      onDataChanged()
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to erase ${subscriberEmail}`)
    }
  }

  function handleCsvFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result)
      }
    }
    reader.readAsText(file)
  }

  async function handleAddSubscriberSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAddSubError(null)
    setAddingSub(true)
    try {
      if (addMode === 'single') {
        await adminApi.addListSubscriber(brandId, listId, {
          name: subName,
          email: subEmail,
          mobile: subMobile,
          status: subStatus,
          custom_fields: subCustomValues,
        })
        setBanner(`Added subscriber ${subEmail} to the list.`)
      } else {
        const res = await adminApi.bulkImportListSubscribers(brandId, listId, {
          csv_text: csvText,
        })
        setBanner(
          `Bulk import complete: ${res.imported} imported, ${res.skipped} skipped.`
        )
      }
      setAddSubOpen(false)
      await loadDetail()
      onDataChanged()
    } catch (err) {
      setAddSubError(
        err instanceof Error ? err.message : 'Unable to add subscribers'
      )
    } finally {
      setAddingSub(false)
    }
  }

  async function handleBulkDelete() {
    if (selectedIds.length === 0) return
    setBulkDeleting(true)
    try {
      const res = await adminApi.bulkDeleteListSubscribers(
        brandId,
        listId,
        selectedIds
      )
      setBulkDeleteOpen(false)
      setSelectedIds([])
      setBanner(`Deleted ${res.deleted_count} subscriber(s).`)
      await loadDetail()
      onDataChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk delete failed')
    } finally {
      setBulkDeleting(false)
    }
  }

  function openMassUnsubscribe() {
    setMassUnsubMode(selectedIds.length > 0 ? 'selected' : 'emails')
    setMassUnsubEmails('')
    setMassUnsubOpen(true)
  }

  async function handleMassUnsubscribeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMassUnsubSubmitting(true)
    try {
      const payload =
        massUnsubMode === 'selected'
          ? { subscriber_ids: selectedIds }
          : massUnsubMode === 'all'
            ? { unsubscribe_all: true }
            : {
                emails: massUnsubEmails
                  .split(/[\n,;]+/)
                  .map((e) => e.trim())
                  .filter(Boolean),
              }
      const res = await adminApi.massUnsubscribeListSubscribers(
        brandId,
        listId,
        payload
      )
      setMassUnsubOpen(false)
      setSelectedIds([])
      setBanner(`Mass unsubscribed ${res.updated_count} subscriber(s).`)
      await loadDetail()
      onDataChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mass unsubscribe failed')
    } finally {
      setMassUnsubSubmitting(false)
    }
  }

  async function handleCreateCustomField(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCfSubmitting(true)
    try {
      await adminApi.createListCustomField(brandId, listId, {
        field_name: cfName,
        field_type: cfType,
        required: cfRequired,
      })
      setCfOpen(false)
      setCfName('')
      setCfType('text')
      setCfRequired(false)
      setBanner(`Added custom field "${cfName}".`)
      await loadDetail()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create field')
    } finally {
      setCfSubmitting(false)
    }
  }

  async function handlePreviewSubscribeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPreviewSubmitting(true)
    try {
      const created = await adminApi.submitListSubscribeForm(brandId, listId, {
        name: previewName,
        email: previewEmail,
        mobile: previewMobile,
        custom_fields: previewCustom,
      })
      setPreviewName('')
      setPreviewEmail('')
      setPreviewMobile('')
      setPreviewCustom({})
      setBanner(
        `Subscribe form submitted for ${created.email} (status: ${created.status}).`
      )
      await loadDetail()
      onDataChanged()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Subscribe form submission failed'
      )
    } finally {
      setPreviewSubmitting(false)
    }
  }

  const subscribers = detail?.subscribers ?? []
  const customFields = detail?.custom_fields ?? []
  const allVisibleSelected =
    subscribers.length > 0 &&
    subscribers.every((sub) => selectedIds.includes(sub.id))

  function toggleAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(subscribers.map((sub) => sub.id))
    }
  }

  function toggleRowSelection(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const pieData = SUBSCRIBER_STATUSES.map((item) => ({
    status: item.value,
    label: item.label,
    count: detail?.status_breakdown[item.value] ?? 0,
    fill: item.color,
  })).filter((item) => item.count > 0)

  const brandSlug = detail
    ? detail.brand.brand_name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'brand'
    : 'brand'
  const hostedSubscribeUrl = detail
    ? `${window.location.origin}/subscribe/${brandSlug}/${listId}`
    : ''

  const embedHtml = detail
    ? `<form id="inboxy-subscribe-form-${listId}" action="/api/v1/brands/${brandId}/lists/${listId}/subscribe" method="post">\n  <input type="text" name="website_hp" value="" tabindex="-1" autocomplete="off" style="display:none" aria-hidden="true" />\n  <label>Name <input type="text" name="name" required /></label>\n  <label>Email <input type="email" name="email" required /></label>\n  <label>Mobile <input type="tel" name="mobile" /></label>\n${customFields
        .map(
          (f) =>
            `  <label>${f.field_name} <input type="${f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : 'text'}" name="${f.field_key}"${f.required ? ' required' : ''} /></label>`
        )
        .join('\n')}\n  <button type="submit">Subscribe</button>\n</form>`
    : ''

  async function copyHostedUrl() {
    try {
      await navigator.clipboard.writeText(hostedSubscribeUrl)
      setCopiedHostedUrl(true)
      setTimeout(() => setCopiedHostedUrl(false), 2000)
    } catch {
      setError('Clipboard copy is unavailable in this browser context.')
    }
  }

  async function copyEmbedCode() {
    try {
      await navigator.clipboard.writeText(embedHtml)
      setCopiedEmbed(true)
      setTimeout(() => setCopiedEmbed(false), 2000)
    } catch {
      setError('Clipboard copy is unavailable in this browser context.')
    }
  }

  if (error && !detail) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="size-4" aria-hidden="true" />
        <AlertTitle>Unable to load list</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <Button type="button" size="sm" variant="outline" onClick={onBackToLists}>
            Back to Lists
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header & Top Action Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBackToLists}
              className="-ml-2"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Lists</span>
            </Button>
            <span className="text-muted-foreground">/</span>
            <h1 className="text-2xl font-semibold tracking-tight">
              {detail?.list.list_name ?? 'Loading list...'}
            </h1>
            {detail && (
              <Badge
                variant={
                  detail.list.opt_in_type === 'double' ? 'secondary' : 'outline'
                }
              >
                {detail.list.opt_in_type === 'double'
                  ? 'Double Opt-In'
                  : 'Single Opt-In'}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {detail
              ? `${detail.list.subscribers_count.toLocaleString()} total subscribers · ${detail.brand.brand_name}`
              : 'Loading subscribers and analytics...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openAddSubscribers('bulk')}
          >
            <FileSpreadsheet className="size-4" aria-hidden="true" />
            <span>Bulk Import</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openMassUnsubscribe}
          >
            <UserMinus className="size-4" aria-hidden="true" />
            <span>Mass Unsubscribe</span>
          </Button>

          <a
            href={adminApi.getListExportUrl(brandId, listId)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-[0.8rem] font-medium transition-colors hover:bg-muted"
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span>Export All Subscribers</span>
          </a>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenSettings}
          >
            <Settings className="size-4" aria-hidden="true" />
            <span>List Settings</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => openAddSubscribers('single')}
          >
            <UserPlus className="size-4" aria-hidden="true" />
            <span>Add Subscribers</span>
          </Button>
        </div>
      </div>

      {banner && (
        <Alert role="status">
          <CheckCircle2
            className="size-4 text-emerald-500"
            aria-hidden="true"
          />
          <AlertDescription>{banner}</AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Charts Row: Pie Chart by Status + Line Chart Day-wise Subscribers Added */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">Subscribers by Status</h2>
            <CardDescription>
              Breakdown across Active, Unsubscribed, Unconfirmed, Bounced, and Spam
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading || !detail ? (
              <Skeleton className="h-[240px] w-full rounded-lg" />
            ) : pieData.length === 0 ? (
              <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                Add subscribers to view status distribution.
              </div>
            ) : (
              <ChartContainer
                config={statusChartConfig}
                className="mx-auto h-[240px] w-full"
              >
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent nameKey="label" />} />
                  <Pie
                    data={pieData}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={2}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.status} fill={entry.fill} />
                    ))}
                  </Pie>
                  <ChartLegend content={<ChartLegendContent nameKey="status" />} />
                </PieChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">
              Day-wise Subscribers Added
            </h2>
            <CardDescription>
              Daily subscriber signups over the last 14 days
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading || !detail ? (
              <Skeleton className="h-[240px] w-full rounded-lg" />
            ) : (
              <ChartContainer
                config={growthChartConfig}
                className="h-[240px] w-full"
              >
                <LineChart
                  data={detail.daily_growth}
                  margin={{ left: 4, right: 12, top: 8, bottom: 0 }}
                >
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    tickFormatter={formatShortDate}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    width={36}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(value) => formatShortDate(String(value))}
                      />
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="added"
                    stroke="var(--color-added)"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Feature Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (value) onTabChange(value as ListTab)
        }}
      >
        <TabsList className="h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="subscribers">Subscribers</TabsTrigger>
          <TabsTrigger value="custom-fields">Custom Fields</TabsTrigger>
          <TabsTrigger value="subscribe-form">Subscribe Form</TabsTrigger>
        </TabsList>

        {/* TAB 1: Subscribers Table + Status Counts + Filter + Filtered Export */}
        <TabsContent value="subscribers" className="mt-4">
          <Card>
            <CardHeader className="space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold">All Subscribers</h2>
                  <CardDescription>
                    {subscribers.length} subscriber
                    {subscribers.length === 1 ? '' : 's'} shown
                    {selectedIds.length > 0
                      ? ` · ${selectedIds.length} selected`
                      : ''}
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedIds.length > 0 && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={openMassUnsubscribe}
                      >
                        <UserMinus className="size-4" aria-hidden="true" />
                        <span>Unsubscribe ({selectedIds.length})</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => setBulkDeleteOpen(true)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        <span>Delete ({selectedIds.length})</span>
                      </Button>
                    </>
                  )}

                  <div className="relative min-w-48">
                    <Label htmlFor={searchInputId} className="sr-only">
                      Search subscribers
                    </Label>
                    <Search
                      className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      id={searchInputId}
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, email, mobile..."
                      className="pl-8"
                    />
                  </div>

                  <Select
                    value={statusFilter}
                    onValueChange={(value) => {
                      if (value) setStatusFilter(value)
                    }}
                  >
                    <SelectTrigger aria-label="Filter by status" className="w-40">
                      <Filter
                        className="size-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      {SUBSCRIBER_STATUSES.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <a
                    href={adminApi.getListExportUrl(brandId, listId, {
                      status: statusFilter,
                      search,
                    })}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium transition-colors hover:bg-muted"
                  >
                    <Download className="size-4" aria-hidden="true" />
                    <span>
                      {statusFilter !== 'all' || search.trim() !== ''
                        ? 'Export Filtered'
                        : 'Export CSV'}
                    </span>
                  </a>
                </div>
              </div>

              {/* Status Counts Summary Strip */}
              <div
                role="group"
                aria-label="Subscriber counts by status"
                className="flex flex-wrap items-center gap-2 border-t pt-3"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={statusFilter === 'all' ? 'default' : 'outline'}
                  aria-pressed={statusFilter === 'all'}
                  onClick={() => setStatusFilter('all')}
                  className="h-7 gap-1.5 px-2.5 text-xs"
                >
                  <span>All</span>
                  <Badge
                    variant={statusFilter === 'all' ? 'secondary' : 'outline'}
                    className="h-4 px-1.5 text-[11px] tabular-nums"
                  >
                    {detail?.list.subscribers_count ?? 0}
                  </Badge>
                </Button>
                {SUBSCRIBER_STATUSES.map((s) => {
                  const count = detail?.status_breakdown[s.value] ?? 0
                  const active = statusFilter === s.value
                  return (
                    <Button
                      key={s.value}
                      type="button"
                      size="sm"
                      variant={active ? 'default' : 'outline'}
                      aria-pressed={active}
                      onClick={() => setStatusFilter(s.value)}
                      className="h-7 gap-1.5 px-2.5 text-xs"
                    >
                      <span
                        className="inline-block size-2 rounded-full"
                        style={{ backgroundColor: s.color }}
                        aria-hidden="true"
                      />
                      <span>{s.label}</span>
                      <Badge
                        variant={active ? 'secondary' : 'outline'}
                        className="h-4 px-1.5 text-[11px] tabular-nums"
                      >
                        {count}
                      </Badge>
                    </Button>
                  )
                })}
              </div>
            </CardHeader>

            <CardContent>
              {loading ? (
                <Skeleton className="h-40 w-full" />
              ) : subscribers.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                  <p className="text-sm font-medium">No subscribers match</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Add a subscriber manually, import a CSV, or adjust the status filter.
                  </p>
                </div>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="List subscribers table"
                  className="admin-table-region rounded-md border"
                >
                  <Table className="admin-responsive-table">
                    <TableCaption className="sr-only">
                      Subscribers in {detail?.list.list_name}
                    </TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col" className="w-10">
                          <input
                            type="checkbox"
                            aria-label="Select all visible subscribers"
                            checked={allVisibleSelected}
                            onChange={toggleAllVisible}
                            className="size-4 accent-primary"
                          />
                        </TableHead>
                        <TableHead scope="col">Name</TableHead>
                        <TableHead scope="col">Email</TableHead>
                        <TableHead scope="col">Mobile</TableHead>
                        <TableHead scope="col">Status</TableHead>
                        {customFields.map((field) => (
                          <TableHead scope="col" key={field.id}>
                            {field.field_name}
                          </TableHead>
                        ))}
                        <TableHead scope="col">Subscribed</TableHead>
                        <TableHead scope="col" className="text-right">
                          Privacy (GDPR)
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {subscribers.map((sub) => (
                        <TableRow
                          key={sub.id}
                          data-state={
                            selectedIds.includes(sub.id) ? 'selected' : undefined
                          }
                        >
                          <TableCell data-label="Select">
                            <input
                              type="checkbox"
                              aria-label={`Select ${sub.name}`}
                              checked={selectedIds.includes(sub.id)}
                              onChange={() => toggleRowSelection(sub.id)}
                              className="size-4 accent-primary"
                            />
                          </TableCell>
                          <TableCell scope="row" className="font-medium">
                            {sub.name}
                          </TableCell>
                          <TableCell data-label="Email">{sub.email}</TableCell>
                          <TableCell
                            data-label="Mobile"
                            className="text-muted-foreground tabular-nums"
                          >
                            {sub.mobile || '—'}
                          </TableCell>
                          <TableCell data-label="Status">
                            <Badge
                              variant={statusBadgeVariant(sub.status)}
                              className="capitalize"
                            >
                              {sub.status}
                            </Badge>
                          </TableCell>
                          {customFields.map((field) => (
                            <TableCell
                              key={field.id}
                              data-label={field.field_name}
                              className="text-muted-foreground"
                            >
                              {sub.custom_fields[field.field_key] || '—'}
                            </TableCell>
                          ))}
                          <TableCell
                            data-label="Subscribed"
                            className="text-xs text-muted-foreground tabular-nums"
                          >
                            {new Date(sub.subscribed_at).toLocaleDateString()}
                          </TableCell>
                          <TableCell data-label="Privacy (GDPR)" className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                title="Export subscriber GDPR JSON"
                                onClick={() => void handleGdprExport(sub.id, sub.email)}
                              >
                                <Download className="size-3.5" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                title="Erase subscriber PII (GDPR Right-to-Erasure)"
                                onClick={() => void handleGdprErase(sub.id, sub.email)}
                              >
                                <ShieldAlert className="size-3.5 text-destructive" aria-hidden="true" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: Custom Fields */}
        <TabsContent value="custom-fields" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">Custom Fields</h2>
                <CardDescription>
                  Define extra subscriber properties specific to {detail?.list.list_name}.
                </CardDescription>
              </div>
              <Button type="button" size="sm" onClick={() => setCfOpen(true)}>
                <Plus className="size-4" aria-hidden="true" />
                <span>Add Custom Field</span>
              </Button>
            </CardHeader>
            <CardContent>
              {customFields.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center">
                  <p className="text-sm font-medium">No custom fields yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Default fields (Name, Email, Mobile, Status) are already included.
                  </p>
                </div>
              ) : (
                <Table>
                  <TableCaption className="sr-only">
                    Custom fields for {detail?.list.list_name}
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Field Name</TableHead>
                      <TableHead scope="col">Key</TableHead>
                      <TableHead scope="col">Type</TableHead>
                      <TableHead scope="col">Required</TableHead>
                      <TableHead scope="col" className="text-right">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customFields.map((field) => (
                      <TableRow key={field.id}>
                        <TableCell scope="row" className="font-medium">
                          {field.field_name}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {field.field_key}
                        </TableCell>
                        <TableCell className="capitalize">
                          {field.field_type}
                        </TableCell>
                        <TableCell>
                          <Badge variant={field.required ? 'secondary' : 'outline'}>
                            {field.required ? 'Required' : 'Optional'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${field.field_name}`}
                            onClick={async () => {
                              await adminApi.deleteListCustomField(
                                brandId,
                                listId,
                                field.id
                              )
                              await loadDetail()
                            }}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: Subscribe Form */}
        <TabsContent value="subscribe-form" className="mt-4">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <form onSubmit={(e) => void handlePreviewSubscribeSubmit(e)}>
                <CardHeader>
                  <h2 className="text-base font-semibold">
                    {detail?.list.subscribe_form_title || 'Subscribe Form'}
                  </h2>
                  <CardDescription>
                    {detail?.list.subscribe_form_description ||
                      'Live form preview. Submissions respect your Single/Double Opt-In setting.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor={previewNameId}>Name</Label>
                    <Input
                      id={previewNameId}
                      required
                      value={previewName}
                      onChange={(e) => setPreviewName(e.target.value)}
                      placeholder="Alex Rivera"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={previewEmailId}>Email</Label>
                    <Input
                      id={previewEmailId}
                      type="email"
                      required
                      value={previewEmail}
                      onChange={(e) => setPreviewEmail(e.target.value)}
                      placeholder="alex@example.com"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={previewMobileId}>Mobile</Label>
                    <Input
                      id={previewMobileId}
                      type="tel"
                      value={previewMobile}
                      onChange={(e) => setPreviewMobile(e.target.value)}
                      placeholder="+1-555-0140"
                    />
                  </div>
                  {customFields.map((field) => (
                    <div key={field.id} className="space-y-1.5">
                      <Label htmlFor={`preview-${field.field_key}`}>
                        {field.field_name}
                      </Label>
                      <Input
                        id={`preview-${field.field_key}`}
                        required={field.required}
                        type={
                          field.field_type === 'number'
                            ? 'number'
                            : field.field_type === 'date'
                              ? 'date'
                              : 'text'
                        }
                        value={previewCustom[field.field_key] ?? ''}
                        onChange={(e) =>
                          setPreviewCustom((prev) => ({
                            ...prev,
                            [field.field_key]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </CardContent>
                <CardFooter className="mt-4 justify-end border-t pt-4">
                  <Button type="submit" disabled={previewSubmitting}>
                    {previewSubmitting ? 'Submitting...' : 'Test Subscribe'}
                  </Button>
                </CardFooter>
              </form>
            </Card>

            <Card>
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-base font-semibold">
                      <Globe className="size-4" aria-hidden="true" />
                      Hosted Page &amp; Embeddable Snippet
                    </h2>
                    <CardDescription>
                      Share your hosted subscribe page directly or embed this
                      honeypot-protected snippet on your website.
                    </CardDescription>
                  </div>
                </div>
                {hostedSubscribeUrl && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2.5">
                    <code className="min-w-0 flex-1 truncate text-xs">
                      {hostedSubscribeUrl}
                    </code>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void copyHostedUrl()}
                    >
                      {copiedHostedUrl ? (
                        <Check
                          className="mr-1 size-3.5 text-emerald-500"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="mr-1 size-3.5" aria-hidden="true" />
                      )}
                      {copiedHostedUrl ? 'Copied' : 'Copy URL'}
                    </Button>
                    <a
                      href={`/subscribe/${brandSlug}/${listId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-background px-2 text-xs font-medium hover:bg-muted"
                    >
                      <ExternalLink className="size-3" aria-hidden="true" />
                      Open
                    </a>
                  </div>
                )}
                <div className="flex items-center justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void copyEmbedCode()}
                  >
                    {copiedEmbed ? (
                      <Check
                        className="size-4 text-emerald-500"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="size-4" aria-hidden="true" />
                    )}
                    <span>{copiedEmbed ? 'Copied' : 'Copy HTML'}</span>
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <pre className="max-h-80 overflow-auto rounded-lg border bg-muted/50 p-3 font-mono text-xs">
                  {embedHtml}
                </pre>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* DIALOG: Add Subscribers (Single + Bulk CSV Import) */}
      <Dialog open={addSubOpen} onOpenChange={setAddSubOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Subscribers</DialogTitle>
            <DialogDescription>
              Add a single subscriber with custom fields or bulk import via CSV.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={addMode === 'single' ? 'default' : 'outline'}
              onClick={() => setAddMode('single')}
            >
              Single Subscriber
            </Button>
            <Button
              type="button"
              variant={addMode === 'bulk' ? 'default' : 'outline'}
              onClick={() => setAddMode('bulk')}
            >
              Bulk Import (CSV)
            </Button>
          </div>

          <form
            onSubmit={(e) => void handleAddSubscriberSubmit(e)}
            className="space-y-4"
          >
            {addSubError && (
              <Alert variant="destructive">
                <AlertDescription>{addSubError}</AlertDescription>
              </Alert>
            )}

            {addMode === 'single' ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={subNameId}>Name</Label>
                    <Input
                      id={subNameId}
                      required
                      minLength={2}
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      placeholder="Jordan Avery"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={subEmailId}>Email</Label>
                    <Input
                      id={subEmailId}
                      type="email"
                      required
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="jordan@example.com"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={subMobileId}>Mobile</Label>
                    <Input
                      id={subMobileId}
                      type="tel"
                      value={subMobile}
                      onChange={(e) => setSubMobile(e.target.value)}
                      placeholder="+1-555-0140"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={subStatusId}>Status</Label>
                    <Select
                      value={subStatus}
                      onValueChange={(value) => {
                        if (value) setSubStatus(value as SubscriberStatus)
                      }}
                    >
                      <SelectTrigger id={subStatusId} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUBSCRIBER_STATUSES.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {customFields.length > 0 && (
                  <>
                    <Separator />
                    <div className="space-y-3">
                      <p className="text-sm font-medium">Custom Fields</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {customFields.map((field) => (
                          <div key={field.id} className="space-y-1.5">
                            <Label htmlFor={`cf-${field.field_key}`}>
                              {field.field_name}
                            </Label>
                            <Input
                              id={`cf-${field.field_key}`}
                              required={field.required}
                              type={
                                field.field_type === 'number'
                                  ? 'number'
                                  : field.field_type === 'date'
                                    ? 'date'
                                    : 'text'
                              }
                              value={subCustomValues[field.field_key] ?? ''}
                              onChange={(e) =>
                                setSubCustomValues((prev) => ({
                                  ...prev,
                                  [field.field_key]: e.target.value,
                                }))
                              }
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor={csvFileId}>Upload CSV File</Label>
                  <Input
                    id={csvFileId}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileUpload}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={csvTextareaId}>Or Paste CSV Rows</Label>
                  <textarea
                    id={csvTextareaId}
                    rows={6}
                    required
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder={`name,email,mobile,status${customFields.map((f) => `,${f.field_key}`).join('')}\nAlex Rivera,alex@example.com,+1-555-0123,active`}
                    className="w-full rounded-lg border border-input bg-transparent p-2.5 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddSubOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={addingSub}>
                {addingSub
                  ? 'Saving...'
                  : addMode === 'single'
                    ? 'Add Subscriber'
                    : 'Import Subscribers'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG: Bulk Delete Confirmation */}
      <Dialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete {selectedIds.length} subscribers?</DialogTitle>
            <DialogDescription>
              This permanently deletes the selected subscribers from{' '}
              {detail?.list.list_name}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setBulkDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={bulkDeleting}
              onClick={() => void handleBulkDelete()}
            >
              {bulkDeleting ? 'Deleting...' : 'Delete Subscribers'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG: Mass Unsubscribe */}
      <Dialog open={massUnsubOpen} onOpenChange={setMassUnsubOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mass Unsubscribe</DialogTitle>
            <DialogDescription>
              Unsubscribe selected subscribers, paste email addresses, or unsubscribe all active contacts.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => void handleMassUnsubscribeSubmit(e)}
            className="space-y-4"
          >
            <div className="grid grid-cols-3 gap-2">
              <Button
                type="button"
                variant={massUnsubMode === 'selected' ? 'default' : 'outline'}
                disabled={selectedIds.length === 0}
                onClick={() => setMassUnsubMode('selected')}
              >
                Selected ({selectedIds.length})
              </Button>
              <Button
                type="button"
                variant={massUnsubMode === 'emails' ? 'default' : 'outline'}
                onClick={() => setMassUnsubMode('emails')}
              >
                Paste Emails
              </Button>
              <Button
                type="button"
                variant={massUnsubMode === 'all' ? 'default' : 'outline'}
                onClick={() => setMassUnsubMode('all')}
              >
                All Active
              </Button>
            </div>

            {massUnsubMode === 'emails' && (
              <div className="space-y-1.5">
                <Label htmlFor={massUnsubTextareaId}>
                  Emails to unsubscribe (comma or newline separated)
                </Label>
                <textarea
                  id={massUnsubTextareaId}
                  rows={4}
                  required
                  value={massUnsubEmails}
                  onChange={(e) => setMassUnsubEmails(e.target.value)}
                  placeholder={'user1@example.com\nuser2@example.com'}
                  className="w-full rounded-lg border border-input bg-transparent p-2.5 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>
            )}

            {massUnsubMode === 'all' && (
              <Alert variant="destructive">
                <AlertDescription>
                  This will mark all non-unsubscribed members of this list as Unsubscribed.
                </AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMassUnsubOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={massUnsubSubmitting}>
                {massUnsubSubmitting ? 'Updating...' : 'Confirm Unsubscribe'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG: Add Custom Field */}
      <Dialog open={cfOpen} onOpenChange={setCfOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Custom Field</DialogTitle>
            <DialogDescription>
              Create a new subscriber attribute for {detail?.list.list_name}.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => void handleCreateCustomField(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor={cfNameId}>Field Name</Label>
              <Input
                id={cfNameId}
                required
                value={cfName}
                onChange={(e) => setCfName(e.target.value)}
                placeholder="Company"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={cfTypeId}>Field Type</Label>
              <Select
                value={cfType}
                onValueChange={(value) => {
                  if (value) setCfType(value as CustomFieldType)
                }}
              >
                <SelectTrigger id={cfTypeId} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="text">Text</SelectItem>
                  <SelectItem value="number">Number</SelectItem>
                  <SelectItem value="date">Date</SelectItem>
                  <SelectItem value="boolean">Boolean</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor={cfRequiredId}>Required field</Label>
              <Switch
                id={cfRequiredId}
                checked={cfRequired}
                onCheckedChange={setCfRequired}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCfOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={cfSubmitting}>
                {cfSubmitting ? 'Saving...' : 'Create Field'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
