import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Code2, Send, Zap } from 'lucide-react'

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import {
  adminApi,
  type Brand,
  type BrandTemplate,
  type TransactionalJob,
} from '@/lib/api'

interface BrandTransactionalSectionProps {
  brand: Brand
}

export function BrandTransactionalSection({ brand }: BrandTransactionalSectionProps) {
  const [templates, setTemplates] = useState<BrandTemplate[]>([])
  const [logs, setLogs] = useState<TransactionalJob[]>([])
  const [loading, setLoading] = useState(true)

  const [toEmail, setToEmail] = useState('')
  const [templateId, setTemplateId] = useState<string>('custom')
  const [subject, setSubject] = useState('Your verification code is {{otp}}')
  const [bodyHtml, setBodyHtml] = useState(
    '<p>Hi {{name}},</p><p>Your one-time verification code is <strong>{{otp}}</strong>.</p>'
  )
  const [variablesJson, setVariablesJson] = useState('{"name":"Alex","otp":"482910"}')
  const [idempotencyKey, setIdempotencyKey] = useState('')

  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [tplRes, logRes] = await Promise.all([
        adminApi.listBrandTemplates(brand.id),
        adminApi.listTransactionalLogs(brand.id, 50),
      ])
      setTemplates(tplRes.items)
      setLogs(logRes)
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to load transactional logs.',
      })
    } finally {
      setLoading(false)
    }
  }, [brand.id])

  useEffect(() => {
    void loadData()
  }, [loadData])

  async function handleSend(e: FormEvent) {
    e.preventDefault()
    setSending(true)
    setFeedback(null)
    let parsedVars: Record<string, string> = {}
    try {
      const raw = JSON.parse(variablesJson || '{}')
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        parsedVars = Object.fromEntries(
          Object.entries(raw).map(([k, v]) => [k, String(v)])
        )
      }
    } catch {
      setFeedback({ ok: false, text: 'Variables must be valid JSON object key/value pairs.' })
      setSending(false)
      return
    }

    try {
      const res = await adminApi.sendTransactionalEmail({
        brand_id: brand.id,
        to: toEmail.trim(),
        template_id: templateId !== 'custom' ? Number(templateId) : null,
        subject: subject.trim(),
        body_html: templateId !== 'custom' ? '' : bodyHtml,
        variables: parsedVars,
        idempotency_key: idempotencyKey.trim(),
      })
      setFeedback({
        ok: true,
        text: res.deduplicated
          ? `Deduplicated existing job #${res.job_id} (${res.send_uuid}) via idempotency key.`
          : `Queued high-priority transactional job #${res.job_id} (${res.send_uuid}).`,
      })
      await loadData()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to send transactional email.',
      })
    } finally {
      setSending(false)
    }
  }

  const curlExample = `curl -X POST "${window.location.origin}/api/v1/transactional/send" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: YOUR_SYSTEM_API_KEY" \\
  -d '{"brand_id": ${brand.id}, "to": "user@example.com", "subject": "Receipt {{order_id}}", "variables": {"order_id": "INV-1042"}, "body_html": "<p>Thank you!</p>", "idempotency_key": "inv-1042"}'`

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

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Zap className="size-4 text-primary" aria-hidden="true" />
              Send Transactional Email
            </CardTitle>
            <CardDescription>
              Priority queue jumps ahead of bulk campaigns, enforces blocklists, supports{' '}
              <code>{'{{var}}'}</code> substitution and idempotency keys.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSend} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tx-to">Recipient Email</Label>
                  <Input
                    id="tx-to"
                    type="email"
                    required
                    value={toEmail}
                    onChange={(e) => setToEmail(e.target.value)}
                    placeholder="customer@example.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tx-template">Saved Template (Optional)</Label>
                  <Select
                    value={templateId}
                    onValueChange={(value) => {
                      if (!value) return
                      setTemplateId(value)
                      if (value !== 'custom') {
                        const found = templates.find((t) => String(t.id) === value)
                        if (found) setSubject(found.subject)
                      }
                    }}
                  >
                    <SelectTrigger id="tx-template">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="custom">Inline Subject & HTML</SelectItem>
                      {templates.map((tpl) => (
                        <SelectItem key={tpl.id} value={String(tpl.id)}>
                          {tpl.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tx-subject">Subject</Label>
                  <Input
                    id="tx-subject"
                    required={templateId === 'custom'}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tx-idem">Idempotency Key (Optional)</Label>
                  <Input
                    id="tx-idem"
                    value={idempotencyKey}
                    onChange={(e) => setIdempotencyKey(e.target.value)}
                    placeholder="otp-req-9871"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tx-vars">Template Variables (JSON)</Label>
                <Input
                  id="tx-vars"
                  className="font-mono text-xs"
                  value={variablesJson}
                  onChange={(e) => setVariablesJson(e.target.value)}
                />
              </div>

              {templateId === 'custom' && (
                <div className="space-y-1.5">
                  <Label htmlFor="tx-body">HTML Body</Label>
                  <textarea
                    id="tx-body"
                    rows={4}
                    className="border-input bg-background w-full rounded-md border px-3 py-2 font-mono text-xs"
                    value={bodyHtml}
                    onChange={(e) => setBodyHtml(e.target.value)}
                  />
                </div>
              )}

              <Button type="submit" disabled={sending}>
                <Send className="size-4" aria-hidden="true" />
                {sending ? 'Queuing...' : 'Send Transactional Email'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Code2 className="size-4" aria-hidden="true" />
              REST API Quickstart
            </CardTitle>
            <CardDescription>
              Authenticate from backend services using the <code>X-API-Key</code> header from
              System Settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">
              {curlExample}
            </pre>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void navigator.clipboard.writeText(curlExample)}
            >
              Copy cURL Snippet
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Recent Transactional Deliveries</CardTitle>
              <CardDescription>Latest 50 transactional jobs dispatched for {brand.brand_name}.</CardDescription>
            </div>
            <Badge variant="outline">{logs.length} logs</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : logs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No transactional messages sent yet.
            </p>
          ) : (
            <Table>
              <TableCaption>Transactional send queue and tracking telemetry</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Recipient</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Attempts</TableHead>
                  <TableHead>Opened</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell className="font-medium">{job.recipient_email}</TableCell>
                    <TableCell>{job.subject}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          job.status === 'sent'
                            ? 'default'
                            : job.status === 'failed'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {job.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{job.attempts}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {job.opened_at ? 'Opened' : '—'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(job.created_at).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
