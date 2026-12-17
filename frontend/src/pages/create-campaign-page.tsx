import {
  useEffect,
  useId,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Eye,
  LayoutGrid,
  Link2,
  Monitor,
  Moon,
  Paperclip,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Split,
  Sun,
  Trash2,
} from 'lucide-react'

import {
  BlockEmailBuilder,
  compileBlocksToHtml,
  DEFAULT_EMAIL_BLOCKS,
} from '@/components/block-email-builder'
import {
  RichTokenEditor,
  type EditorToken,
} from '@/components/rich-token-editor'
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
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  adminApi,
  type AbWinnerMetric,
  type Brand,
  type BrandCampaignCreatePayload,
  type BrandCustomFieldRef,
  type BrandList,
  type BrandTemplate,
  type CampaignAttachment,
  type CampaignStatus,
} from '@/lib/api'

interface CreateCampaignPageProps {
  brand: Brand
  onBackToCampaigns: () => void
  onOpenLists: () => void
  onCreated: () => void
}

const DEFAULT_CAMPAIGN_BODY = `<p>Hi [Name,fallback=there],</p><p>Welcome to our [currentmonth] [currentyear] update from <strong>${'{Brand}'}</strong>! Today is [currentday], [currentmonth] [currentdaynumber], [currentyear].</p><p>You can read this message online anytime: <a href="[webversion]">View web version</a>.</p><p>No longer wish to receive these emails? <a href="[unsubscribe]">Unsubscribe here</a>.</p>`

const CORE_TOKENS: EditorToken[] = [
  { token: '[webversion]', label: 'Web version URL' },
  { token: '[unsubscribe]', label: 'Unsubscribe URL' },
  { token: '[Name,fallback=]', label: 'Name with fallback' },
  { token: '[Name]', label: 'Name' },
  { token: '[Email]', label: 'Email' },
  { token: '[currentdaynumber]', label: 'Day (01–31)' },
  { token: '[currentday]', label: 'Day name' },
  { token: '[currentmonthnumber]', label: 'Month (01–12)' },
  { token: '[currentmonth]', label: 'Month name' },
  { token: '[currentyear]', label: 'Year (YYYY)' },
]

const PERSONALIZATION_DOCS: Array<{ description: string; tags: string[] }> = [
  { description: 'Name:', tags: ['[Name,fallback=]', '[Name]'] },
  { description: 'Email:', tags: ['[Email]'] },
  {
    description: 'Two digit day of the month (eg. 01 to 31):',
    tags: ['[currentdaynumber]'],
  },
  {
    description: 'A full textual representation of the day (eg. Friday):',
    tags: ['[currentday]'],
  },
  {
    description: 'Two digit representation of the month (eg. 01 to 12):',
    tags: ['[currentmonthnumber]'],
  },
  { description: 'Full month name (eg. May):', tags: ['[currentmonth]'] },
  {
    description: 'Four digit representation of the year (eg. 2014):',
    tags: ['[currentyear]'],
  },
]

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function extractLinksFromHtml(html: string): string[] {
  const matches = html.matchAll(/href=["']([^"']+)["']/gi)
  const urls: string[] = []
  for (const match of matches) {
    const href = match[1]?.trim()
    if (href && !urls.includes(href)) {
      urls.push(href)
    }
  }
  return urls
}

function renderPersonalizedContent(raw: string, queryString: string): string {
  const now = new Date()
  const dayNum = String(now.getDate()).padStart(2, '0')
  const dayName = now.toLocaleDateString('en-US', { weekday: 'long' })
  const monthNum = String(now.getMonth() + 1).padStart(2, '0')
  const monthName = now.toLocaleDateString('en-US', { month: 'long' })
  const year = String(now.getFullYear())

  let output = raw
    .replaceAll('[Name,fallback=]', 'Alex Rivera')
    .replace(/\[Name,fallback=([^\]]+)\]/g, 'Alex Rivera')
    .replaceAll('[Name]', 'Alex Rivera')
    .replaceAll('[Email]', 'alex@example.com')
    .replaceAll('[currentdaynumber]', dayNum)
    .replaceAll('[currentday]', dayName)
    .replaceAll('[currentmonthnumber]', monthNum)
    .replaceAll('[currentmonth]', monthName)
    .replaceAll('[currentyear]', year)
    .replaceAll('[webversion]', '#webversion-preview')
    .replaceAll('[unsubscribe]', '#unsubscribe-preview')
    .replace(/\[([^,\]]+),fallback=([^\]]*)\]/g, (_m, _field, fallback) =>
      String(fallback || 'Sample value')
    )

  if (queryString.trim()) {
    const qs = queryString.trim().replace(/^\?/, '')
    output = output.replace(
      /href=["'](https?:\/\/[^"']+)["']/gi,
      (_m, url: string) => {
        const sep = url.includes('?') ? '&' : '?'
        return `href="${url}${sep}${qs}"`
      }
    )
  }

  return output
}

function stripTagsToPlainText(html: string): string {
  return html
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim()
}

