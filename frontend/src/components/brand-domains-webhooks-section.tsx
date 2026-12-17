import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook,
} from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  adminApi,
  type Brand,
  type BrandSendingDomain,
  type BrandWebhookEndpoint,
  type WebhookDeliveryLog,
} from '@/lib/api'

interface BrandDomainsWebhooksSectionProps {
  brand: Brand
}

const ALL_WEBHOOK_EVENTS = [
  'subscriber.created',
  'subscriber.confirmed',
  'subscriber.unsubscribed',
  'campaign.sent',
  'email.opened',
  'email.clicked',
  'email.bounced',
  'email.complained',
]

export function BrandDomainsWebhooksSection({ brand }: BrandDomainsWebhooksSectionProps) {
  const defaultDomain = brand.from_email.includes('@')
    ? brand.from_email.split('@')[1]
    : ''

  const [domains, setDomains] = useState<BrandSendingDomain[]>([])
  const [domainInput, setDomainInput] = useState(defaultDomain)
  const [selectorInput, setSelectorInput] = useState('inboxy')
  const [trackingDomainInput, setTrackingDomainInput] = useState('')
  const [savingDomain, setSavingDomain] = useState(false)

  const [webhooks, setWebhooks] = useState<BrandWebhookEndpoint[]>([])
  const [webhookLogs, setWebhookLogs] = useState<WebhookDeliveryLog[]>([])
  const [whUrl, setWhUrl] = useState('')
  const [whDesc, setWhDesc] = useState('')
  const [whEvents, setWhEvents] = useState<string[]>([
    'subscriber.created',
    'email.opened',
    'email.clicked',
    'email.bounced',
  ])
  const [savingWh, setSavingWh] = useState(false)

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const loadAll = useCallback(async () => {
    try {
      const [domList, whList, whLogs] = await Promise.all([
        adminApi.listBrandDomains(brand.id),
        adminApi.listBrandWebhooks(brand.id),
        adminApi.listBrandWebhookLogs(brand.id),
      ])
      setDomains(domList)
      setWebhooks(whList)
      setWebhookLogs(whLogs)
    } catch {
      // handled per action
    }
  }, [brand.id])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  async function handleSaveDomain(e: FormEvent) {
    e.preventDefault()
    if (!domainInput.trim()) return
    setSavingDomain(true)
    setFeedback(null)
    try {
      const saved = await adminApi.upsertBrandDomain(brand.id, {
        domain: domainInput.trim(),
        dkim_selector: selectorInput.trim() || 'inboxy',
        tracking_domain: trackingDomainInput.trim(),
      })
      setFeedback({
        ok: true,
        text: `Generated 2048-bit RSA DKIM key for ${saved.dkim_selector}._domainkey.${saved.domain}.`,
      })
      await loadAll()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to save sending domain.',
      })
    } finally {
      setSavingDomain(false)
    }
  }

  async function handleRotateDkim(dom: BrandSendingDomain) {
    try {
      await adminApi.rotateBrandDkim(brand.id, dom.id)
      setFeedback({ ok: true, text: `Rotated 2048-bit DKIM key for ${dom.domain}.` })
      await loadAll()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to rotate DKIM key.',
      })
    }
  }

  async function handleDeleteDomain(dom: BrandSendingDomain) {
    try {
      await adminApi.deleteBrandDomain(brand.id, dom.id)
      await loadAll()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to remove sending domain.',
      })
    }
  }

  async function handleCreateWebhook(e: FormEvent) {
    e.preventDefault()
    if (!whUrl.trim()) return
    setSavingWh(true)
    setFeedback(null)
    try {
      await adminApi.createBrandWebhook(brand.id, {
        url: whUrl.trim(),
        description: whDesc.trim(),
        events: whEvents.length > 0 ? whEvents : ['*'],
        is_active: true,
      })
      setWhUrl('')
      setWhDesc('')
      setFeedback({
        ok: true,
        text: 'Added outbound webhook endpoint with auto-generated HMAC-SHA256 signing secret.',
      })
      await loadAll()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to create webhook.',
      })
    } finally {
      setSavingWh(false)
    }
  }

  async function handleTestWebhook(ep: BrandWebhookEndpoint) {
    try {
      await adminApi.testBrandWebhook(brand.id, ep.id)
      setFeedback({ ok: true, text: `Sent signed test webhook ping to ${ep.url}.` })
      await loadAll()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Webhook test failed.',
      })
    }
  }

  async function handleToggleWebhook(ep: BrandWebhookEndpoint, nextActive: boolean) {
    try {
      await adminApi.updateBrandWebhook(brand.id, ep.id, {
        url: ep.url,
        description: ep.description,
        events: ep.events,
        is_active: nextActive,
      })
      await loadAll()
    } catch {
      // ignore
    }
  }

  async function handleDeleteWebhook(ep: BrandWebhookEndpoint) {
    try {
      await adminApi.deleteBrandWebhook(brand.id, ep.id)
      await loadAll()
    } catch {
      // ignore
    }
  }

  function toggleEventChip(ev: string) {
    setWhEvents((prev) =>
      prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]
    )
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <Alert variant={feedback.ok ? 'default' : 'destructive'}>
          {feedback.ok ? (
            <CheckCircle2 className="size-4" aria-hidden="true" />
          ) : (
            <AlertCircle className="size-4" aria-hidden="true" />
          )}
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      )}

      {/* DKIM Keys & Custom CNAME Tracking Domains */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-primary" aria-hidden="true" />
            2048-Bit RSA DKIM Signing & Custom Tracking Domains
          </CardTitle>
          <CardDescription>
            Automatically signs outbound emails with RFC 6376 DKIM-Signature headers and rewrites
            open/click URLs onto your branded CNAME domain.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSaveDomain} className="grid gap-3 sm:grid-cols-4 items-end">
            <div className="space-y-1">
              <Label htmlFor="dkim-domain">Sending Domain</Label>
              <Input
                id="dkim-domain"
                required
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="yourdomain.com"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dkim-selector">DKIM Selector</Label>
              <Input
                id="dkim-selector"
                required
                value={selectorInput}
                onChange={(e) => setSelectorInput(e.target.value)}
                placeholder="inboxy"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tracking-cname">Custom Tracking CNAME</Label>
              <Input
                id="tracking-cname"
                value={trackingDomainInput}
                onChange={(e) => setTrackingDomainInput(e.target.value)}
                placeholder="trk.yourdomain.com"
              />
            </div>
            <Button type="submit" disabled={savingDomain}>
              <Plus className="size-4" aria-hidden="true" />
              {savingDomain ? 'Generating...' : 'Provision DKIM'}
            </Button>
          </form>

          {domains.length > 0 && (
            <div className="space-y-3">
              {domains.map((dom) => (
                <div key={dom.id} className="rounded-lg border p-3.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{dom.domain}</span>
                      <Badge variant="outline">
                        {dom.dkim_selector}._domainkey.{dom.domain}
                      </Badge>
                      {dom.tracking_domain && (
                        <Badge variant="secondary">Tracking: {dom.tracking_domain}</Badge>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => void handleRotateDkim(dom)}
                      >
                        <RefreshCw className="size-3" aria-hidden="true" />
                        Rotate Key
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => void handleDeleteDomain(dom)}
                      >
                        <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="text-muted-foreground font-medium">DNS TXT Record Value:</p>
                    <pre className="overflow-x-auto rounded bg-muted/40 p-2 font-mono text-[11px] break-all whitespace-pre-wrap">
                      {dom.dkim_dns_txt}
                    </pre>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Outbound Webhooks & Delivery Logs */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Webhook className="size-4 text-primary" aria-hidden="true" />
            Outbound Webhooks (HMAC-SHA256)
          </CardTitle>
          <CardDescription>
            Receive signed JSON events via <code>X-Inboxy-Signature</code> whenever subscribers sign
            up, confirm, open, click, bounce, or unsubscribe.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleCreateWebhook} className="space-y-3 rounded-lg border p-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="wh-url">Endpoint URL</Label>
                <Input
                  id="wh-url"
                  type="url"
                  required
                  value={whUrl}
                  onChange={(e) => setWhUrl(e.target.value)}
                  placeholder="https://api.yourapp.com/webhooks/inboxy"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="wh-desc">Description</Label>
                <Input
                  id="wh-desc"
                  value={whDesc}
                  onChange={(e) => setWhDesc(e.target.value)}
                  placeholder="CRM & Billing sync"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Subscribed Events</Label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_WEBHOOK_EVENTS.map((ev) => {
                  const selected = whEvents.includes(ev)
                  return (
                    <button
                      key={ev}
                      type="button"
                      onClick={() => toggleEventChip(ev)}
                      className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
                        selected
                          ? 'border-primary bg-primary/10 text-primary font-medium'
                          : 'bg-muted/30 text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {ev}
                    </button>
                  )
                })}
              </div>
            </div>

            <Button type="submit" size="sm" disabled={savingWh}>
              <Plus className="size-3.5" aria-hidden="true" />
              {savingWh ? 'Adding...' : 'Add Webhook Endpoint'}
            </Button>
          </form>

          {webhooks.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Endpoint</TableHead>
                  <TableHead>Events</TableHead>
                  <TableHead>Secret</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {webhooks.map((ep) => (
                  <TableRow key={ep.id}>
                    <TableCell>
                      <p className="font-mono text-xs">{ep.url}</p>
                      {ep.description && (
                        <p className="text-[11px] text-muted-foreground">{ep.description}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {ep.events.map((ev) => (
                          <Badge key={ev} variant="secondary" className="text-[10px]">
                            {ev}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {ep.signing_secret_masked}
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={ep.is_active}
                        onCheckedChange={(checked) => void handleToggleWebhook(ep, checked)}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => void handleTestWebhook(ep)}
                        >
                          <Send className="size-3" aria-hidden="true" />
                          Ping
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => void handleDeleteWebhook(ep)}
                        >
                          <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {webhookLogs.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Recent Webhook Delivery Attempts
              </p>
              <div className="max-h-56 overflow-y-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Event</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>HTTP</TableHead>
                      <TableHead>Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {webhookLogs.slice(0, 15).map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="font-mono text-xs">{log.event_type}</TableCell>
                        <TableCell>
                          <Badge variant={log.status === 'delivered' ? 'default' : 'destructive'}>
                            {log.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">{log.response_status ?? 'ERR'}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(log.created_at).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
