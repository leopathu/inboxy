import {
  useEffect,
  useId,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Globe,
  ImagePlus,
  Mail,
  Plus,
  ShieldCheck,
  Split,
  UserPlus,
  X,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'

import type { BrandSection } from '@/components/admin-sidebar'
import { BrandAutomationsSection } from '@/components/brand-automations-section'
import { BrandBlocklistSection } from '@/components/brand-blocklist-section'
import { BrandDomainsWebhooksSection } from '@/components/brand-domains-webhooks-section'
import { BrandLimitFields } from '@/components/brand-limit-fields'
import { BrandListsSection } from '@/components/brand-lists-section'
import { BrandTemplatesSection } from '@/pages/brand-templates-page'
import { BrandTransactionalSection } from '@/pages/transactional-page'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  ChartContainer,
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
  type AiProvider,
  type Brand,
  type BrandDashboardResponse,
  type BrandDomainDnsResponse,
  type BrandList,
  type BrandSubscriberCreatePayload,
  type BrandUpdatePayload,
  type SmtpServer,
  type SubscriberStatus,
} from '@/lib/api'

interface BrandDashboardPageProps {
  brand: Brand
  activeSection: BrandSection
  onNavigateSection: (section: BrandSection) => void
  onCreateCampaign: () => void
  onOpenCampaignReport: (campaignId: number) => void
  onOpenAutomationBuilder: (automationId: number) => void
  onSelectList: (list: BrandList) => void
  onBrandUpdated: (updated: Brand) => void
}

const brandTrafficConfig = {
  requests: {
    label: 'Messages Delivered',
    color: 'var(--chart-1)',
  },
  errors: {
    label: 'Bounces / Errors',
    color: 'var(--chart-2)',
  },
} satisfies ChartConfig

function formatShortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function brandInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function BrandDashboardPage({
  brand,
  activeSection,
  onNavigateSection,
  onCreateCampaign,
  onOpenCampaignReport,
  onOpenAutomationBuilder,
  onSelectList,
  onBrandUpdated,
}: BrandDashboardPageProps) {
  const [dashboard, setDashboard] = useState<BrandDashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [trafficTab, setTrafficTab] = useState<'chart' | 'table'>('chart')

  // Subscriber dialog state
  const [subscriberOpen, setSubscriberOpen] = useState(false)
  const [subscriberForm, setSubscriberForm] =
    useState<BrandSubscriberCreatePayload>({
      name: '',
      email: '',
      mobile: '',
      list_name: 'Newsletter',
      status: 'active',
    })
  const [subscriberSubmitting, setSubscriberSubmitting] = useState(false)
  const [subscriberError, setSubscriberError] = useState<string | null>(null)

  // Brand settings state
  const [settingsForm, setSettingsForm] = useState<BrandUpdatePayload>({
    brand_name: brand.brand_name,
    from_name: brand.from_name,
    from_email: brand.from_email,
    reply_to_email: brand.reply_to_email,
    brand_logo: brand.brand_logo,
    sending_limit_type: brand.sending_limit_type,
    sending_limit: brand.sending_limit,
    reset_day_of_month: brand.reset_day_of_month,
    smtp_server_id: brand.smtp_server_id ?? null,
    ai_provider_id: brand.ai_provider_id ?? null,
  })
  const [smtpServers, setSmtpServers] = useState<SmtpServer[]>([])
  const [aiProviders, setAiProviders] = useState<AiProvider[]>([])
  const [dkimSelector, setDkimSelector] = useState('inboxy')
  const [dnsCheck, setDnsCheck] = useState<BrandDomainDnsResponse | null>(null)
  const [dnsChecking, setDnsChecking] = useState(false)
  const [dnsError, setDnsError] = useState<string | null>(null)
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)

  const subNameId = useId()
  const subEmailId = useId()
  const subMobileId = useId()
  const subListId = useId()
  const subStatusId = useId()
  const editBrandNameId = useId()
  const editFromNameId = useId()
  const editFromEmailId = useId()
  const editReplyToId = useId()
  const editLogoUrlId = useId()
  const editLogoFileId = useId()

  async function reloadBrandDashboard(brandId = brand.id) {
    try {
      const data = await adminApi.getBrandDashboard(brandId)
      setDashboard(data)
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load brand dashboard'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    setLoading(true)
    setSettingsMessage(null)
    setSettingsError(null)
    setSettingsForm({
      brand_name: brand.brand_name,
      from_name: brand.from_name,
      from_email: brand.from_email,
      reply_to_email: brand.reply_to_email,
      brand_logo: brand.brand_logo,
      sending_limit_type: brand.sending_limit_type,
      sending_limit: brand.sending_limit,
      reset_day_of_month: brand.reset_day_of_month,
      smtp_server_id: brand.smtp_server_id ?? null,
      ai_provider_id: brand.ai_provider_id ?? null,
    })

    async function load() {
      try {
        const [data, smtpRes, aiRes] = await Promise.all([
          adminApi.getBrandDashboard(brand.id),
          adminApi.listSmtpServers().catch(() => ({
            items: [] as SmtpServer[],
            total: 0,
            default_server_id: null,
          })),
          adminApi.listAiProviders().catch(() => ({
            items: [] as AiProvider[],
            total: 0,
            default_provider_id: null,
          })),
        ])
        if (!ignore) {
          setDashboard(data)
          setSmtpServers(smtpRes.items)
          setAiProviders(aiRes.items)
          setError(null)
        }
      } catch (err) {
        if (!ignore) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load brand dashboard'
          )
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }

    void load()
    return () => {
      ignore = true
    }
  }, [brand])

  async function handleCreateSubscriber(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubscriberError(null)
    setSubscriberSubmitting(true)
    try {
      await adminApi.createBrandSubscriber(brand.id, subscriberForm)
      setSubscriberOpen(false)
      setSubscriberForm({
        name: '',
        email: '',
        mobile: '',
        list_name: 'Newsletter',
        status: 'active',
      })
      await reloadBrandDashboard()
    } catch (err) {
      setSubscriberError(
        err instanceof Error ? err.message : 'Unable to add subscriber'
      )
    } finally {
      setSubscriberSubmitting(false)
    }
  }

  function handleLogoFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > 450 * 1024) {
      setSettingsError('Brand logo must be a PNG/JPEG/WEBP/GIF under 450 KB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSettingsError(null)
        setSettingsForm((prev) => ({
          ...prev,
          brand_logo: reader.result as string,
        }))
      }
    }
    reader.readAsDataURL(file)
  }

  async function handleSaveBrandSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSettingsError(null)
    setSettingsMessage(null)
    setSettingsSaving(true)
    try {
      const updated = await adminApi.updateBrand(brand.id, settingsForm)
      onBrandUpdated(updated)
      setSettingsMessage('Brand settings saved.')
      await reloadBrandDashboard(updated.id)
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : 'Unable to save brand settings'
      )
    } finally {
      setSettingsSaving(false)
    }
  }

  const activeBrand = dashboard?.brand ?? brand

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="size-4" aria-hidden="true" />
        <AlertTitle>Unable to load brand workspace</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void reloadBrandDashboard()}
          >
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="space-y-6">
      {/* Brand Summary Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Avatar className="size-12 rounded-xl border">
            {activeBrand.brand_logo ? (
              <AvatarImage
                src={activeBrand.brand_logo}
                alt={`${activeBrand.brand_name} logo`}
              />
            ) : null}
            <AvatarFallback className="rounded-xl text-sm font-semibold">
              {brandInitials(activeBrand.brand_name)}
            </AvatarFallback>
          </Avatar>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                {activeBrand.brand_name}
              </h1>
              <Badge variant="secondary">Brand Admin: {activeBrand.admin_email}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              From: {activeBrand.from_name} &lt;{activeBrand.from_email}&gt; · Reply-to:{' '}
              {activeBrand.reply_to_email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSubscriberOpen(true)}
          >
            <UserPlus className="size-4" aria-hidden="true" />
            <span>Add Subscriber</span>
          </Button>
          <Button type="button" size="sm" onClick={onCreateCampaign}>
            <Plus className="size-4" aria-hidden="true" />
            <span>New Campaign</span>
          </Button>
        </div>
      </div>

      {/* SECTION: Brand Overview */}
      {activeSection === 'brand-overview' && (
        <div className="space-y-6">
          <section aria-label="Brand metrics">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {loading || !dashboard
                ? Array.from({ length: 4 }).map((_, idx) => (
                    <Card key={idx}>
                      <CardHeader className="pb-2">
                        <Skeleton className="h-4 w-28" />
                        <Skeleton className="h-8 w-20" />
                      </CardHeader>
                      <CardContent>
                        <Skeleton className="h-3 w-40" />
                      </CardContent>
                    </Card>
                  ))
                : dashboard.metrics.map((metric) => (
                    <Card key={metric.key}>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between gap-2">
                          <CardDescription>{metric.label}</CardDescription>
                          <Badge variant="outline" className="gap-1 font-normal">
                            {metric.trend === 'up' && (
                              <ArrowUpRight className="size-3" aria-hidden="true" />
                            )}
                            {metric.trend === 'down' && (
                              <ArrowDownRight className="size-3" aria-hidden="true" />
                            )}
                            {metric.delta}
                          </Badge>
                        </div>
                        <CardTitle className="text-2xl font-semibold tabular-nums">
                          {metric.value}
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className="text-xs text-muted-foreground">
                          {metric.description}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold">
                    Brand Sending Volume (14 Days)
                  </h2>
                  <CardDescription>
                    Delivered messages vs bounces for {activeBrand.brand_name}
                  </CardDescription>
                </div>
                <Tabs
                  value={trafficTab}
                  onValueChange={(value) => {
                    if (value === 'chart' || value === 'table') setTrafficTab(value)
                  }}
                >
                  <TabsList aria-label="Brand volume view">
                    <TabsTrigger value="chart">Chart</TabsTrigger>
                    <TabsTrigger value="table">Data Table</TabsTrigger>
                  </TabsList>
                  <TabsContent value="chart" className="hidden" />
                  <TabsContent value="table" className="hidden" />
                </Tabs>
              </CardHeader>
              <CardContent>
                {loading || !dashboard ? (
                  <Skeleton className="h-[250px] w-full rounded-lg" />
                ) : trafficTab === 'chart' ? (
                  <ChartContainer
                    config={brandTrafficConfig}
                    className="h-[250px] w-full"
                  >
                    <AreaChart
                      data={dashboard.traffic}
                      margin={{ left: 4, right: 12, top: 8, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="brandFillRequests"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="var(--color-requests)"
                            stopOpacity={0.35}
                          />
                          <stop
                            offset="95%"
                            stopColor="var(--color-requests)"
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        tickFormatter={formatShortDate}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        width={42}
                      />
                      <ChartTooltip
                        cursor={false}
                        content={
                          <ChartTooltipContent
                            labelFormatter={(value) =>
                              formatShortDate(String(value))
                            }
                          />
                        }
                      />
                      <Area
                        dataKey="requests"
                        type="monotone"
                        fill="url(#brandFillRequests)"
                        stroke="var(--color-requests)"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ChartContainer>
                ) : (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label="Brand sending metrics table"
                    className="admin-table-region max-h-[260px] rounded-md border"
                  >
                    <Table className="admin-responsive-table">
                      <TableCaption className="sr-only">
                        14-day sending volume for {activeBrand.brand_name}
                      </TableCaption>
                      <TableHeader>
                        <TableRow>
                          <TableHead scope="col">Date</TableHead>
                          <TableHead scope="col" className="text-right">
                            Delivered
                          </TableHead>
                          <TableHead scope="col" className="text-right">
                            Bounces
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {dashboard.traffic.map((point) => (
                          <TableRow key={point.date}>
                            <TableCell scope="row">
                              {formatShortDate(point.date)}
                            </TableCell>
                            <TableCell
                              data-label="Delivered"
                              className="text-right tabular-nums"
                            >
                              {point.requests.toLocaleString()}
                            </TableCell>
                            <TableCell
                              data-label="Bounces"
                              className="text-right tabular-nums"
                            >
                              {point.errors}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">Recent Campaigns</h2>
                  <CardDescription>
                    Latest broadcasts for {activeBrand.brand_name}
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigateSection('brand-campaigns')}
                >
                  All
                </Button>
              </CardHeader>
              <CardContent>
                {loading || !dashboard ? (
                  <div className="space-y-3">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : dashboard.campaigns.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No campaigns yet. Click &ldquo;New Campaign&rdquo; to create one.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {dashboard.campaigns.slice(0, 4).map((c) => (
                      <li
                        key={c.id}
                        className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {c.subject}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {c.recipients_count.toLocaleString()} recipients
                          </p>
                        </div>
                        <Badge
                          variant={
                            c.status === 'sent' ? 'secondary' : 'outline'
                          }
                          className="capitalize"
                        >
                          {c.status}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* SECTION: Brand Campaigns */}
      {activeSection === 'brand-campaigns' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">Brand Campaigns</h2>
              <CardDescription>
                Email campaigns sent from {activeBrand.from_email}
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={onCreateCampaign}
            >
              <Mail className="size-4" aria-hidden="true" />
              <span>Create Campaign</span>
            </Button>
          </CardHeader>
          <CardContent>
            {loading || !dashboard ? (
              <Skeleton className="h-32 w-full" />
            ) : dashboard.campaigns.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center">
                <p className="text-sm font-medium">No campaigns created yet</p>
              </div>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Brand campaigns table"
                className="admin-table-region rounded-md border"
              >
                <Table className="admin-responsive-table">
                  <TableCaption className="sr-only">
                    Campaigns for {activeBrand.brand_name}
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Subject</TableHead>
                      <TableHead scope="col">Status</TableHead>
                      <TableHead scope="col" className="text-right">
                        Recipients
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        Open Rate
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        Click Rate
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        Analytics
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dashboard.campaigns.map((campaign) => (
                      <TableRow key={campaign.id}>
                        <TableCell scope="row" className="font-medium">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{campaign.subject}</span>
                            {campaign.is_ab_test && (
                              <Badge variant="outline" className="gap-1 text-[10px]">
                                <Split className="size-2.5" /> A/B
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell data-label="Status">
                          <Badge
                            variant={
                              campaign.status === 'sent'
                                ? 'secondary'
                                : 'outline'
                            }
                            className="capitalize"
                          >
                            {campaign.status}
                          </Badge>
                        </TableCell>
                        <TableCell
                          data-label="Recipients"
                          className="text-right tabular-nums"
                        >
                          {campaign.recipients_count.toLocaleString()}
                        </TableCell>
                        <TableCell
                          data-label="Open Rate"
                          className="text-right tabular-nums"
                        >
                          {campaign.open_rate}
                        </TableCell>
                        <TableCell
                          data-label="Click Rate"
                          className="text-right tabular-nums"
                        >
                          {campaign.click_rate}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => onOpenCampaignReport(campaign.id)}
                          >
                            <BarChart3 className="mr-1 size-3.5" />
                            Report
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* SECTION: Brand Templates */}
      {activeSection === 'brand-templates' && (
        <BrandTemplatesSection
          brand={activeBrand}
          onUseTemplate={onCreateCampaign}
        />
      )}

      {/* SECTION: Brand Transactional API */}
      {activeSection === 'brand-transactional' && (
        <BrandTransactionalSection brand={activeBrand} />
      )}

      {/* SECTION: Brand Lists */}
      {activeSection === 'brand-lists' && (
        <BrandListsSection
          brandId={brand.id}
          brandName={activeBrand.brand_name}
          lists={dashboard?.lists ?? []}
          loading={loading}
          onSelectList={onSelectList}
          onChanged={() => void reloadBrandDashboard()}
        />
      )}

      {/* SECTION: Brand Subscribers */}
      {activeSection === 'brand-subscribers' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">Brand Subscribers</h2>
              <CardDescription>
                Contacts subscribed to {activeBrand.brand_name} lists
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setSubscriberOpen(true)}
            >
              <UserPlus className="size-4" aria-hidden="true" />
              <span>Add Subscriber</span>
            </Button>
          </CardHeader>
          <CardContent>
            {loading || !dashboard ? (
              <Skeleton className="h-32 w-full" />
            ) : dashboard.subscribers.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center">
                <p className="text-sm font-medium">No subscribers yet</p>
              </div>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Brand subscribers table"
                className="admin-table-region rounded-md border"
              >
                <Table className="admin-responsive-table">
                  <TableCaption className="sr-only">
                    Subscribers for {activeBrand.brand_name}
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Name</TableHead>
                      <TableHead scope="col">Email</TableHead>
                      <TableHead scope="col">Mobile</TableHead>
                      <TableHead scope="col">List</TableHead>
                      <TableHead scope="col">Status</TableHead>
                      <TableHead scope="col">Subscribed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dashboard.subscribers.map((sub) => (
                      <TableRow key={sub.id}>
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
                        <TableCell data-label="List">
                          <Badge variant="outline">{sub.list_name}</Badge>
                        </TableCell>
                        <TableCell data-label="Status">
                          <Badge
                            variant={
                              sub.status === 'active'
                                ? 'secondary'
                                : sub.status === 'unconfirmed' ||
                                    sub.status === 'unsubscribed'
                                  ? 'outline'
                                  : 'destructive'
                            }
                            className="capitalize"
                          >
                            {sub.status}
                          </Badge>
                        </TableCell>
                        <TableCell
                          data-label="Subscribed"
                          className="text-xs text-muted-foreground tabular-nums"
                        >
                          {new Date(sub.subscribed_at).toLocaleDateString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* SECTION: Brand Automations */}
      {activeSection === 'brand-automations' && (
        <BrandAutomationsSection
          brand={activeBrand}
          lists={dashboard?.lists ?? []}
          onOpenBuilder={onOpenAutomationBuilder}
          onChanged={() => void reloadBrandDashboard()}
        />
      )}

      {/* SECTION: Brand Blocklist */}
      {activeSection === 'brand-blocklist' && (
        <BrandBlocklistSection
          brandId={activeBrand.id}
          brandName={activeBrand.brand_name}
          onChanged={() => void reloadBrandDashboard()}
        />
      )}

      {/* SECTION: Brand Sending Logs */}
      {activeSection === 'brand-logs' && (
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">Brand Sending & Audit Logs</h2>
            <CardDescription>
              Events associated with {activeBrand.brand_name} and{' '}
              {activeBrand.admin_email}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading || !dashboard ? (
              <Skeleton className="h-32 w-full" />
            ) : dashboard.recent_activity.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center">
                <p className="text-sm font-medium">
                  No recent events recorded for this brand
                </p>
              </div>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Brand sending logs"
                className="admin-table-region rounded-md border"
              >
                <Table className="admin-responsive-table">
                  <TableCaption className="sr-only">
                    Audit events for {activeBrand.brand_name}
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Action</TableHead>
                      <TableHead scope="col">Actor</TableHead>
                      <TableHead scope="col">Status</TableHead>
                      <TableHead scope="col">Timestamp</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dashboard.recent_activity.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell scope="row">
                          <p className="font-medium">{entry.action}</p>
                          <p className="text-xs text-muted-foreground">
                            {entry.details}
                          </p>
                        </TableCell>
                        <TableCell data-label="Actor">
                          {entry.actor_email}
                        </TableCell>
                        <TableCell data-label="Status">
                          <Badge variant="secondary" className="capitalize">
                            {entry.status}
                          </Badge>
                        </TableCell>
                        <TableCell
                          data-label="Timestamp"
                          className="text-xs text-muted-foreground tabular-nums"
                        >
                          {new Date(entry.created_at).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* SECTION: Brand Settings */}
      {activeSection === 'brand-settings' && (
        <Card>
          <form onSubmit={(e) => void handleSaveBrandSettings(e)}>
            <CardHeader>
              <h2 className="text-base font-semibold">Brand Settings</h2>
              <CardDescription>
                Update sender details, logo, and sending limits for{' '}
                {activeBrand.brand_name}.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {settingsError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertDescription>{settingsError}</AlertDescription>
                </Alert>
              )}

              {settingsMessage && (
                <Alert role="status">
                  <CheckCircle2
                    className="size-4 text-emerald-500"
                    aria-hidden="true"
                  />
                  <AlertDescription>{settingsMessage}</AlertDescription>
                </Alert>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={editBrandNameId}>Brand Name</Label>
                  <Input
                    id={editBrandNameId}
                    required
                    minLength={2}
                    value={settingsForm.brand_name}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        brand_name: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={editFromNameId}>From name</Label>
                  <Input
                    id={editFromNameId}
                    required
                    minLength={2}
                    value={settingsForm.from_name}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        from_name: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={editFromEmailId}>From email</Label>
                  <Input
                    id={editFromEmailId}
                    type="email"
                    required
                    value={settingsForm.from_email}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        from_email: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={editReplyToId}>Reply to email</Label>
                  <Input
                    id={editReplyToId}
                    type="email"
                    required
                    value={settingsForm.reply_to_email}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        reply_to_email: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor={editLogoUrlId}>Brand logo</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar className="size-11 rounded-lg border">
                    {settingsForm.brand_logo ? (
                      <AvatarImage
                        src={settingsForm.brand_logo}
                        alt="Brand logo"
                      />
                    ) : null}
                    <AvatarFallback className="rounded-lg text-xs">
                      {brandInitials(settingsForm.brand_name || 'BR')}
                    </AvatarFallback>
                  </Avatar>
                  <Input
                    id={editLogoUrlId}
                    type="url"
                    value={
                      settingsForm.brand_logo.startsWith('data:')
                        ? ''
                        : settingsForm.brand_logo
                    }
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        brand_logo: e.target.value,
                      }))
                    }
                    placeholder="https://example.com/logo.png"
                    className="min-w-52 flex-1"
                  />
                  <div>
                    <Label
                      htmlFor={editLogoFileId}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium transition-colors hover:bg-muted"
                    >
                      <ImagePlus className="size-4" aria-hidden="true" />
                      <span>Upload</span>
                    </Label>
                    <input
                      id={editLogoFileId}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleLogoFileChange}
                      className="sr-only"
                    />
                  </div>
                  {settingsForm.brand_logo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Clear brand logo"
                      onClick={() =>
                        setSettingsForm((prev) => ({ ...prev, brand_logo: '' }))
                      }
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>

              <Separator />

              <BrandLimitFields
                limitType={settingsForm.sending_limit_type}
                sendingLimit={settingsForm.sending_limit}
                resetDayOfMonth={settingsForm.reset_day_of_month}
                onChange={(next) =>
                  setSettingsForm((prev) => ({ ...prev, ...next }))
                }
              />

              <div className="space-y-1.5">
                <Label htmlFor="brand-settings-smtp">
                  Preferred SMTP Relay Server
                </Label>
                <Select
                  value={
                    settingsForm.smtp_server_id
                      ? String(settingsForm.smtp_server_id)
                      : 'default'
                  }
                  onValueChange={(value) => {
                    if (!value) return
                    setSettingsForm((prev) => ({
                      ...prev,
                      smtp_server_id:
                        value === 'default' ? null : Number(value),
                    }))
                  }}
                >
                  <SelectTrigger id="brand-settings-smtp" className="w-full">
                    <SelectValue placeholder="Use System Default Relay" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">
                      Use System Default Relay
                    </SelectItem>
                    {smtpServers.map((srv) => (
                      <SelectItem key={srv.id} value={String(srv.id)}>
                        {srv.name} ({srv.host})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="brand-settings-ai">
                  Preferred AI Model Override
                </Label>
                <Select
                  value={
                    settingsForm.ai_provider_id
                      ? String(settingsForm.ai_provider_id)
                      : 'default'
                  }
                  onValueChange={(value) => {
                    if (!value) return
                    setSettingsForm((prev) => ({
                      ...prev,
                      ai_provider_id:
                        value === 'default' ? null : Number(value),
                    }))
                  }}
                >
                  <SelectTrigger id="brand-settings-ai" className="w-full">
                    <SelectValue placeholder="Use System Default AI Model" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">
                      Use System Default AI Model
                    </SelectItem>
                    {aiProviders.map((prov) => (
                      <SelectItem key={prov.id} value={String(prov.id)}>
                        {prov.name} ({prov.model_id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>

            <CardFooter className="mt-4 justify-end border-t pt-4">
              <Button type="submit" disabled={settingsSaving}>
                {settingsSaving ? 'Saving...' : 'Save Brand Settings'}
              </Button>
            </CardFooter>
          </form>
        </Card>
      )}

      {activeSection === 'brand-settings' && (
        <Card className="max-w-3xl">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <ShieldCheck className="size-4" />
                Domain Authentication &amp; DNS Check (SPF / DKIM / DMARC)
              </h2>
              <CardDescription>
                Verify DNS TXT records for the sender domain extracted from{' '}
                <span className="font-mono">{activeBrand.from_email}</span>.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Input
                value={dkimSelector}
                onChange={(e) => setDkimSelector(e.target.value)}
                placeholder="DKIM selector"
                className="h-8 w-28 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={dnsChecking}
                onClick={() => {
                  setDnsChecking(true)
                  setDnsError(null)
                  void adminApi
                    .checkBrandDomainDns(
                      activeBrand.id,
                      dkimSelector.trim() || 'inboxy'
                    )
                    .then(setDnsCheck)
                    .catch((err) =>
                      setDnsError(
                        err instanceof Error
                          ? err.message
                          : 'Unable to check DNS records.'
                      )
                    )
                    .finally(() => setDnsChecking(false))
                }}
              >
                <Globe className="mr-1.5 size-3.5" />
                {dnsChecking ? 'Checking...' : 'Check DNS'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {dnsError && (
              <Alert variant="destructive">
                <AlertDescription>{dnsError}</AlertDescription>
              </Alert>
            )}
            {dnsCheck ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>Domain:</span>
                  <span className="font-mono font-medium text-foreground">
                    {dnsCheck.domain}
                  </span>
                  <Badge variant="outline" className="uppercase">
                    {dnsCheck.overall_status}
                  </Badge>
                </div>
                {dnsCheck.records.map((rec) => (
                  <div
                    key={rec.record_type}
                    className="space-y-1.5 rounded-lg border p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {rec.record_type}{' '}
                        <span className="font-mono font-normal text-muted-foreground">
                          ({rec.hostname})
                        </span>
                      </span>
                      <Badge
                        variant={
                          rec.status === 'verified'
                            ? 'default'
                            : rec.status === 'missing'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {rec.status}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{rec.detail}</p>
                    <div className="rounded bg-muted/50 p-2 font-mono text-[11px]">
                      Expected: {rec.expected_value}
                    </div>
                    {rec.found_values.length > 0 && (
                      <div className="rounded bg-muted/30 p-2 font-mono text-[11px]">
                        Found: {rec.found_values.join(' | ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Click <strong>Check DNS</strong> to inspect SPF, DKIM, and
                DMARC records or generate copy-ready TXT instructions for your
                DNS provider.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {activeSection === 'brand-settings' && (
        <div className="max-w-4xl">
          <BrandDomainsWebhooksSection brand={activeBrand} />
        </div>
      )}

      {/* Add Subscriber Dialog */}
      <Dialog open={subscriberOpen} onOpenChange={setSubscriberOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Subscriber</DialogTitle>
            <DialogDescription>
              Add a contact to {activeBrand.brand_name}.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => void handleCreateSubscriber(e)}
            className="space-y-4"
          >
            {subscriberError && (
              <Alert variant="destructive">
                <AlertDescription>{subscriberError}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-1.5">
              <Label htmlFor={subNameId}>Name</Label>
              <Input
                id={subNameId}
                required
                minLength={2}
                value={subscriberForm.name}
                onChange={(e) =>
                  setSubscriberForm((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Jordan Lee"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={subEmailId}>Email</Label>
              <Input
                id={subEmailId}
                type="email"
                required
                value={subscriberForm.email}
                onChange={(e) =>
                  setSubscriberForm((prev) => ({
                    ...prev,
                    email: e.target.value,
                  }))
                }
                placeholder="jordan@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={subMobileId}>Mobile</Label>
              <Input
                id={subMobileId}
                type="tel"
                value={subscriberForm.mobile}
                onChange={(e) =>
                  setSubscriberForm((prev) => ({
                    ...prev,
                    mobile: e.target.value,
                  }))
                }
                placeholder="+1-555-0140"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={subListId}>List</Label>
                <Input
                  id={subListId}
                  required
                  value={subscriberForm.list_name}
                  onChange={(e) =>
                    setSubscriberForm((prev) => ({
                      ...prev,
                      list_name: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={subStatusId}>Status</Label>
                <Select
                  value={subscriberForm.status}
                  onValueChange={(value) => {
                    if (value) {
                      setSubscriberForm((prev) => ({
                        ...prev,
                        status: value as SubscriberStatus,
                      }))
                    }
                  }}
                >
                  <SelectTrigger id={subStatusId} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="unsubscribed">Unsubscribed</SelectItem>
                    <SelectItem value="unconfirmed">Unconfirmed</SelectItem>
                    <SelectItem value="bounced">Bounced</SelectItem>
                    <SelectItem value="spam">Spam</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubscriberOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={subscriberSubmitting}>
                {subscriberSubmitting ? 'Adding...' : 'Add Subscriber'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
