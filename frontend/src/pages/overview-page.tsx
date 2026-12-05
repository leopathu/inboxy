import { useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Shield,
  Users,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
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
import type { DashboardOverview } from '@/lib/api'

interface OverviewPageProps {
  overview: DashboardOverview | null
  loading: boolean
  error: string | null
  onNavigateUsers: () => void
  onNavigateActivity: () => void
  onRetry: () => void
}

const trafficChartConfig = {
  requests: {
    label: 'API Requests',
    color: 'var(--chart-1)',
  },
  errors: {
    label: 'Errors',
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

function formatTimeAgo(isoTimestamp: string): string {
  const diffMs = Date.now() - new Date(isoTimestamp).getTime()
  const mins = Math.max(1, Math.floor(diffMs / 60000))
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export function OverviewPage({
  overview,
  loading,
  error,
  onNavigateUsers,
  onNavigateActivity,
  onRetry,
}: OverviewPageProps) {
  const [trafficTab, setTrafficTab] = useState<'chart' | 'table'>('chart')

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="size-4" aria-hidden="true" />
        <AlertTitle>Unable to load overview</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Admin Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            Real-time metrics, traffic volume, and access posture from FastAPI.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onNavigateActivity}>
            <Activity className="size-4" aria-hidden="true" />
            <span>Audit Logs</span>
          </Button>
          <Button type="button" size="sm" onClick={onNavigateUsers}>
            <Users className="size-4" aria-hidden="true" />
            <span>Manage Users</span>
          </Button>
        </div>
      </div>

      {/* KPI Metrics Grid */}
      <section aria-label="Key performance indicators">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {loading || !overview
            ? Array.from({ length: 4 }).map((_, index) => (
                <Card key={index}>
                  <CardHeader className="pb-2">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-8 w-20" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-3 w-40" />
                  </CardContent>
                </Card>
              ))
            : overview.metrics.map((metric) => (
                <Card key={metric.key}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardDescription>{metric.label}</CardDescription>
                      <Badge
                        variant={
                          metric.trend === 'up'
                            ? 'secondary'
                            : metric.trend === 'down'
                              ? 'outline'
                              : 'destructive'
                        }
                        className="gap-1 font-normal"
                      >
                        {metric.trend === 'up' && (
                          <ArrowUpRight className="size-3" aria-hidden="true" />
                        )}
                        {metric.trend === 'down' && (
                          <ArrowDownRight className="size-3" aria-hidden="true" />
                        )}
                        {metric.delta}
                      </Badge>
                    </div>
                    <CardTitle className="text-3xl font-semibold tabular-nums">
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

      {/* Main Content Grid: Chart + Role Breakdown */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold">API Traffic (14 Days)</h2>
              <CardDescription>
                Daily authenticated requests versus gateway errors
              </CardDescription>
            </div>
            <Tabs
              value={trafficTab}
              onValueChange={(value) => {
                if (value === 'chart' || value === 'table') setTrafficTab(value)
              }}
            >
              <TabsList aria-label="Traffic data view">
                <TabsTrigger value="chart">Chart</TabsTrigger>
                <TabsTrigger value="table">Data Table</TabsTrigger>
              </TabsList>
              <TabsContent value="chart" className="hidden" />
              <TabsContent value="table" className="hidden" />
            </Tabs>
          </CardHeader>
          <CardContent>
            {loading || !overview ? (
              <Skeleton className="h-[260px] w-full rounded-lg" />
            ) : trafficTab === 'chart' ? (
              <figure className="space-y-2">
                <ChartContainer
                  config={trafficChartConfig}
                  className="h-[260px] w-full"
                >
                  <AreaChart
                    data={overview.traffic}
                    margin={{ left: 4, right: 12, top: 8, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="fillRequests" x1="0" y1="0" x2="0" y2="1">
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
                      width={44}
                    />
                    <ChartTooltip
                      cursor={false}
                      content={
                        <ChartTooltipContent
                          labelFormatter={(value) => formatShortDate(String(value))}
                        />
                      }
                    />
                    <Area
                      dataKey="requests"
                      type="monotone"
                      fill="url(#fillRequests)"
                      stroke="var(--color-requests)"
                      strokeWidth={2}
                    />
                    <Area
                      dataKey="errors"
                      type="monotone"
                      fill="var(--color-errors)"
                      fillOpacity={0.18}
                      stroke="var(--color-errors)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ChartContainer>
                <figcaption className="text-xs text-muted-foreground">
                  14-day request throughput trend. Switch to Data Table for exact daily figures.
                </figcaption>
              </figure>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Daily API traffic metrics"
                className="admin-table-region max-h-[280px] rounded-md border"
              >
                <Table className="admin-responsive-table">
                  <TableCaption className="sr-only">
                    14-day API request and error counts
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Date</TableHead>
                      <TableHead scope="col" className="text-right">
                        Requests
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        Errors
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {overview.traffic.map((point) => (
                      <TableRow key={point.date}>
                        <TableCell scope="row" className="font-medium">
                          {formatShortDate(point.date)}
                        </TableCell>
                        <TableCell
                          data-label="Requests"
                          className="text-right tabular-nums"
                        >
                          {point.requests.toLocaleString()}
                        </TableCell>
                        <TableCell
                          data-label="Errors"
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

        {/* Role Distribution & Security Summary */}
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">Access Distribution</h2>
            <CardDescription>
              Workspace seat allocation by permission tier
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {loading || !overview ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <>
                {(['admin', 'editor', 'viewer'] as const).map((role) => {
                  const count = overview.role_breakdown[role] ?? 0
                  const total = Math.max(
                    1,
                    Object.values(overview.role_breakdown).reduce((a, b) => a + b, 0)
                  )
                  const pct = Math.round((count / total) * 100)
                  return (
                    <div key={role} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium capitalize">{role}s</span>
                        <span className="text-muted-foreground tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}

                <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2 font-medium text-foreground">
                    <Shield className="size-4 text-emerald-500" aria-hidden="true" />
                    <span>Zero-Trust Guardrails Active</span>
                  </div>
                  <p className="mt-1">
                    All role updates and member deletions are automatically recorded in the audit log.
                  </p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Recent Activity</h2>
            <CardDescription>
              Latest administrative events logged by the backend
            </CardDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onNavigateActivity}>
            View all
          </Button>
        </CardHeader>
        <CardContent>
          {loading || !overview ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <ul className="divide-y">
              {overview.recent_activity.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <CheckCircle2
                      className={`mt-0.5 size-4 shrink-0 ${
                        event.status === 'failed'
                          ? 'text-destructive'
                          : event.status === 'warning'
                            ? 'text-amber-500'
                            : 'text-emerald-500'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {event.action}{' '}
                        <span className="font-normal text-muted-foreground">
                          on {event.target}
                        </span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {event.actor_name} ({event.actor_email})
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        event.status === 'failed'
                          ? 'destructive'
                          : event.status === 'warning'
                            ? 'outline'
                            : 'secondary'
                      }
                      className="capitalize"
                    >
                      {event.status}
                    </Badge>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatTimeAgo(event.created_at)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
