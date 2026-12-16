import { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  MailOpen,
  MousePointerClick,
  RefreshCw,
  Send,
  Split,
  Trophy,
  UserMinus,
} from 'lucide-react'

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
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { adminApi, type Brand, type CampaignReport } from '@/lib/api'

interface CampaignReportPageProps {
  brand: Brand
  campaignId: number
  onBackToCampaigns: () => void
}

function statusVariant(
  status: string
): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'sent') return 'default'
  if (status === 'queued') return 'secondary'
  if (status === 'bounced' || status === 'complained' || status === 'failed') {
    return 'destructive'
  }
  return 'outline'
}

export function CampaignReportPage({
  brand,
  campaignId,
  onBackToCampaigns,
}: CampaignReportPageProps) {
  const [report, setReport] = useState<CampaignReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)

  const loadReport = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await adminApi.getCampaignReport(brand.id, campaignId)
      setReport(data)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load campaign report.'
      )
    } finally {
      setLoading(false)
    }
  }, [brand.id, campaignId])

  useEffect(() => {
    void loadReport()
  }, [loadReport])

  async function handleResendUnopened() {
    setBusyAction('resend')
    setError(null)
    setNotice(null)
    try {
      const res = await adminApi.resendCampaignToUnopened(brand.id, campaignId)
      setNotice(res.message)
      await loadReport()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to queue resend to unopened subscribers.'
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handlePickWinner(variant: 'A' | 'B') {
    setBusyAction(`winner-${variant}`)
    setError(null)
    setNotice(null)
    try {
      const res = await adminApi.pickCampaignAbWinner(
        brand.id,
        campaignId,
        variant
      )
      setNotice(res.message)
      await loadReport()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to select A/B winner.'
      )
    } finally {
      setBusyAction(null)
    }
  }

  if (loading && !report) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    )
  }

  if (error && !report) {
    return (
      <div className="space-y-4">
        <Button type="button" variant="outline" onClick={onBackToCampaigns}>
          <ArrowLeft className="mr-1.5 size-4" />
          Back to Campaigns
        </Button>
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Unable to load report</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    )
  }

  if (!report) return null

  const { campaign } = report

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onBackToCampaigns}
            >
              <ArrowLeft className="mr-1.5 size-4" />
              Back to Campaigns
            </Button>
            <Badge variant="outline">{brand.brand_name}</Badge>
            <Badge variant={statusVariant(campaign.status)}>
              {campaign.status}
            </Badge>
            {campaign.is_ab_test && (
              <Badge variant="secondary" className="gap-1">
                <Split className="size-3" />
                A/B Split Test
              </Badge>
            )}
          </div>
          <h1 className="text-xl font-semibold tracking-tight">
            {campaign.subject}
          </h1>
          <p className="text-sm text-muted-foreground">
            From {campaign.from_name || brand.from_name} &lt;
            {campaign.from_email || brand.from_email}&gt; · Recipients queued:{' '}
            {report.total_jobs}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadReport()}
            disabled={loading}
          >
            <RefreshCw className="mr-1.5 size-4" />
            Refresh
          </Button>
          <Button
            type="button"
            onClick={() => void handleResendUnopened()}
            disabled={busyAction !== null || report.unopened_count === 0}
          >
            <Send className="mr-1.5 size-4" />
            {busyAction === 'resend'
              ? 'Queuing...'
              : `Resend to Unopened (${report.unopened_count})`}
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert>
          <CheckCircle2 className="size-4" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Send className="size-3.5" /> Delivery Rate
            </CardDescription>
            <CardTitle className="text-2xl">
              {report.delivery_rate_pct.toFixed(1)}%
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {report.sent_count} sent · {report.queued_count} queued ·{' '}
            {report.failed_count} failed
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <MailOpen className="size-3.5" /> Open Rate
            </CardDescription>
            <CardTitle className="text-2xl">
              {report.open_rate_pct.toFixed(1)}%
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {report.unique_opens} unique / {report.total_opens} total opens
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <MousePointerClick className="size-3.5" /> Click Rate
            </CardDescription>
            <CardTitle className="text-2xl">
              {report.click_rate_pct.toFixed(1)}%
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {report.unique_clicks} unique clickers / {report.total_clicks} total
            clicks
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <UserMinus className="size-3.5" /> Bounces &amp; Opt-Outs
            </CardDescription>
            <CardTitle className="text-2xl">
              {report.bounced_count + report.unsubscribed_count}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {report.bounced_count} bounced · {report.unsubscribed_count}{' '}
            unsubscribed · {report.spam_count} spam
          </CardContent>
        </Card>
      </div>

      {report.ab_variants.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Split className="size-4" />
              A/B Split Test Performance
            </CardTitle>
            <CardDescription>
              Sample {campaign.ab_sample_percent ?? 20}% split · Winning
              metric: {(campaign.ab_winner_metric || 'open_rate').replace('_', ' ')}
              {campaign.ab_winner_variant
                ? ` · Selected Winner: Variant ${campaign.ab_winner_variant}`
                : ' · Pick the winning variant to queue remaining subscribers'}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {report.ab_variants.map((v) => {
              const isWinner = campaign.ab_winner_variant === v.variant
              return (
                <div
                  key={v.variant}
                  className={`rounded-xl border p-4 ${
                    isWinner ? 'border-primary bg-primary/5' : 'bg-muted/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant={isWinner ? 'default' : 'outline'}>
                        Variant {v.variant}
                      </Badge>
                      {isWinner && (
                        <Badge variant="default" className="gap-1">
                          <Trophy className="size-3" /> Winner
                        </Badge>
                      )}
                    </div>
                    {!campaign.ab_winner_variant && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={busyAction !== null}
                        onClick={() => void handlePickWinner(v.variant)}
                      >
                        <Trophy className="mr-1 size-3" />
                        Select Winner
                      </Button>
                    )}
                  </div>
                  <p className="mt-2 font-medium">{v.subject}</p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                    <div>
                      <span className="block font-medium text-foreground">
                        {v.sent_count}
                      </span>
                      Sampled
                    </div>
                    <div>
                      <span className="block font-medium text-foreground">
                        {v.open_rate_pct.toFixed(1)}% ({v.unique_opens})
                      </span>
                      Open rate
                    </div>
                    <div>
                      <span className="block font-medium text-foreground">
                        {v.click_rate_pct.toFixed(1)}% ({v.unique_clicks})
                      </span>
                      Click rate
                    </div>
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top Clicked Links</CardTitle>
            <CardDescription>
              Destination URLs ranked by total tracked link clicks
            </CardDescription>
          </CardHeader>
          <CardContent>
            {report.top_links.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No tracked link clicks recorded yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>URL</TableHead>
                    <TableHead className="text-right">Unique</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.top_links.map((link) => (
                    <TableRow key={link.destination_url}>
                      <TableCell className="max-w-xs truncate font-mono text-xs">
                        <a
                          href={link.destination_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          {link.destination_url}
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {link.unique_clicks}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {link.total_clicks}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recipient Delivery Log</CardTitle>
            <CardDescription>
              Latest 50 EmailSendJob deliveries and tracking events
            </CardDescription>
          </CardHeader>
          <CardContent>
            {report.recent_logs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No delivery jobs recorded for this campaign yet.
              </p>
            ) : (
              <div className="max-h-80 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Engagement</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.recent_logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell>
                          <div className="font-mono text-xs">
                            {log.recipient_email}
                          </div>
                          {log.variant && (
                            <span className="text-[10px] text-muted-foreground">
                              Variant {log.variant}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusVariant(log.status)}>
                            {log.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {log.clicked_at
                            ? 'Opened & Clicked'
                            : log.opened_at
                              ? 'Opened'
                              : log.last_error || (log.sent_at ? 'Delivered' : 'Pending')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
