import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Server,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card'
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
import {
  adminApi,
  type SmtpEncryption,
  type SmtpProvider,
  type SmtpServer,
  type SmtpServerCreatePayload,
} from '@/lib/api'

interface SmtpServersSectionProps {
  onDataChanged: () => void
}

interface ProviderPreset {
  id: SmtpProvider
  label: string
  host: string
  port: number
  encryption: SmtpEncryption
  defaultRegion: string
  usernamePlaceholder: string
  suggestedUsername: string
  secretLabel: string
}

const SMTP_PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'amazon_ses',
    label: 'Amazon SES',
    host: 'email-smtp.us-east-1.amazonaws.com',
    port: 587,
    encryption: 'tls',
    defaultRegion: 'us-east-1',
    usernamePlaceholder: 'AKIAIOSFODNN7EXAMPLE (SMTP Username)',
    suggestedUsername: '',
    secretLabel: 'SMTP Password / Secret',
  },
  {
    id: 'sendgrid',
    label: 'SendGrid',
    host: 'smtp.sendgrid.net',
    port: 587,
    encryption: 'tls',
    defaultRegion: 'global',
    usernamePlaceholder: 'apikey',
    suggestedUsername: 'apikey',
    secretLabel: 'SendGrid API Key',
  },
  {
    id: 'mailgun',
    label: 'Mailgun',
    host: 'smtp.mailgun.org',
    port: 587,
    encryption: 'tls',
    defaultRegion: 'us',
    usernamePlaceholder: 'postmaster@mg.yourdomain.com',
    suggestedUsername: '',
    secretLabel: 'Mailgun SMTP Password',
  },
  {
    id: 'postmark',
    label: 'Postmark',
    host: 'smtp.postmarkapp.com',
    port: 587,
    encryption: 'tls',
    defaultRegion: 'global',
    usernamePlaceholder: 'Postmark Server API Token',
    suggestedUsername: '',
    secretLabel: 'Postmark Server Token',
  },
  {
    id: 'brevo',
    label: 'Brevo',
    host: 'smtp-relay.brevo.com',
    port: 587,
    encryption: 'tls',
    defaultRegion: 'eu',
    usernamePlaceholder: 'your-login@example.com',
    suggestedUsername: '',
    secretLabel: 'Brevo SMTP Key',
  },
  {
    id: 'resend',
    label: 'Resend',
    host: 'smtp.resend.com',
    port: 465,
    encryption: 'ssl',
    defaultRegion: 'global',
    usernamePlaceholder: 'resend',
    suggestedUsername: 'resend',
    secretLabel: 'Resend API Key',
  },
  {
    id: 'mailjet',
    label: 'Mailjet',
    host: 'in-v3.mailjet.com',
    port: 587,
    encryption: 'tls',
    defaultRegion: 'global',
    usernamePlaceholder: 'Mailjet API Key',
    suggestedUsername: '',
    secretLabel: 'Mailjet Secret Key',
  },
  {
    id: 'custom',
    label: 'Custom SMTP',
    host: '',
    port: 587,
    encryption: 'tls',
    defaultRegion: '',
    usernamePlaceholder: 'smtp-user@yourdomain.com',
    suggestedUsername: '',
    secretLabel: 'SMTP Password',
  },
]

const SES_REGIONS = [
  'us-east-1',
  'us-east-2',
  'us-west-1',
  'us-west-2',
  'eu-west-1',
  'eu-west-2',
  'eu-central-1',
  'ap-south-1',
  'ap-southeast-1',
  'ap-northeast-1',
]

function presetFor(provider: SmtpProvider): ProviderPreset {
  return (
    SMTP_PROVIDER_PRESETS.find((item) => item.id === provider) ??
    SMTP_PROVIDER_PRESETS[0]
  )
}