export function CreateCampaignPage({
  brand,
  onBackToCampaigns,
  onOpenLists,
  onCreated,
}: CreateCampaignPageProps) {
  const [step, setStep] = useState<1 | 2>(1)
  const [campaignId, setCampaignId] = useState<number | null>(null)

  // Step 1 fields
  const [subject, setSubject] = useState('')
  const [fromName, setFromName] = useState(brand.from_name)
  const [fromEmail, setFromEmail] = useState(brand.from_email)
  const [replyToEmail, setReplyToEmail] = useState(brand.reply_to_email)
  const [queryString, setQueryString] = useState('')
  const [attachments, setAttachments] = useState<CampaignAttachment[]>([])
  const [trackOpens, setTrackOpens] = useState(true)
  const [trackClicks, setTrackClicks] = useState(true)
  const [saveAsTemplate, setSaveAsTemplate] = useState(false)
  const [checkBrokenLinks, setCheckBrokenLinks] = useState(false)
  const [bodyHtml, setBodyHtml] = useState(() =>
    DEFAULT_CAMPAIGN_BODY.replace('${Brand}', brand.brand_name)
  )
  const [plainText, setPlainText] = useState('')
  const [templates, setTemplates] = useState<BrandTemplate[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('none')
  const [isAbTest, setIsAbTest] = useState(false)
  const [abVariantBSubject, setAbVariantBSubject] = useState('')
  const [abVariantBBodyHtml, setAbVariantBBodyHtml] = useState('')
  const [abSamplePercent, setAbSamplePercent] = useState(20)
  const [abWinnerMetric, setAbWinnerMetric] =
    useState<AbWinnerMetric>('open_rate')
  const [abWaitHours, setAbWaitHours] = useState(4)
  const [abAutoPickWinner, setAbAutoPickWinner] = useState(false)
  const [editorMode, setEditorMode] = useState<'richtext' | 'blocks'>('richtext')
  const [blocksJson, setBlocksJson] = useState(() =>
    JSON.stringify(DEFAULT_EMAIL_BLOCKS)
  )
  const [timezoneSendLocal, setTimezoneSendLocal] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiGenerating, setAiGenerating] = useState(false)

  // Step 2 state
  const [lists, setLists] = useState<BrandList[]>([])
  const [customFieldRefs, setCustomFieldRefs] = useState<BrandCustomFieldRef[]>(
    []
  )
  const [selectedListIds, setSelectedListIds] = useState<number[]>([])
  const [scheduledAt, setScheduledAt] = useState('')

  // Test emails state
  const [testEmailsInput, setTestEmailsInput] = useState(brand.admin_email)
  const [testSending, setTestSending] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)

  // Newsletter preview controls
  const [previewMode, setPreviewMode] = useState<'html' | 'text'>('html')
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>(
    'desktop'
  )
  const [previewSampleTags, setPreviewSampleTags] = useState(true)
  const [previewDark, setPreviewDark] = useState(false)

  const [loadingMeta, setLoadingMeta] = useState(true)
  const [savingDraft, setSavingDraft] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [draftNotice, setDraftNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const subjectId = useId()
  const fromNameId = useId()
  const fromEmailId = useId()
  const replyToId = useId()
  const queryStringId = useId()
  const attachmentsId = useId()
  const trackOpensId = useId()
  const trackClicksId = useId()
  const saveTemplateId = useId()
  const brokenLinksId = useId()
  const bodyEditorId = useId()
  const plainTextId = useId()
  const testEmailsId = useId()
  const scheduleInputId = useId()

  useEffect(() => {
    let ignore = false
    async function loadMeta() {
      try {
        const [listsRes, cfRes, tplRes] = await Promise.all([
          adminApi.listBrandLists(brand.id),
          adminApi.listBrandCustomFields(brand.id),
          adminApi.listBrandTemplates(brand.id).catch(() => ({
            items: [] as BrandTemplate[],
            total: 0,
          })),
        ])
        if (!ignore) {
          setLists(listsRes.items)
          setCustomFieldRefs(cfRes)
          setTemplates(tplRes.items)
          if (listsRes.items.length > 0) {
            setSelectedListIds([listsRes.items[0].id])
          }
        }
      } catch (err) {
        if (!ignore) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load brand lists and custom fields'
          )
        }
      } finally {
        if (!ignore) {
          setLoadingMeta(false)
        }
      }
    }
    void loadMeta()
    return () => {
      ignore = true
    }
  }, [brand.id])

  function handleAttachmentsChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files
    if (!files || files.length === 0) return
    const next: CampaignAttachment[] = Array.from(files).map((file) => ({
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
    }))
    setAttachments((prev) => [...prev, ...next])
    event.target.value = ''
  }

  function removeAttachment(index: number) {
    setAttachments((prev) => prev.filter((_, idx) => idx !== index))
  }

  function toggleListSelection(listId: number) {
    setSelectedListIds((prev) =>
      prev.includes(listId)
        ? prev.filter((id) => id !== listId)
        : [...prev, listId]
    )
  }

  function validateStep1(): boolean {
    setError(null)
    if (subject.trim().length < 2) {
      setError('Please enter a campaign subject (at least 2 characters).')
      return false
    }
    if (fromName.trim().length < 2) {
      setError('Please enter a valid From name.')
      return false
    }
    if (!fromEmail.includes('@') || !replyToEmail.includes('@')) {
      setError('Please enter valid From email and Reply to email addresses.')
      return false
    }
    return true
  }

  function buildPayload(status: CampaignStatus): BrandCampaignCreatePayload {
    const selectedRecipients = lists
      .filter((item) => selectedListIds.includes(item.id))
      .reduce((sum, item) => sum + item.subscribers_count, 0)

    return {
      subject: subject.trim(),
      from_name: fromName.trim(),
      from_email: fromEmail.trim(),
      reply_to_email: replyToEmail.trim(),
      query_string: queryString.trim(),
      attachments,
      track_opens: trackOpens,
      track_clicks: trackClicks,
      save_as_template: saveAsTemplate,
      check_broken_links: checkBrokenLinks,
      body_html: bodyHtml,
      plain_text: plainText,
      is_ab_test: isAbTest,
      ab_variant_b_subject: isAbTest ? abVariantBSubject.trim() : '',
      ab_variant_b_body_html: isAbTest ? abVariantBBodyHtml : '',
      ab_sample_percent: isAbTest ? abSamplePercent : 20,
      ab_winner_metric: abWinnerMetric,
      ab_wait_hours: isAbTest ? abWaitHours : 4,
      ab_auto_pick_winner: isAbTest ? abAutoPickWinner : false,
      blocks_json: editorMode === 'blocks' ? blocksJson : '',
      timezone_send_local: timezoneSendLocal,
      list_ids: selectedListIds,
      scheduled_at: status === 'scheduled' ? scheduledAt : '',
      status,
      recipients_count: selectedRecipients,
    }
  }

  async function persistCampaign(status: CampaignStatus) {
    const payload = buildPayload(status)
    if (campaignId !== null) {
      return adminApi.updateBrandCampaign(brand.id, campaignId, payload)
    }
    const created = await adminApi.createBrandCampaign(brand.id, payload)
    setCampaignId(created.id)
    return created
  }

  async function handleSaveDraft(advanceToStep2: boolean) {
    if (!validateStep1()) return
    setError(null)
    setDraftNotice(null)
    setSavingDraft(true)
    try {
      await persistCampaign('draft')
      if (advanceToStep2) {
        setStep(2)
      } else {
        setDraftNotice('Campaign draft saved.')
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save campaign draft'
      )
    } finally {
      setSavingDraft(false)
    }
  }

  async function handleTestSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validateStep1()) {
      setStep(1)
      return
    }
    const emails = testEmailsInput
      .split(/[,\n;]+/)
      .map((item) => item.trim())
      .filter(Boolean)

    if (emails.length === 0) {
      setError('Enter at least one test email address.')
      return
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const invalidEmail = emails.find((item) => !emailRegex.test(item))
    if (invalidEmail) {
      setError(`Invalid test email address: ${invalidEmail}`)
      return
    }

    setError(null)
    setTestResult(null)
    setTestSending(true)
    try {
      const saved = await persistCampaign('draft')
      const response = await adminApi.testSendBrandCampaign(
        brand.id,
        saved.id,
        emails
      )
      setTestResult(response.message)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to send test newsletter'
      )
    } finally {
      setTestSending(false)
    }
  }

  async function handleFinalLaunch(status: 'sent' | 'scheduled') {
    if (!validateStep1()) {
      setStep(1)
      return
    }
    if (selectedListIds.length === 0) {
      setError('Select at least one subscriber list before launching.')
      return
    }
    if (status === 'scheduled' && !scheduledAt.trim()) {
      setError('Choose a date and time to schedule this campaign.')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      await persistCampaign(status)
      onCreated()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to launch campaign'
      )
    } finally {
      setSubmitting(false)
    }
  }

  const allTokens: EditorToken[] = [
    ...CORE_TOKENS,
    ...customFieldRefs.map((cf) => ({
      token: cf.tag,
      label: `${cf.field_name} (${cf.list_name})`,
    })),
  ]

  const detectedLinks = extractLinksFromHtml(bodyHtml)
  const invalidLinks = detectedLinks.filter(
    (href) =>
      !href.startsWith('http://') &&
      !href.startsWith('https://') &&
      !href.startsWith('[') &&
      !href.startsWith('mailto:')
  )

  const estimatedRecipients = lists
    .filter((item) => selectedListIds.includes(item.id))
    .reduce((sum, item) => sum + item.subscribers_count, 0)

  const renderedBodyHtml = useMemo(
    () =>
      previewSampleTags
        ? renderPersonalizedContent(bodyHtml, queryString)
        : bodyHtml,
    [bodyHtml, previewSampleTags, queryString]
  )

  const renderedPlainText = useMemo(() => {
    const source = plainText.trim()
      ? plainText
      : stripTagsToPlainText(bodyHtml)
    return previewSampleTags
      ? renderPersonalizedContent(source, queryString)
      : source
  }, [bodyHtml, plainText, previewSampleTags, queryString])

  async function handleAiAssist(
    action: 'draft_campaign' | 'suggest_ab_subjects'
  ) {
    setError(null)
    setAiGenerating(true)
    try {
      const res = await adminApi.generateAiEmail({
        brand_id: brand.id,
        action,
        prompt:
          aiPrompt.trim() ||
          subject.trim() ||
          `Newsletter campaign for ${brand.brand_name}`,
        current_subject: subject,
        current_body: bodyHtml,
      })
      if (action === 'draft_campaign') {
        if (res.subject) setSubject(res.subject)
        if (res.body_html) {
          setEditorMode('richtext')
          setBodyHtml(res.body_html)
        }
        if (res.ab_variant_b_subject) {
          setAbVariantBSubject(res.ab_variant_b_subject)
        }
        setDraftNotice(`AI drafted email using ${res.provider_used}.`)
      } else {
        setIsAbTest(true)
        if (res.subject && !subject.trim()) setSubject(res.subject)
        if (res.ab_variant_b_subject) {
          setAbVariantBSubject(res.ab_variant_b_subject)
        }
        setDraftNotice(`Generated A/B subject lines via ${res.provider_used}.`)
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate AI content.'
      )
    } finally {
      setAiGenerating(false)
    }
  }

  const previewSrcDoc = useMemo(
    () => `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body {
        margin: 0;
        padding: 20px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 14px;
        line-height: 1.6;
        color: ${previewDark ? '#f1f5f9' : '#18181b'};
        background: ${previewDark ? '#0f172a' : '#ffffff'};
      }
      a { color: ${previewDark ? '#60a5fa' : '#2563eb'}; }
      img { max-width: 100%; height: auto; }
      h1, h2, h3 { line-height: 1.3; margin-top: 0.75em; margin-bottom: 0.4em; }
      p { margin: 0 0 0.9em; }
    </style>
  </head>
  <body>${renderedBodyHtml}</body>
</html>`,
    [renderedBodyHtml, previewDark]
  )

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBackToCampaigns}
            className="-ml-2"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to Campaigns</span>
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">
              Create Campaign
            </h1>
            {campaignId !== null && (
              <Badge variant="outline">Draft #{campaignId}</Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Compose your message in Step 1, then test, define recipients, preview, and launch in Step 2 for {brand.brand_name}.
          </p>
        </div>
      </div>

      {/* 2-Step Stepper */}
      <nav aria-label="Campaign creation steps">
        <ol className="grid gap-3 sm:grid-cols-2">
          {(
            [
              {
                num: 1,
                title: 'Step 1: Setup & Email Body',
                subtitle: 'Subject, sender details, tracking & CKEditor',
              },
              {
                num: 2,
                title: 'Step 2: Test, Recipients, Preview & Send',
                subtitle: 'Test send, select lists, preview & schedule or send now',
              },
            ] as const
          ).map((item) => {
            const active = step === item.num
            const completed = step > item.num
            return (
              <li key={item.num}>
                <button
                  type="button"
                  onClick={() => {
                    if (item.num === 1) {
                      setStep(1)
                    } else if (item.num === 2) {
                      void handleSaveDraft(true)
                    }
                  }}
                  aria-current={active ? 'step' : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                    active
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'bg-card hover:bg-muted/60'
                  }`}
                >
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      completed
                        ? 'bg-emerald-500 text-white'
                        : active
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {completed ? (
                      <Check className="size-3.5" aria-hidden="true" />
                    ) : (
                      item.num
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {item.title}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Check campaign details</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {draftNotice && (
        <Alert>
          <CheckCircle2
            className="size-4 text-emerald-500"
            aria-hidden="true"
          />
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{draftNotice}</AlertDescription>
        </Alert>
      )}

      {/* STEP 1 */}
      {step === 1 && (
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold">
                  Step 1: Campaign Details & Content
                </h2>
                <CardDescription>
                  Sender fields default to {brand.brand_name}&apos;s configured values.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="space-y-2 rounded-lg border bg-primary/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      <span>AI Content Studio</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={aiGenerating}
                        onClick={() => void handleAiAssist('draft_campaign')}
                      >
                        <Sparkles className="size-3" aria-hidden="true" />
                        <span>
                          {aiGenerating ? 'Drafting...' : 'Draft Subject & Body'}
                        </span>
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={aiGenerating}
                        onClick={() => void handleAiAssist('suggest_ab_subjects')}
                      >
                        <Split className="size-3" aria-hidden="true" />
                        <span>Suggest A/B Subject</span>
                      </Button>
                    </div>
                  </div>
                  <Input
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="Optional AI brief (e.g. Announce v1.2.0 launch with 20% off annual plans)..."
                    className="h-8 bg-background text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={subjectId}>Subject</Label>
                  <Input
                    id={subjectId}
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Monthly Product Highlights"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={fromNameId}>From name</Label>
                    <Input
                      id={fromNameId}
                      required
                      value={fromName}
                      onChange={(e) => setFromName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={fromEmailId}>From email</Label>
                    <Input
                      id={fromEmailId}
                      type="email"
                      required
                      value={fromEmail}
                      onChange={(e) => setFromEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={replyToId}>Reply to email</Label>
                    <Input
                      id={replyToId}
                      type="email"
                      required
                      value={replyToEmail}
                      onChange={(e) => setReplyToEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={queryStringId}>Query string</Label>
                    <Input
                      id={queryStringId}
                      value={queryString}
                      onChange={(e) => setQueryString(e.target.value)}
                      placeholder="utm_source=newsletter&utm_medium=email"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={attachmentsId}>Attachments</Label>
                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor={attachmentsId}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-muted"
                      >
                        <Paperclip className="size-4" aria-hidden="true" />
                        <span>Attach files</span>
                      </Label>
                      <input
                        id={attachmentsId}
                        type="file"
                        multiple
                        onChange={handleAttachmentsChange}
                        className="sr-only"
                      />
                      <span className="text-xs text-muted-foreground">
                        {attachments.length === 0
                          ? 'No files attached'
                          : `${attachments.length} file(s)`}
                      </span>
                    </div>
                  </div>
                </div>

                {attachments.length > 0 && (
                  <ul className="divide-y rounded-lg border bg-muted/30">
                    {attachments.map((file, idx) => (
                      <li
                        key={`${file.name}-${idx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Paperclip
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium">
                            {file.name}
                          </span>
                          <span className="text-muted-foreground">
                            ({formatFileSize(file.size)})
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Remove ${file.name}`}
                          onClick={() => removeAttachment(idx)}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                <Separator />

                {/* Yes / No Switches */}
                <div className="grid gap-4 sm:grid-cols-2">
                  {(
                    [
                      {
                        id: trackOpensId,
                        label: 'Track opens',
                        checked: trackOpens,
                        onChange: setTrackOpens,
                      },
                      {
                        id: trackClicksId,
                        label: 'Track clicks',
                        checked: trackClicks,
                        onChange: setTrackClicks,
                      },
                      {
                        id: saveTemplateId,
                        label: 'Save this email as a template',
                        checked: saveAsTemplate,
                        onChange: setSaveAsTemplate,
                      },
                      {
                        id: brokenLinksId,
                        label: 'Check for broken links',
                        checked: checkBrokenLinks,
                        onChange: setCheckBrokenLinks,
                      },
                    ] as const
                  ).map((toggle) => (
                    <div
                      key={toggle.id}
                      className="flex items-center justify-between gap-3 rounded-lg border p-3"
                    >
                      <Label htmlFor={toggle.id} className="cursor-pointer">
                        {toggle.label}
                      </Label>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground">
                          {toggle.checked ? 'Yes' : 'No'}
                        </span>
                        <Switch
                          id={toggle.id}
                          checked={toggle.checked}
                          onCheckedChange={toggle.onChange}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <Separator />

                {/* Saved Template Loader */}
                {templates.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
                    <Label htmlFor="load-saved-template">
                      Load from Saved Templates Library (optional)
                    </Label>
                    <Select
                      value={selectedTemplateId}
                      onValueChange={(value) => {
                        if (!value) return
                        setSelectedTemplateId(value)
                        if (value !== 'none') {
                          const found = templates.find(
                            (t) => String(t.id) === value
                          )
                          if (found) {
                            setSubject(found.subject)
                            setBodyHtml(found.body_html)
                          }
                        }
                      }}
                    >
                      <SelectTrigger
                        id="load-saved-template"
                        className="w-full"
                      >
                        <SelectValue placeholder="Choose a saved template..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">
                          Start from current draft
                        </SelectItem>
                        {templates.map((tpl) => (
                          <SelectItem key={tpl.id} value={String(tpl.id)}>
                            {tpl.name} — {tpl.subject}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <Separator />

                {/* A/B Split Testing */}
                <div className="space-y-3 rounded-lg border p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-medium">
                        <Split className="size-4 text-muted-foreground" />
                        A/B Split Testing
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Test Variant A vs Variant B on a sample group before
                        sending the winner to the remaining audience.
                      </p>
                    </div>
                    <Switch
                      id="ab-test-switch"
                      checked={isAbTest}
                      onCheckedChange={setIsAbTest}
                    />
                  </div>

                  {isAbTest && (
                    <div className="space-y-3 border-t pt-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="ab-var-b-subject">
                            Variant B Subject
                          </Label>
                          <Input
                            id="ab-var-b-subject"
                            value={abVariantBSubject}
                            onChange={(e) =>
                              setAbVariantBSubject(e.target.value)
                            }
                            placeholder="Alternative subject line to test..."
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1.5">
                            <Label htmlFor="ab-sample-pct">Sample %</Label>
                            <Input
                              id="ab-sample-pct"
                              type="number"
                              min={5}
                              max={100}
                              value={abSamplePercent}
                              onChange={(e) =>
                                setAbSamplePercent(
                                  Math.min(
                                    100,
                                    Math.max(5, Number(e.target.value) || 20)
                                  )
                                )
                              }
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="ab-metric">Winning Metric</Label>
                            <Select
                              value={abWinnerMetric}
                              onValueChange={(value) => {
                                if (
                                  value === 'open_rate' ||
                                  value === 'click_rate'
                                ) {
                                  setAbWinnerMetric(value)
                                }
                              }}
                            >
                              <SelectTrigger id="ab-metric" className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="open_rate">
                                  Open Rate
                                </SelectItem>
                                <SelectItem value="click_rate">
                                  Click Rate
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2 rounded-md border bg-background p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-medium">Auto-pick Winner</p>
                            <p className="text-[11px] text-muted-foreground">
                              Automatically send winning variant to holdout recipients
                            </p>
                          </div>
                          <Switch
                            checked={abAutoPickWinner}
                            onCheckedChange={setAbAutoPickWinner}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="ab-wait-hours" className="text-xs">
                            Evaluation Wait Window (hours)
                          </Label>
                          <Input
                            id="ab-wait-hours"
                            type="number"
                            min={1}
                            max={168}
                            value={abWaitHours}
                            onChange={(e) =>
                              setAbWaitHours(
                                Math.min(168, Math.max(1, Number(e.target.value) || 4))
                              )
                            }
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="ab-var-b-body">
                          Variant B HTML Body (optional — leaves Variant A body
                          when blank)
                        </Label>
                        <RichTokenEditor
                          id="ab-var-b-body"
                          value={abVariantBBodyHtml}
                          onChange={setAbVariantBBodyHtml}
                          tokens={allTokens}
                          placeholder="Optional alternative Variant B email body..."
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Body: Rich Text (CKEditor 5) OR Visual Block Builder */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={bodyEditorId}>Body</Label>
                    <div className="inline-flex rounded-md border bg-muted/40 p-0.5">
                      <Button
                        type="button"
                        size="xs"
                        variant={editorMode === 'richtext' ? 'secondary' : 'ghost'}
                        onClick={() => setEditorMode('richtext')}
                      >
                        Rich Text (CKEditor)
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant={editorMode === 'blocks' ? 'secondary' : 'ghost'}
                        onClick={() => {
                          setEditorMode('blocks')
                          setBodyHtml(
                            compileBlocksToHtml(JSON.parse(blocksJson))
                          )
                        }}
                      >
                        <LayoutGrid className="size-3" aria-hidden="true" />
                        <span>Visual Block Builder</span>
                      </Button>
                    </div>
                  </div>
                  {editorMode === 'blocks' ? (
                    <BlockEmailBuilder
                      blocksJson={blocksJson}
                      onChange={(nextJson, compiledHtml) => {
                        setBlocksJson(nextJson)
                        setBodyHtml(compiledHtml)
                      }}
                    />
                  ) : (
                    <RichTokenEditor
                      id={bodyEditorId}
                      value={bodyHtml}
                      onChange={setBodyHtml}
                      tokens={allTokens}
                      sampleTemplate={DEFAULT_CAMPAIGN_BODY.replace(
                        '${Brand}',
                        brand.brand_name
                      )}
                      placeholder="Design your email campaign..."
                    />
                  )}
                </div>

                {/* Plain Text Version */}
                <div className="space-y-1.5">
                  <Label htmlFor={plainTextId}>
                    Plain text version (optional)
                  </Label>
                  <textarea
                    id={plainTextId}
                    rows={4}
                    value={plainText}
                    onChange={(e) => setPlainText(e.target.value)}
                    placeholder="Hi [Name,fallback=there], view online: [webversion] | Unsubscribe: [unsubscribe]"
                    className="w-full rounded-lg border border-input bg-transparent p-2.5 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
              </CardContent>

              <CardFooter className="flex-wrap justify-between gap-2 border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onBackToCampaigns}
                >
                  Cancel
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={savingDraft}
                    onClick={() => void handleSaveDraft(false)}
                  >
                    <Save className="size-4" aria-hidden="true" />
                    <span>{savingDraft ? 'Saving...' : 'Save'}</span>
                  </Button>
                  <Button
                    type="button"
                    disabled={savingDraft}
                    onClick={() => void handleSaveDraft(true)}
                  >
                    <span>{savingDraft ? 'Saving...' : 'Save & Next'}</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </CardFooter>
            </Card>
          </div>

          {/* Right Sidebar Reference: Essential, Personalization & Custom Field Tags */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 text-primary" aria-hidden="true" />
                  <h3 className="text-sm font-semibold">Essential Tags</h3>
                </div>
                <CardDescription className="text-xs">
                  Required campaign utility links.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                <Badge variant="secondary" className="font-mono text-xs">
                  [webversion]
                </Badge>
                <Badge variant="secondary" className="font-mono text-xs">
                  [unsubscribe]
                </Badge>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <h3 className="text-sm font-semibold">Personalization tags</h3>
                <CardDescription className="text-xs">
                  The following tags can be used on both Plain text or HTML version
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {PERSONALIZATION_DOCS.map((item) => (
                  <div key={item.description} className="space-y-1">
                    <p className="text-muted-foreground">{item.description}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.tags.map((tag, idx) => (
                        <span key={tag} className="inline-flex items-center gap-1">
                          {idx > 0 && (
                            <span className="text-muted-foreground">or</span>
                          )}
                          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                            {tag}
                          </code>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <h3 className="text-sm font-semibold">Custom field tags</h3>
                <CardDescription className="text-xs">
                  You can also use custom fields to personalize your newsletter, eg.{' '}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    [Country,fallback=anywhere in the world]
                  </code>
                  .
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-muted-foreground">
                  To manage or get a reference of tags from custom fields, go to
                  any subscriber list. Then click &lsquo;Custom fields&rsquo; button
                  at the top right.
                </p>
                {customFieldRefs.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-medium text-foreground">
                      Available in your lists:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {customFieldRefs.map((cf) => (
                        <Badge
                          key={`${cf.list_id}-${cf.field_key}`}
                          variant="outline"
                          className="font-mono text-[11px]"
                        >
                          {cf.tag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={onOpenLists}
                >
                  Open Subscriber Lists
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* STEP 2: Test emails, Define recipients, Send Now / Schedule, Newsletter Preview */}
      {step === 2 && (
        <div className="grid gap-6 xl:grid-cols-12">
          {/* Left Column: Test Emails + Select Lists + Send/Schedule */}
          <div className="space-y-6 xl:col-span-5">
            {/* Test Emails Card */}
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold">Test emails</h2>
                <CardDescription>
                  Send a test newsletter to verify rendering and personalization
                  tags before launching.
                </CardDescription>
              </CardHeader>
              <form onSubmit={(e) => void handleTestSend(e)}>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={testEmailsId}>Test emails</Label>
                    <Input
                      id={testEmailsId}
                      value={testEmailsInput}
                      onChange={(e) => setTestEmailsInput(e.target.value)}
                      placeholder="alice@example.com, bob@example.com"
                    />
                    <p className="text-xs text-muted-foreground">
                      Separate multiple email addresses with commas.
                    </p>
                  </div>

                  {testResult && (
                    <Alert>
                      <CheckCircle2
                        className="size-4 text-emerald-500"
                        aria-hidden="true"
                      />
                      <AlertDescription>{testResult}</AlertDescription>
                    </Alert>
                  )}
                </CardContent>
                <CardFooter className="border-t pt-4">
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={testSending}
                  >
                    <Send className="size-4" aria-hidden="true" />
                    <span>
                      {testSending ? 'Sending test...' : 'Test send Newsletter'}
                    </span>
                  </Button>
                </CardFooter>
              </form>
            </Card>

            {/* Define Recipients - Select Lists Card */}
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">
                    Define recipients
                  </h2>
                  <CardDescription>
                    Select lists that should receive this campaign.
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="tabular-nums">
                  {estimatedRecipients.toLocaleString()} recipients
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {loadingMeta ? (
                  <p className="text-sm text-muted-foreground">
                    Loading subscriber lists...
                  </p>
                ) : lists.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-5 text-center">
                    <p className="text-sm font-medium">
                      No subscriber lists found for {brand.brand_name}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      onClick={onOpenLists}
                    >
                      Create a List First
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y rounded-lg border">
                    {lists.map((item) => {
                      const checked = selectedListIds.includes(item.id)
                      return (
                        <label
                          key={item.id}
                          className="flex cursor-pointer items-center justify-between gap-3 p-3 hover:bg-muted/40"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleListSelection(item.id)}
                              className="size-4 accent-primary"
                            />
                            <div>
                              <p className="text-sm font-medium">
                                {item.list_name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {item.opt_in_type === 'double'
                                  ? 'Double Opt-In'
                                  : 'Single Opt-In'}
                              </p>
                            </div>
                          </div>
                          <Badge variant="outline" className="tabular-nums">
                            {item.subscribers_count.toLocaleString()}
                          </Badge>
                        </label>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Broken Link Check + Send Now / Schedule Campaign */}
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold">
                  Send or schedule campaign
                </h2>
                <CardDescription>
                  Ready to deliver to {selectedListIds.length} selected list(s).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {checkBrokenLinks && (
                  <Alert
                    variant={
                      invalidLinks.length > 0 ? 'destructive' : 'default'
                    }
                  >
                    {invalidLinks.length > 0 ? (
                      <AlertCircle className="size-4" aria-hidden="true" />
                    ) : (
                      <Link2
                        className="size-4 text-emerald-500"
                        aria-hidden="true"
                      />
                    )}
                    <AlertTitle>
                      {invalidLinks.length > 0
                        ? `Found ${invalidLinks.length} potentially broken link(s)`
                        : `Link check passed (${detectedLinks.length} link(s) scanned)`}
                    </AlertTitle>
                    <AlertDescription>
                      {invalidLinks.length > 0
                        ? `Review: ${invalidLinks.join(', ')}`
                        : 'All detected links look valid.'}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="rounded-lg border p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">Send Now</p>
                      <p className="text-xs text-muted-foreground">
                        Queue immediately for {estimatedRecipients.toLocaleString()} subscriber(s).
                      </p>
                    </div>
                    <Button
                      type="button"
                      disabled={submitting || selectedListIds.length === 0}
                      onClick={() => void handleFinalLaunch('sent')}
                    >
                      <Send className="size-4" aria-hidden="true" />
                      <span>{submitting ? 'Sending...' : 'Send Now'}</span>
                    </Button>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border p-3.5">
                  <div>
                    <p className="text-sm font-semibold">
                      Schedule this campaign
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Pick a future date and time to deliver automatically.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Label htmlFor={scheduleInputId}>Date &amp; time</Label>
                      <Input
                        id={scheduleInputId}
                        type="datetime-local"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={
                        submitting ||
                        selectedListIds.length === 0 ||
                        !scheduledAt
                      }
                      onClick={() => void handleFinalLaunch('scheduled')}
                    >
                      <CalendarClock className="size-4" aria-hidden="true" />
                      <span>Schedule this campaign</span>
                    </Button>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-muted-foreground">
                      Send in subscriber&apos;s local timezone (when recorded)
                    </span>
                    <Switch
                      checked={timezoneSendLocal}
                      onCheckedChange={setTimezoneSendLocal}
                    />
                  </div>
                </div>
              </CardContent>
              <CardFooter className="justify-between border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Back to Step 1</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={savingDraft}
                  onClick={() => void handleSaveDraft(false)}
                >
                  <Save className="size-4" aria-hidden="true" />
                  <span>Save Draft</span>
                </Button>
              </CardFooter>
            </Card>
          </div>

          {/* Right Column: Newsletter Preview */}
          <div className="xl:col-span-7">
            <Card className="h-full">
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <Eye className="size-4 text-primary" aria-hidden="true" />
                  <div>
                    <h2 className="text-base font-semibold">
                      Newsletter Preview
                    </h2>
                    <CardDescription>
                      Live preview with envelope metadata and rendered message.
                    </CardDescription>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="xs"
                    variant={previewDark ? 'secondary' : 'outline'}
                    onClick={() => setPreviewDark((v) => !v)}
                    aria-label="Toggle dark mode preview"
                  >
                    {previewDark ? (
                      <Sun className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Moon className="size-3.5" aria-hidden="true" />
                    )}
                    <span>{previewDark ? 'Dark' : 'Light'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant={previewSampleTags ? 'secondary' : 'outline'}
                    onClick={() => setPreviewSampleTags((v) => !v)}
                  >
                    {previewSampleTags ? 'Sample tags: On' : 'Raw tags'}
                  </Button>
                  <div
                    className="inline-flex rounded-md border bg-muted/40 p-0.5"
                    role="group"
                    aria-label="Preview viewport width"
                  >
                    <Button
                      type="button"
                      size="icon-xs"
                      variant={
                        previewViewport === 'desktop' ? 'secondary' : 'ghost'
                      }
                      aria-label="Desktop preview"
                      onClick={() => setPreviewViewport('desktop')}
                    >
                      <Monitor className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant={
                        previewViewport === 'mobile' ? 'secondary' : 'ghost'
                      }
                      aria-label="Mobile preview"
                      onClick={() => setPreviewViewport('mobile')}
                    >
                      <Smartphone className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Envelope Summary */}
                <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3 text-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">
                      {subject || '(No subject)'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="outline">
                        Opens: {trackOpens ? 'Yes' : 'No'}
                      </Badge>
                      <Badge variant="outline">
                        Clicks: {trackClicks ? 'Yes' : 'No'}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">From:</span>{' '}
                    {fromName} &lt;{fromEmail}&gt; ·{' '}
                    <span className="font-medium text-foreground">
                      Reply-to:
                    </span>{' '}
                    {replyToEmail}
                  </p>
                  {(queryString || attachments.length > 0) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {queryString && (
                        <Badge variant="secondary" className="font-mono">
                          ?{queryString}
                        </Badge>
                      )}
                      {attachments.map((file, idx) => (
                        <Badge key={`${file.name}-${idx}`} variant="outline">
                          <Paperclip
                            className="mr-1 size-3"
                            aria-hidden="true"
                          />
                          {file.name}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                {/* HTML vs Plain Text Tabs */}
                <Tabs
                  value={previewMode}
                  onValueChange={(value) => {
                    if (value === 'html' || value === 'text') {
                      setPreviewMode(value)
                    }
                  }}
                >
                  <TabsList aria-label="Newsletter preview format">
                    <TabsTrigger value="html">HTML Preview</TabsTrigger>
                    <TabsTrigger value="text">Plain Text</TabsTrigger>
                  </TabsList>

                  <TabsContent value="html" className="mt-3">
                    <div className="flex justify-center rounded-xl border bg-muted/40 p-4">
                      <div
                        className={`w-full overflow-hidden rounded-lg border bg-white shadow-sm transition-all ${
                          previewViewport === 'mobile' ? 'max-w-[375px]' : ''
                        }`}
                      >
                        <iframe
                          title="Newsletter HTML preview"
                          sandbox=""
                          srcDoc={previewSrcDoc}
                          className="h-[480px] w-full border-0"
                        />
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="text" className="mt-3">
                    <div className="flex justify-center rounded-xl border bg-muted/40 p-4">
                      <pre
                        className={`min-h-[420px] w-full whitespace-pre-wrap rounded-lg border bg-card p-4 font-mono text-xs leading-relaxed ${
                          previewViewport === 'mobile' ? 'max-w-[375px]' : ''
                        }`}
                      >
                        {renderedPlainText || '(No plain text content)'}
                      </pre>
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
