import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  Copy,
  FileCode2,
  LayoutGrid,
  Pencil,
  Plus,
  Search,
  Sparkles,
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
import { Skeleton } from '@/components/ui/skeleton'
import { adminApi, type Brand, type BrandTemplate } from '@/lib/api'

interface BrandTemplatesSectionProps {
  brand: Brand
  onUseTemplate?: () => void
}

const TEMPLATE_TOKENS: EditorToken[] = [
  { token: '[Name,fallback=there]', label: 'Name with fallback' },
  { token: '[Email]', label: 'Subscriber email' },
  { token: '[webversion]', label: 'Web version URL' },
  { token: '[unsubscribe]', label: 'Unsubscribe URL' },
  { token: '[currentmonth]', label: 'Month name' },
  { token: '[currentyear]', label: 'Year' },
]

const SAMPLE_TEMPLATE_HTML = `<p>Hi [Name,fallback=there],</p><p>Here is our latest product update for [currentmonth] [currentyear].</p><p><a href="https://example.com">Explore what's new</a> or <a href="[webversion]">read in your browser</a>.</p><p>Don't want updates? <a href="[unsubscribe]">Unsubscribe</a>.</p>`

export function BrandTemplatesSection({
  brand,
  onUseTemplate,
}: BrandTemplatesSectionProps) {
  const [templates, setTemplates] = useState<BrandTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<BrandTemplate | null>(null)
  const [formName, setFormName] = useState('')
  const [formSubject, setFormSubject] = useState('')
  const [formBody, setFormBody] = useState(SAMPLE_TEMPLATE_HTML)
  const [editorMode, setEditorMode] = useState<'richtext' | 'blocks'>('richtext')
  const [blocksJson, setBlocksJson] = useState(() =>
    JSON.stringify(DEFAULT_EMAIL_BLOCKS)
  )
  const [aiDrafting, setAiDrafting] = useState(false)
  const [saving, setSaving] = useState(false)

  const loadTemplates = useCallback(
    async (query?: string) => {
      setLoading(true)
      setError(null)
      try {
        const res = await adminApi.listBrandTemplates(brand.id, query)
        setTemplates(res.items)
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to load templates.'
        )
      } finally {
        setLoading(false)
      }
    },
    [brand.id]
  )

  useEffect(() => {
    void loadTemplates()
  }, [loadTemplates])

  function openCreateDialog() {
    setEditing(null)
    setFormName('')
    setFormSubject('')
    setFormBody(SAMPLE_TEMPLATE_HTML)
    setEditorMode('richtext')
    setBlocksJson(JSON.stringify(DEFAULT_EMAIL_BLOCKS))
    setError(null)
    setDialogOpen(true)
  }

  function openEditDialog(tpl: BrandTemplate) {
    setEditing(tpl)
    setFormName(tpl.name)
    setFormSubject(tpl.subject)
    setFormBody(tpl.body_html || SAMPLE_TEMPLATE_HTML)
    if (tpl.blocks_json?.trim()) {
      setEditorMode('blocks')
      setBlocksJson(tpl.blocks_json)
    } else {
      setEditorMode('richtext')
      setBlocksJson(JSON.stringify(DEFAULT_EMAIL_BLOCKS))
    }
    setError(null)
    setDialogOpen(true)
  }

  async function handleDraftTemplateWithAi() {
    setAiDrafting(true)
    setError(null)
    try {
      const res = await adminApi.generateAiEmail({
        brand_id: brand.id,
        action: 'generate_template',
        prompt: formName.trim() || formSubject.trim() || 'Reusable brand email template',
        current_subject: formSubject,
        current_body: formBody,
      })
      if (res.subject && !formSubject.trim()) setFormSubject(res.subject)
      if (res.body_html) {
        setEditorMode('richtext')
        setFormBody(res.body_html)
      }
      setNotice(`Drafted template copy via ${res.provider_used}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI template.')
    } finally {
      setAiDrafting(false)
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault()
    if (!formName.trim() || !formSubject.trim()) {
      setError('Template name and default subject are required.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      if (editing) {
        await adminApi.updateBrandTemplate(brand.id, editing.id, {
          name: formName.trim(),
          subject: formSubject.trim(),
          body_html: formBody,
          blocks_json: editorMode === 'blocks' ? blocksJson : '',
        })
        setNotice(`Updated template "${formName.trim()}".`)
      } else {
        await adminApi.createBrandTemplate(brand.id, {
          name: formName.trim(),
          subject: formSubject.trim(),
          body_html: formBody,
          blocks_json: editorMode === 'blocks' ? blocksJson : '',
        })
        setNotice(`Created template "${formName.trim()}".`)
      }
      setDialogOpen(false)
      await loadTemplates(search)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save template.'
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleDuplicate(tpl: BrandTemplate) {
    setError(null)
    try {
      const copy = await adminApi.duplicateBrandTemplate(brand.id, tpl.id)
      setNotice(`Duplicated "${copy.name}".`)
      await loadTemplates(search)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to duplicate template.'
      )
    }
  }

  async function handleDelete(tpl: BrandTemplate) {
    setError(null)
    try {
      await adminApi.deleteBrandTemplate(brand.id, tpl.id)
      setNotice(`Deleted template "${tpl.name}".`)
      await loadTemplates(search)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to delete template.'
      )
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Saved Templates Library
          </h2>
          <p className="text-sm text-muted-foreground">
            Create, edit, duplicate, and load reusable email layouts inside Step
            1 of Campaign Creation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                void loadTemplates(e.target.value)
              }}
              placeholder="Search templates..."
              className="w-56 pl-8"
            />
          </div>
          {onUseTemplate && (
            <Button type="button" variant="outline" onClick={onUseTemplate}>
              <Sparkles className="mr-1.5 size-4" />
              New Campaign
            </Button>
          )}
          <Button type="button" onClick={openCreateDialog}>
            <Plus className="mr-1.5 size-4" />
            New Template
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
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-52 w-full rounded-xl" />
          ))}
        </div>
      ) : templates.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <FileCode2 className="mb-3 size-10 text-muted-foreground" />
            <p className="font-medium">No saved templates yet</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Save a campaign as a template in the Campaign Composer or create
              a reusable starter template right here.
            </p>
            <Button type="button" className="mt-4" onClick={openCreateDialog}>
              <Plus className="mr-1.5 size-4" />
              Create First Template
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => (
            <Card key={tpl.id} className="flex flex-col justify-between">
              <CardHeader className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="line-clamp-1 text-base">
                    {tpl.name}
                  </CardTitle>
                  <Badge variant="secondary" className="shrink-0 text-[11px]">
                    HTML
                  </Badge>
                </div>
                <CardDescription className="line-clamp-1">
                  Subject: {tpl.subject}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="h-28 overflow-hidden rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                  <div
                    className="prose prose-sm max-w-none"
                    dangerouslySetInnerHTML={{
                      __html: tpl.body_html || '<p>(Empty body)</p>',
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-muted-foreground">
                    {new Date(tpl.created_at).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => openEditDialog(tpl)}
                    >
                      <Pencil className="mr-1 size-3" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => void handleDuplicate(tpl)}
                      title="Duplicate template"
                    >
                      <Copy className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => void handleDelete(tpl)}
                      title="Delete template"
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {editing ? 'Edit Email Template' : 'Create Email Template'}
              </DialogTitle>
              <DialogDescription>
                Reusable templates appear automatically inside the Campaign
                Composer template selector and Transactional API.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="tpl-name">Template Name</Label>
                <Input
                  id="tpl-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Monthly Product Digest"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tpl-subject">Default Subject</Label>
                <Input
                  id="tpl-subject"
                  value={formSubject}
                  onChange={(e) => setFormSubject(e.target.value)}
                  placeholder="What's new in [currentmonth]"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>HTML Email Body</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={aiDrafting}
                    onClick={() => void handleDraftTemplateWithAi()}
                  >
                    <Sparkles className="size-3" aria-hidden="true" />
                    <span>{aiDrafting ? 'Drafting...' : 'Draft with AI'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant={editorMode === 'richtext' ? 'secondary' : 'outline'}
                    onClick={() => setEditorMode('richtext')}
                  >
                    Rich Text
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant={editorMode === 'blocks' ? 'secondary' : 'outline'}
                    onClick={() => {
                      setEditorMode('blocks')
                      setFormBody(compileBlocksToHtml(JSON.parse(blocksJson)))
                    }}
                  >
                    <LayoutGrid className="size-3" aria-hidden="true" />
                    <span>Blocks</span>
                  </Button>
                </div>
              </div>
              {editorMode === 'blocks' ? (
                <BlockEmailBuilder
                  blocksJson={blocksJson}
                  onChange={(nextJson, compiled) => {
                    setBlocksJson(nextJson)
                    setFormBody(compiled)
                  }}
                />
              ) : (
                <RichTokenEditor
                  id="template-library-editor"
                  value={formBody}
                  onChange={setFormBody}
                  tokens={TEMPLATE_TOKENS}
                  sampleTemplate={SAMPLE_TEMPLATE_HTML}
                />
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving
                  ? 'Saving...'
                  : editing
                    ? 'Save Changes'
                    : 'Save Template'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