export function SmtpServersSection({ onDataChanged }: SmtpServersSectionProps) {
  const [servers, setServers] = useState<SmtpServer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  // Modal state for Add or Edit
  const [modalOpen, setModalOpen] = useState(false)
  const [editingServer, setEditingServer] = useState<SmtpServer | null>(null)
  const [form, setForm] = useState<SmtpServerCreatePayload>({
    name: 'Amazon SES Primary',
    provider: 'amazon_ses',
    host: 'email-smtp.us-east-1.amazonaws.com',
    port: 587,
    encryption: 'tls',
    region: 'us-east-1',
    username: '',
    password: '',
    from_email: '',
    rate_limit_per_hour: 10000,
    is_default: false,
    is_active: true,
  })
  const [showSecret, setShowSecret] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [testingId, setTestingId] = useState<number | null>(null)

  const nameId = useId()
  const hostId = useId()
  const portId = useId()
  const encryptionId = useId()
  const regionId = useId()
  const usernameId = useId()
  const secretId = useId()
  const fromEmailId = useId()
  const rateLimitId = useId()
  const defaultSwitchId = useId()
  const activeSwitchId = useId()

  const loadServers = useCallback(async () => {
    setLoading(true)
    try {
      const data = await adminApi.listSmtpServers()
      setServers(data.items)
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load SMTP servers'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadServers()
  }, [loadServers])

  function applyProviderPreset(provider: SmtpProvider) {
    const preset = presetFor(provider)
    setForm((prev) => ({
      ...prev,
      provider: preset.id,
      name:
        editingServer || prev.name.trim() !== ''
          ? prev.name
          : `${preset.label} Relay`,
      host: preset.host,
      port: preset.port,
      encryption: preset.encryption,
      region: preset.defaultRegion,
      username: preset.suggestedUsername || prev.username,
    }))
  }

  function openAddModal(provider: SmtpProvider = 'amazon_ses') {
    const preset = presetFor(provider)
    setEditingServer(null)
    setForm({
      name: `${preset.label} Relay`,
      provider: preset.id,
      host: preset.host,
      port: preset.port,
      encryption: preset.encryption,
      region: preset.defaultRegion,
      username: preset.suggestedUsername,
      password: '',
      from_email: '',
      rate_limit_per_hour: 10000,
      is_default: servers.length === 0,
      is_active: true,
    })
    setShowSecret(false)
    setFormError(null)
    setModalOpen(true)
  }

  function openEditModal(server: SmtpServer) {
    setEditingServer(server)
    setForm({
      name: server.name,
      provider: server.provider,
      host: server.host,
      port: server.port,
      encryption: server.encryption,
      region: server.region,
      username: server.username,
      password: '',
      from_email: server.from_email,
      rate_limit_per_hour: server.rate_limit_per_hour,
      is_default: server.is_default,
      is_active: server.is_active,
    })
    setShowSecret(false)
    setFormError(null)
    setModalOpen(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setSubmitting(true)
    try {
      const payload: SmtpServerCreatePayload = {
        ...form,
        password:
          form.password && form.password.trim() !== ''
            ? form.password.trim()
            : undefined,
      }
      if (editingServer) {
        const updated = await adminApi.updateSmtpServer(
          editingServer.id,
          payload
        )
        setBanner(`Updated SMTP server "${updated.name}".`)
      } else {
        const created = await adminApi.createSmtpServer(payload)
        setBanner(`Added SMTP server "${created.name}".`)
      }
      setModalOpen(false)
      await loadServers()
      onDataChanged()
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save SMTP server'
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleToggleActive(server: SmtpServer, nextActive: boolean) {
    setError(null)
    try {
      await adminApi.updateSmtpServer(server.id, {
        name: server.name,
        provider: server.provider,
        host: server.host,
        port: server.port,
        encryption: server.encryption,
        region: server.region,
        username: server.username,
        from_email: server.from_email,
        rate_limit_per_hour: server.rate_limit_per_hour,
        is_default: server.is_default,
        is_active: nextActive,
      })
      await loadServers()
      onDataChanged()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update SMTP status'
      )
    }
  }

  async function handleSetDefault(server: SmtpServer) {
    setError(null)
    try {
      await adminApi.setDefaultSmtpServer(server.id)
      setBanner(`Set "${server.name}" as default system SMTP relay.`)
      await loadServers()
      onDataChanged()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update default SMTP'
      )
    }
  }

  async function handleTestConnection(server: SmtpServer) {
    setTestingId(server.id)
    setError(null)
    setBanner(null)
    try {
      const result = await adminApi.testSmtpServer(server.id)
      if (result.ok) {
        setBanner(result.message)
      } else {
        setError(result.message)
      }
      onDataChanged()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'SMTP verification failed'
      )
    } finally {
      setTestingId(null)
    }
  }

  async function handleDelete(server: SmtpServer) {
    setError(null)
    try {
      await adminApi.deleteSmtpServer(server.id)
      setBanner(`Removed SMTP server "${server.name}".`)
      await loadServers()
      onDataChanged()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to remove SMTP server'
      )
    }
  }

  const activePreset = presetFor(form.provider)

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">SMTP Server Management</h2>
          <CardDescription>
            Add and edit SMTP relays including Amazon SES, SendGrid, Mailgun,
            Postmark, Brevo, Resend, Mailjet, or custom SMTP servers.
          </CardDescription>
        </div>

        <Button type="button" onClick={() => openAddModal('amazon_ses')}>
          <Plus className="size-4" aria-hidden="true" />
          <span>Add SMTP Server</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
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

        {/* Quick Add Provider Pills */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2.5">
          <span className="text-xs font-medium text-muted-foreground">
            Quick add:
          </span>
          {SMTP_PROVIDER_PRESETS.slice(0, 6).map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="xs"
              variant="outline"
              onClick={() => openAddModal(preset.id)}
            >
              <Plus className="size-3" aria-hidden="true" />
              <span>{preset.label}</span>
            </Button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : servers.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center">
            <Server
              className="mx-auto size-8 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-medium">
              No SMTP servers configured yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Connect Amazon SES or another SMTP provider to send campaigns and
              system emails.
            </p>
            <Button
              type="button"
              size="sm"
              className="mt-4"
              onClick={() => openAddModal('amazon_ses')}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add Amazon SES or SMTP Server</span>
            </Button>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Configured SMTP servers"
            className="admin-table-region rounded-md border"
          >
            <Table className="admin-responsive-table">
              <TableCaption className="sr-only">
                SMTP relay configurations for system email delivery
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Server &amp; Provider</TableHead>
                  <TableHead scope="col">Endpoint</TableHead>
                  <TableHead scope="col">Credentials</TableHead>
                  <TableHead scope="col">Active</TableHead>
                  <TableHead scope="col" className="text-right">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {servers.map((srv) => (
                  <TableRow key={srv.id}>
                    <TableCell scope="row">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{srv.name}</span>
                        {srv.is_default && (
                          <Badge className="gap-1">
                            <Star className="size-3" aria-hidden="true" />
                            <span>Default</span>
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="outline">
                          {presetFor(srv.provider).label}
                        </Badge>
                        {srv.region && <span>Region: {srv.region}</span>}
                      </div>
                    </TableCell>
                    <TableCell data-label="Endpoint" className="text-xs">
                      <p className="font-mono font-medium">
                        {srv.host}:{srv.port}
                      </p>
                      <p className="text-muted-foreground uppercase">
                        {srv.encryption === 'none'
                          ? 'No encryption'
                          : srv.encryption}
                        {srv.rate_limit_per_hour
                          ? ` · ${srv.rate_limit_per_hour.toLocaleString()}/hr`
                          : ''}
                      </p>
                    </TableCell>
                    <TableCell data-label="Credentials" className="text-xs">
                      <p className="font-mono">
                        {srv.username || '(no username)'}
                      </p>
                      <p className="text-muted-foreground">
                        {srv.has_password
                          ? `Secret: ${srv.password_masked}`
                          : 'No secret set'}
                      </p>
                    </TableCell>
                    <TableCell data-label="Active">
                      <Switch
                        checked={srv.is_active}
                        aria-label={`Toggle active state for ${srv.name}`}
                        onCheckedChange={(checked) =>
                          void handleToggleActive(srv, checked)
                        }
                      />
                    </TableCell>
                    <TableCell data-label="Actions" className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {!srv.is_default && (
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            onClick={() => void handleSetDefault(srv)}
                          >
                            Set Default
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={testingId === srv.id}
                          onClick={() => void handleTestConnection(srv)}
                        >
                          <ShieldCheck
                            className="size-3.5"
                            aria-hidden="true"
                          />
                          <span>
                            {testingId === srv.id ? 'Checking...' : 'Verify'}
                          </span>
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Edit ${srv.name}`}
                          onClick={() => openEditModal(srv)}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Delete ${srv.name}`}
                          onClick={() => void handleDelete(srv)}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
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

      {/* Add / Edit SMTP Server Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingServer
                ? `Edit SMTP Server — ${editingServer.name}`
                : 'Add SMTP Server'}
            </DialogTitle>
            <DialogDescription>
              Select a provider preset like Amazon SES, SendGrid, or Mailgun, or
              configure custom SMTP relay credentials.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="space-y-4"
          >
            {formError && (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            {/* Provider Selector Grid */}
            <div className="space-y-1.5">
              <Label>SMTP Service Provider</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SMTP_PROVIDER_PRESETS.map((preset) => {
                  const selected = form.provider === preset.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyProviderPreset(preset.id)}
                      className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        selected
                          ? 'border-primary bg-accent text-accent-foreground'
                          : 'hover:bg-muted/60'
                      }`}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={nameId}>Server Name</Label>
                <Input
                  id={nameId}
                  required
                  minLength={2}
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Amazon SES Production"
                />
              </div>

              {form.provider === 'amazon_ses' ? (
                <div className="space-y-1.5">
                  <Label htmlFor={regionId}>AWS Region</Label>
                  <Select
                    value={form.region || 'us-east-1'}
                    onValueChange={(value) => {
                      if (value) {
                        setForm((prev) => ({
                          ...prev,
                          region: value,
                          host: `email-smtp.${value}.amazonaws.com`,
                        }))
                      }
                    }}
                  >
                    <SelectTrigger id={regionId} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SES_REGIONS.map((reg) => (
                        <SelectItem key={reg} value={reg}>
                          {reg}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor={regionId}>Region / Endpoint Cluster</Label>
                  <Input
                    id={regionId}
                    value={form.region}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, region: e.target.value }))
                    }
                    placeholder="us / eu / global"
                  />
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor={hostId}>SMTP Host</Label>
                <Input
                  id={hostId}
                  required
                  value={form.host}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, host: e.target.value }))
                  }
                  placeholder="email-smtp.us-east-1.amazonaws.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={portId}>Port</Label>
                <Input
                  id={portId}
                  type="number"
                  required
                  min={1}
                  max={65535}
                  value={form.port}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      port: Number(e.target.value) || 587,
                    }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={encryptionId}>Encryption</Label>
                <Select
                  value={form.encryption}
                  onValueChange={(value) => {
                    if (
                      value === 'tls' ||
                      value === 'ssl' ||
                      value === 'none'
                    ) {
                      setForm((prev) => ({
                        ...prev,
                        encryption: value,
                        port:
                          value === 'ssl' && prev.port === 587
                            ? 465
                            : value === 'tls' && prev.port === 465
                              ? 587
                              : prev.port,
                      }))
                    }
                  }}
                >
                  <SelectTrigger id={encryptionId} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="tls">STARTTLS (TLS)</SelectItem>
                    <SelectItem value="ssl">SSL / TLS</SelectItem>
                    <SelectItem value="none">None</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={usernameId}>SMTP Username</Label>
                <Input
                  id={usernameId}
                  value={form.username}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, username: e.target.value }))
                  }
                  placeholder={activePreset.usernamePlaceholder}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={secretId}>{activePreset.secretLabel}</Label>
                <div className="relative">
                  <Input
                    id={secretId}
                    type={showSecret ? 'text' : 'password'}
                    value={form.password ?? ''}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, password: e.target.value }))
                    }
                    placeholder={
                      editingServer?.has_password
                        ? `${editingServer.password_masked} (leave blank to keep)`
                        : 'Enter SMTP password or API token'
                    }
                    className="pr-10"
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                    onClick={() => setShowSecret((prev) => !prev)}
                    className="absolute top-1/2 right-1 -translate-y-1/2"
                  >
                    {showSecret ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={fromEmailId}>
                  Default From Email (optional)
                </Label>
                <Input
                  id={fromEmailId}
                  type="email"
                  value={form.from_email}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, from_email: e.target.value }))
                  }
                  placeholder="mailer@yourdomain.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={rateLimitId}>
                  Hourly Sending Limit (optional)
                </Label>
                <Input
                  id={rateLimitId}
                  type="number"
                  min={1}
                  value={form.rate_limit_per_hour ?? ''}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      rate_limit_per_hour: e.target.value
                        ? Number(e.target.value)
                        : null,
                    }))
                  }
                  placeholder="10000"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border p-3">
                <Label htmlFor={defaultSwitchId} className="cursor-pointer">
                  Set as default SMTP server
                </Label>
                <Switch
                  id={defaultSwitchId}
                  checked={form.is_default}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, is_default: checked }))
                  }
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <Label htmlFor={activeSwitchId} className="cursor-pointer">
                  Enabled for sending
                </Label>
                <Switch
                  id={activeSwitchId}
                  checked={form.is_active}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, is_active: checked }))
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? 'Saving...'
                  : editingServer
                    ? 'Save Changes'
                    : 'Add SMTP Server'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
