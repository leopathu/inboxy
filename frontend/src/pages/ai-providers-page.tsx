import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Zap,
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
  type AiProvider,
  type AiProviderCreatePayload,
  type AiProviderPreset,
  type AiProviderType,
} from '@/lib/api'

interface AiProvidersPageProps {
  onDataChanged: () => void
}

const PROVIDER_ORDER: AiProviderType[] = [
  'openai',
  'anthropic',
  'aws_bedrock',
  'azure_foundry',
  'gemini',
  'custom',
]

const FALLBACK_PRESETS: Record<AiProviderType, AiProviderPreset> = {
  openai: {
    label: 'OpenAI',
    default_model: 'gpt-4o-mini',
    base_url: 'https://api.openai.com/v1',
    region: '',
    api_version: '',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1', 'o4-mini'],
  },
  anthropic: {
    label: 'Anthropic Claude',
    default_model: 'claude-3-5-sonnet-latest',
    base_url: 'https://api.anthropic.com',
    region: '',
    api_version: '',
    models: ['claude-3-5-sonnet-latest', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
  },
  aws_bedrock: {
    label: 'AWS Bedrock',
    default_model: 'anthropic.claude-3-5-sonnet-20241022-v2:0',
    base_url: '',
    region: 'us-east-1',
    api_version: '',
    models: [
      'anthropic.claude-3-5-sonnet-20241022-v2:0',
      'anthropic.claude-3-5-haiku-20241022-v1:0',
      'amazon.nova-pro-v1:0',
    ],
  },
  azure_foundry: {
    label: 'Azure AI Foundry',
    default_model: 'gpt-4o-mini',
    base_url: 'https://your-resource.services.ai.azure.com',
    region: '',
    api_version: '2024-10-21',
    models: ['gpt-4o-mini', 'gpt-4o', 'DeepSeek-R1'],
  },
  gemini: {
    label: 'Google Gemini',
    default_model: 'gemini-2.0-flash',
    base_url: 'https://generativelanguage.googleapis.com',
    region: '',
    api_version: '',
    models: ['gemini-2.0-flash', 'gemini-2.5-pro', 'gemini-1.5-pro'],
  },
  custom: {
    label: 'Custom OpenAI-Compatible',
    default_model: 'llama3.1',
    base_url: 'http://localhost:11434/v1',
    region: '',
    api_version: '',
    models: ['llama3.1', 'qwen2.5', 'mistral-small'],
  },
}

function defaultFormState(): AiProviderCreatePayload {
  return {
    name: 'OpenAI GPT-4o Mini',
    provider: 'openai',
    model_id: 'gpt-4o-mini',
    base_url: 'https://api.openai.com/v1',
    region: '',
    deployment_name: '',
    api_version: '',
    access_key_id: '',
    api_key: '',
    extra_secret: '',
    temperature: 0.4,
    max_tokens: 1200,
    is_default: true,
    is_active: true,
  }
}

export function AiProvidersPage({ onDataChanged }: AiProvidersPageProps) {
  const formId = useId()
  const [providers, setProviders] = useState<AiProvider[]>([])
  const [presets, setPresets] = useState<Record<AiProviderType, AiProviderPreset>>(FALLBACK_PRESETS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<AiProvider | null>(null)
  const [form, setForm] = useState<AiProviderCreatePayload>(() => defaultFormState())
  const [showKey, setShowKey] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [testingId, setTestingId] = useState<number | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [listRes, presetsRes] = await Promise.all([
        adminApi.listAiProviders(),
        adminApi.getAiProviderPresets().catch(() => null),
      ])
      setProviders(Array.isArray(listRes?.items) ? listRes.items : [])
      if (presetsRes && typeof presetsRes === 'object') {
        setPresets((prev) => {
          const merged = { ...prev }
          for (const key of PROVIDER_ORDER) {
            const incoming = (presetsRes as Record<string, Partial<AiProviderPreset>>)[key]
            if (incoming) {
              const fb = FALLBACK_PRESETS[key]
              merged[key] = {
                label: incoming.label || fb.label,
                default_model: incoming.default_model || fb.default_model,
                base_url: incoming.base_url ?? fb.base_url,
                region: incoming.region ?? fb.region,
                api_version: incoming.api_version ?? fb.api_version,
                models:
                  Array.isArray(incoming.models) && incoming.models.length > 0
                    ? incoming.models
                    : fb.models,
              }
            }
          }
          return merged
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI providers.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  function applyProviderPreset(nextProvider: AiProviderType) {
    const preset = presets[nextProvider] ?? FALLBACK_PRESETS[nextProvider]
    setForm((prev) => ({
      ...prev,
      provider: nextProvider,
      name: editing ? prev.name : preset.label,
      model_id: preset.default_model,
      base_url: preset.base_url,
      region: preset.region,
      api_version: preset.api_version,
      deployment_name: nextProvider === 'azure_foundry' ? prev.deployment_name || preset.default_model : '',
    }))
  }

  function openCreateDialog(presetKey: AiProviderType = 'openai') {
    const preset = presets[presetKey] ?? FALLBACK_PRESETS[presetKey]
    setEditing(null)
    setShowKey(false)
    setForm({
      name: preset.label,
      provider: presetKey,
      model_id: preset.default_model,
      base_url: preset.base_url,
      region: preset.region,
      deployment_name: presetKey === 'azure_foundry' ? preset.default_model : '',
      api_version: preset.api_version,
      access_key_id: '',
      api_key: '',
      extra_secret: '',
      temperature: 0.4,
      max_tokens: 1200,
      is_default: providers.length === 0,
      is_active: true,
    })
    setDialogOpen(true)
  }

  function openEditDialog(item: AiProvider) {
    setEditing(item)
    setShowKey(false)
    setForm({
      name: item.name,
      provider: item.provider,
      model_id: item.model_id,
      base_url: item.base_url,
      region: item.region,
      deployment_name: item.deployment_name,
      api_version: item.api_version,
      access_key_id: item.access_key_id,
      api_key: '',
      extra_secret: '',
      temperature: item.temperature,
      max_tokens: item.max_tokens,
      is_default: item.is_default,
      is_active: item.is_active,
    })
    setDialogOpen(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setFeedback(null)
    try {
      if (editing) {
        await adminApi.updateAiProvider(editing.id, form)
        setFeedback({ ok: true, text: `Updated AI provider "${form.name}".` })
      } else {
        await adminApi.createAiProvider(form)
        setFeedback({ ok: true, text: `Added AI provider "${form.name}".` })
      }
      setDialogOpen(false)
      await loadData()
      onDataChanged()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to save AI provider.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleTest(item: AiProvider) {
    setTestingId(item.id)
    setFeedback(null)
    try {
      const res = await adminApi.testAiProvider(item.id)
      setFeedback({ ok: res.ok, text: res.message })
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection test failed.',
      })
    } finally {
      setTestingId(null)
    }
  }

  async function handleSetDefault(item: AiProvider) {
    try {
      await adminApi.setDefaultAiProvider(item.id)
      setFeedback({ ok: true, text: `"${item.name}" is now the system default AI model.` })
      await loadData()
      onDataChanged()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to change default provider.',
      })
    }
  }

  async function handleDelete(item: AiProvider) {
    try {
      await adminApi.deleteAiProvider(item.id)
      setFeedback({ ok: true, text: `Deleted AI provider "${item.name}".` })
      await loadData()
      onDataChanged()
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to delete AI provider.',
      })
    }
  }

  const currentPreset = presets[form.provider] ?? FALLBACK_PRESETS[form.provider]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">AI Providers</h1>
          <p className="text-sm text-muted-foreground">
            Connect OpenAI, Anthropic Claude, AWS Bedrock, Azure AI Foundry, Google Gemini, or
            self-hosted OpenAI-compatible models for the AI Copilot and Content Studio.
          </p>
        </div>
        <Button type="button" onClick={() => openCreateDialog('openai')}>
          <Plus className="size-4" aria-hidden="true" />
          Add AI Provider
        </Button>
      </div>

      {/* Quick preset cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PROVIDER_ORDER.map((key) => {
          const p = presets[key] ?? FALLBACK_PRESETS[key]
          const count = providers.filter((item) => item.provider === key).length
          return (
            <Card key={key} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium">
                    <Sparkles className="size-4 text-primary" aria-hidden="true" />
                    <span>{p.label}</span>
                  </div>
                  <Badge variant={count > 0 ? 'default' : 'secondary'}>
                    {count > 0 ? `${count} connected` : 'Preset'}
                  </Badge>
                </div>
                <CardDescription className="truncate font-mono text-xs">
                  {p.default_model}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => openCreateDialog(key)}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Connect {p.label}
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>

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

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Configured Model Connections</h2>
              <p className="text-xs text-muted-foreground">
                Secrets are encrypted at rest and never exposed in full after saving.
              </p>
            </div>
            <Badge variant="outline">{providers.length} total</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : providers.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              No AI provider configured yet. Built-in rule-based Copilot actions still work offline;
              connect OpenAI, Claude, AWS Bedrock, or Azure AI Foundry above for full generative AI.
            </div>
          ) : (
            <Table>
              <TableCaption>Workspace AI model endpoints and credentials</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Model / Deployment</TableHead>
                  <TableHead>Credential</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {providers.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <span>{item.name}</span>
                        {item.is_default && (
                          <Badge variant="default" className="gap-1">
                            <Star className="size-3" aria-hidden="true" />
                            Default
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {(presets[item.provider] ?? FALLBACK_PRESETS[item.provider])?.label ||
                          item.provider}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {item.model_id}
                      {item.region ? ` (${item.region})` : ''}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {item.has_api_key ? item.api_key_masked || 'Configured' : 'None'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={item.is_active ? 'outline' : 'secondary'}>
                        {item.is_active ? 'Active' : 'Disabled'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={testingId === item.id}
                          onClick={() => handleTest(item)}
                        >
                          <Zap className="size-3.5" aria-hidden="true" />
                          {testingId === item.id ? 'Testing...' : 'Test'}
                        </Button>
                        {!item.is_default && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleSetDefault(item)}
                          >
                            Set Default
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Edit ${item.name}`}
                          onClick={() => openEditDialog(item)}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Delete ${item.name}`}
                          onClick={() => handleDelete(item)}
                        >
                          <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit AI Provider: ${editing.name}` : 'Connect AI Provider'}
            </DialogTitle>
            <DialogDescription>
              Configure model credentials and inference parameters. API keys stay encrypted on the
              server.
            </DialogDescription>
          </DialogHeader>

          <form id={formId} onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ai-provider-type">Provider</Label>
                <Select
                  value={form.provider}
                  onValueChange={(value) => {
                    if (value) {
                      applyProviderPreset(value as AiProviderType)
                    }
                  }}
                >
                  <SelectTrigger id="ai-provider-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVIDER_ORDER.map((k) => (
                      <SelectItem key={k} value={k}>
                        {(presets[k] ?? FALLBACK_PRESETS[k]).label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ai-provider-name">Connection Label</Label>
                <Input
                  id="ai-provider-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Claude Production"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ai-model-id">Model ID</Label>
              <Input
                id="ai-model-id"
                required
                value={form.model_id}
                onChange={(e) => setForm({ ...form, model_id: e.target.value })}
                placeholder={currentPreset.default_model}
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(currentPreset.models ?? []).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, model_id: m }))}
                    className="rounded border bg-muted/50 px-2 py-0.5 font-mono text-[11px] hover:bg-muted"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {(form.provider === 'openai' ||
              form.provider === 'anthropic' ||
              form.provider === 'gemini' ||
              form.provider === 'custom' ||
              form.provider === 'azure_foundry') && (
              <div className="space-y-1.5">
                <Label htmlFor="ai-base-url">
                  {form.provider === 'azure_foundry'
                    ? 'Azure Foundry / OpenAI Endpoint URL'
                    : 'Base URL (optional)'}
                </Label>
                <Input
                  id="ai-base-url"
                  value={form.base_url ?? ''}
                  required={form.provider === 'azure_foundry' || form.provider === 'custom'}
                  onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                  placeholder={currentPreset.base_url || 'https://api.openai.com/v1'}
                />
              </div>
            )}

            {form.provider === 'azure_foundry' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ai-deployment">Deployment Name</Label>
                  <Input
                    id="ai-deployment"
                    value={form.deployment_name ?? ''}
                    onChange={(e) => setForm({ ...form, deployment_name: e.target.value })}
                    placeholder="gpt-4o-mini"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ai-api-ver">API Version</Label>
                  <Input
                    id="ai-api-ver"
                    value={form.api_version ?? ''}
                    onChange={(e) => setForm({ ...form, api_version: e.target.value })}
                    placeholder="2024-10-21"
                  />
                </div>
              </div>
            )}

            {form.provider === 'aws_bedrock' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ai-aws-region">AWS Region</Label>
                  <Input
                    id="ai-aws-region"
                    required
                    value={form.region ?? ''}
                    onChange={(e) => setForm({ ...form, region: e.target.value })}
                    placeholder="us-east-1"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ai-aws-akid">AWS Access Key ID</Label>
                  <Input
                    id="ai-aws-akid"
                    required={!editing}
                    value={form.access_key_id ?? ''}
                    onChange={(e) => setForm({ ...form, access_key_id: e.target.value })}
                    placeholder="AKIA..."
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="ai-api-key">
                {form.provider === 'aws_bedrock' ? 'AWS Secret Access Key' : 'API Key'}
                {editing?.has_api_key ? ' (leave blank to keep existing)' : ''}
              </Label>
              <div className="relative">
                <Input
                  id="ai-api-key"
                  type={showKey ? 'text' : 'password'}
                  value={form.api_key ?? ''}
                  required={!editing}
                  onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                  placeholder={editing?.has_api_key ? editing.api_key_masked : 'Enter secret key'}
                  className="pr-10"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="absolute right-0 top-0 h-full px-3"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? 'Hide key' : 'Reveal key'}
                >
                  {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ai-temp">Temperature</Label>
                <Input
                  id="ai-temp"
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={form.temperature ?? 0.4}
                  onChange={(e) =>
                    setForm({ ...form, temperature: Number(e.target.value) || 0.4 })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ai-max-tokens">Max Tokens</Label>
                <Input
                  id="ai-max-tokens"
                  type="number"
                  min="100"
                  max="16000"
                  value={form.max_tokens ?? 1200}
                  onChange={(e) =>
                    setForm({ ...form, max_tokens: Number(e.target.value) || 1200 })
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Set as System Default</p>
                <p className="text-xs text-muted-foreground">
                  Used across Copilot & Content Studio unless a Brand selects its own model.
                </p>
              </div>
              <Switch
                checked={Boolean(form.is_default)}
                onCheckedChange={(checked) => setForm({ ...form, is_default: checked })}
              />
            </div>

            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Active</p>
                <p className="text-xs text-muted-foreground">
                  Disable temporarily without deleting credentials.
                </p>
              </div>
              <Switch
                checked={form.is_active ?? true}
                onCheckedChange={(checked) => setForm({ ...form, is_active: checked })}
              />
            </div>
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form={formId} disabled={submitting}>
              {submitting ? 'Saving...' : editing ? 'Save Changes' : 'Save Provider'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
