import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Image as ImageIcon,
  LayoutTemplate,
  Minus,
  MousePointerClick,
  Plus,
  Trash2,
  Type,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export type EmailBlockType =
  | 'header'
  | 'hero'
  | 'text'
  | 'button'
  | 'two_column'
  | 'image'
  | 'divider'
  | 'footer'

export interface EmailBlock {
  id: string
  type: EmailBlockType
  title?: string
  body?: string
  buttonText?: string
  buttonUrl?: string
  imageUrl?: string
  imageAlt?: string
  leftTitle?: string
  leftBody?: string
  rightTitle?: string
  rightBody?: string
  bgColor?: string
  textColor?: string
  accentColor?: string
}

export const DEFAULT_EMAIL_BLOCKS: EmailBlock[] = [
  {
    id: 'blk_header',
    type: 'header',
    title: 'Inboxy Dispatch',
    bgColor: '#0f172a',
    textColor: '#ffffff',
  },
  {
    id: 'blk_hero',
    type: 'hero',
    title: 'Hi [Name,fallback=there], welcome to our latest update',
    body: 'Share product launches, release highlights, or curated resources with crisp table-safe layout across Gmail, Outlook, and Apple Mail.',
    bgColor: '#f8fafc',
    textColor: '#0f172a',
  },
  {
    id: 'blk_btn',
    type: 'button',
    buttonText: 'Explore What’s New',
    buttonUrl: 'https://example.com/release',
    accentColor: '#2563eb',
    textColor: '#ffffff',
  },
  {
    id: 'blk_footer',
    type: 'footer',
    body: 'Sent on [currentday], [currentmonth] [currentdaynumber], [currentyear]. View in browser or manage your subscription anytime.',
  },
]

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function compileBlocksToHtml(blocks: EmailBlock[]): string {
  const rows = blocks
    .map((block) => {
      if (block.type === 'header') {
        const bg = block.bgColor || '#0f172a'
        const fg = block.textColor || '#ffffff'
        return `<tr><td style="background:${bg};color:${fg};padding:20px 28px;font-family:Inter,Arial,sans-serif;font-size:18px;font-weight:700;">${escapeHtml(block.title || 'Newsletter Header')}</td></tr>`
      }
      if (block.type === 'hero') {
        const bg = block.bgColor || '#f8fafc'
        const fg = block.textColor || '#0f172a'
        return `<tr><td style="background:${bg};color:${fg};padding:28px;font-family:Inter,Arial,sans-serif;"><h1 style="margin:0 0 12px 0;font-size:24px;line-height:1.25;">${escapeHtml(block.title || 'Headline')}</h1><p style="margin:0;font-size:15px;line-height:1.6;">${escapeHtml(block.body || '').replaceAll('\n', '<br/>')}</p></td></tr>`
      }
      if (block.type === 'text') {
        return `<tr><td style="padding:20px 28px;font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.6;color:#1e293b;">${block.title ? `<h2 style="margin:0 0 8px 0;font-size:18px;">${escapeHtml(block.title)}</h2>` : ''}<p style="margin:0;">${escapeHtml(block.body || '').replaceAll('\n', '<br/>')}</p></td></tr>`
      }
      if (block.type === 'button') {
        const accent = block.accentColor || '#2563eb'
        const fg = block.textColor || '#ffffff'
        const href = escapeHtml(block.buttonUrl || 'https://example.com')
        return `<tr><td align="center" style="padding:18px 28px;"><a href="${href}" style="display:inline-block;background:${accent};color:${fg};text-decoration:none;font-family:Inter,Arial,sans-serif;font-size:14px;font-weight:600;padding:12px 24px;border-radius:8px;">${escapeHtml(block.buttonText || 'Learn More')}</a></td></tr>`
      }
      if (block.type === 'two_column') {
        return `<tr><td style="padding:16px 28px;"><table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr><td width="48%" valign="top" style="padding:12px;background:#f8fafc;border-radius:8px;font-family:Inter,Arial,sans-serif;"><h3 style="margin:0 0 6px 0;font-size:15px;">${escapeHtml(block.leftTitle || 'Column A')}</h3><p style="margin:0;font-size:13px;line-height:1.5;color:#475569;">${escapeHtml(block.leftBody || '')}</p></td><td width="4%"></td><td width="48%" valign="top" style="padding:12px;background:#f8fafc;border-radius:8px;font-family:Inter,Arial,sans-serif;"><h3 style="margin:0 0 6px 0;font-size:15px;">${escapeHtml(block.rightTitle || 'Column B')}</h3><p style="margin:0;font-size:13px;line-height:1.5;color:#475569;">${escapeHtml(block.rightBody || '')}</p></td></tr></table></td></tr>`
      }
      if (block.type === 'image') {
        const src = escapeHtml(
          block.imageUrl || 'https://placehold.co/600x240/e2e8f0/1e293b?text=Email+Banner'
        )
        return `<tr><td style="padding:16px 28px;"><img src="${src}" alt="${escapeHtml(block.imageAlt || 'Image')}" style="display:block;width:100%;max-width:100%;height:auto;border-radius:8px;" /></td></tr>`
      }
      if (block.type === 'divider') {
        return `<tr><td style="padding:8px 28px;"><hr style="border:none;border-top:1px solid #e2e8f0;margin:0;" /></td></tr>`
      }
      return `<tr><td style="padding:18px 28px;background:#f1f5f9;font-family:Inter,Arial,sans-serif;font-size:12px;line-height:1.5;color:#64748b;text-align:center;"><p style="margin:0 0 8px 0;">${escapeHtml(block.body || '')}</p><p style="margin:0;"><a href="[webversion]" style="color:#2563eb;">View in browser</a> · <a href="[unsubscribe]" style="color:#2563eb;">Unsubscribe</a></p></td></tr>`
    })
    .join('\n')

  return `<!doctype html><html><body style="margin:0;padding:24px;background:#e2e8f0;"><table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr><td align="center"><table width="600" cellpadding="0" cellspacing="0" role="presentation" style="width:100%;max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #cbd5e1;">\n${rows}\n</table></td></tr></table></body></html>`
}

export function parseBlocksJson(raw: string | undefined): EmailBlock[] {
  if (!raw?.trim()) return DEFAULT_EMAIL_BLOCKS
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as EmailBlock[]
    }
  } catch {
    // ignore malformed json
  }
  return DEFAULT_EMAIL_BLOCKS
}

interface BlockEmailBuilderProps {
  blocksJson: string
  onChange: (nextBlocksJson: string, compiledHtml: string) => void
}

const PALETTE_ITEMS: Array<{
  type: EmailBlockType
  label: string
  icon: typeof Type
  seed: () => Omit<EmailBlock, 'id'>
}> = [
  {
    type: 'header',
    label: 'Header',
    icon: LayoutTemplate,
    seed: () => ({ type: 'header', title: 'Brand Newsletter', bgColor: '#0f172a', textColor: '#ffffff' }),
  },
  {
    type: 'hero',
    label: 'Hero',
    icon: Type,
    seed: () => ({
      type: 'hero',
      title: 'Featured Announcement',
      body: 'Introduce your key story or product update here.',
      bgColor: '#f8fafc',
      textColor: '#0f172a',
    }),
  },
  {
    type: 'text',
    label: 'Text',
    icon: Type,
    seed: () => ({
      type: 'text',
      title: 'Section Heading',
      body: 'Write concise, personalized copy for [Name,fallback=our community].',
    }),
  },
  {
    type: 'button',
    label: 'CTA Button',
    icon: MousePointerClick,
    seed: () => ({
      type: 'button',
      buttonText: 'Call to Action',
      buttonUrl: 'https://example.com',
      accentColor: '#2563eb',
      textColor: '#ffffff',
    }),
  },
  {
    type: 'two_column',
    label: '2 Columns',
    icon: LayoutTemplate,
    seed: () => ({
      type: 'two_column',
      leftTitle: 'Feature One',
      leftBody: 'Brief highlight for the left column.',
      rightTitle: 'Feature Two',
      rightBody: 'Brief highlight for the right column.',
    }),
  },
  {
    type: 'image',
    label: 'Image',
    icon: ImageIcon,
    seed: () => ({
      type: 'image',
      imageUrl: 'https://placehold.co/600x240/e2e8f0/1e293b?text=Product+Preview',
      imageAlt: 'Email banner',
    }),
  },
  {
    type: 'divider',
    label: 'Divider',
    icon: Minus,
    seed: () => ({ type: 'divider' }),
  },
  {
    type: 'footer',
    label: 'Footer',
    icon: LayoutTemplate,
    seed: () => ({
      type: 'footer',
      body: 'You received this update because you subscribed to our list.',
    }),
  },
]

export function BlockEmailBuilder({ blocksJson, onChange }: BlockEmailBuilderProps) {
  const [blocks, setBlocks] = useState<EmailBlock[]>(() => parseBlocksJson(blocksJson))
  const [selectedId, setSelectedId] = useState<string>(() => blocks[0]?.id || '')

  useEffect(() => {
    setBlocks(parseBlocksJson(blocksJson))
  }, [blocksJson])

  function commit(next: EmailBlock[]) {
    setBlocks(next)
    onChange(JSON.stringify(next), compileBlocksToHtml(next))
  }

  function addBlock(type: EmailBlockType) {
    const def = PALETTE_ITEMS.find((p) => p.type === type)
    if (!def) return
    const created: EmailBlock = {
      id: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ...def.seed(),
    }
    const next = [...blocks, created]
    setSelectedId(created.id)
    commit(next)
  }

  function moveBlock(index: number, delta: -1 | 1) {
    const target = index + delta
    if (target < 0 || target >= blocks.length) return
    const copy = [...blocks]
    const [item] = copy.splice(index, 1)
    copy.splice(target, 0, item)
    commit(copy)
  }

  function duplicateBlock(index: number) {
    const orig = blocks[index]
    const clone: EmailBlock = {
      ...orig,
      id: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    }
    const copy = [...blocks]
    copy.splice(index + 1, 0, clone)
    setSelectedId(clone.id)
    commit(copy)
  }

  function removeBlock(index: number) {
    if (blocks.length <= 1) return
    const copy = blocks.filter((_, idx) => idx !== index)
    if (blocks[index]?.id === selectedId) {
      setSelectedId(copy[0]?.id || '')
    }
    commit(copy)
  }

  function updateSelected(patch: Partial<EmailBlock>) {
    commit(
      blocks.map((b) => (b.id === selectedId ? { ...b, ...patch } : b))
    )
  }

  const activeBlock = blocks.find((b) => b.id === selectedId) ?? blocks[0]

  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Visual Block Email Builder</p>
          <p className="text-xs text-muted-foreground">
            Click a block to edit content, reorder rows, and compile responsive inline-CSS HTML.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PALETTE_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <Button
                key={item.type}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => addBlock(item.type)}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <Icon className="size-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </Button>
            )
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-7">
          {blocks.map((block, index) => {
            const isSelected = activeBlock?.id === block.id
            return (
              <div
                key={block.id}
                onClick={() => setSelectedId(block.id)}
                className={`cursor-pointer rounded-md border p-3 transition-colors ${
                  isSelected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/40'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <Badge variant={isSelected ? 'default' : 'secondary'} className="uppercase text-[10px]">
                    {block.type.replace('_', ' ')}
                  </Badge>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      disabled={index === 0}
                      onClick={() => moveBlock(index, -1)}
                      aria-label="Move block up"
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      disabled={index === blocks.length - 1}
                      onClick={() => moveBlock(index, 1)}
                      aria-label="Move block down"
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      onClick={() => duplicateBlock(index)}
                      aria-label="Duplicate block"
                    >
                      <Copy className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      disabled={blocks.length <= 1}
                      onClick={() => removeBlock(index)}
                      aria-label="Delete block"
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
                <div className="text-xs text-muted-foreground">
                  {block.type === 'divider' && <hr className="my-2 border-border" />}
                  {block.type === 'button' && (
                    <span className="inline-block rounded bg-primary px-3 py-1 font-medium text-primary-foreground">
                      {block.buttonText || 'Call to Action'}
                    </span>
                  )}
                  {block.type === 'two_column' && (
                    <span>
                      <strong>{block.leftTitle}</strong> | <strong>{block.rightTitle}</strong>
                    </span>
                  )}
                  {block.type === 'image' && <span className="truncate block">{block.imageUrl}</span>}
                  {block.type !== 'divider' &&
                    block.type !== 'button' &&
                    block.type !== 'two_column' &&
                    block.type !== 'image' && (
                      <div className="space-y-0.5">
                        {block.title && <p className="font-semibold text-foreground">{block.title}</p>}
                        {block.body && <p className="line-clamp-2">{block.body}</p>}
                      </div>
                    )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="space-y-3 rounded-md border bg-muted/20 p-3 lg:col-span-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Block Properties
          </p>
          {activeBlock ? (
            <div className="space-y-3">
              {(activeBlock.type === 'header' ||
                activeBlock.type === 'hero' ||
                activeBlock.type === 'text') && (
                <div className="space-y-1">
                  <Label className="text-xs">Heading</Label>
                  <Input
                    value={activeBlock.title ?? ''}
                    onChange={(e) => updateSelected({ title: e.target.value })}
                  />
                </div>
              )}

              {(activeBlock.type === 'hero' ||
                activeBlock.type === 'text' ||
                activeBlock.type === 'footer') && (
                <div className="space-y-1">
                  <Label className="text-xs">Body Text</Label>
                  <textarea
                    rows={4}
                    className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                    value={activeBlock.body ?? ''}
                    onChange={(e) => updateSelected({ body: e.target.value })}
                  />
                </div>
              )}

              {activeBlock.type === 'button' && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs">Button Label</Label>
                    <Input
                      value={activeBlock.buttonText ?? ''}
                      onChange={(e) => updateSelected({ buttonText: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Destination URL</Label>
                    <Input
                      value={activeBlock.buttonUrl ?? ''}
                      onChange={(e) => updateSelected({ buttonUrl: e.target.value })}
                    />
                  </div>
                </>
              )}

              {activeBlock.type === 'image' && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs">Image URL</Label>
                    <Input
                      value={activeBlock.imageUrl ?? ''}
                      onChange={(e) => updateSelected({ imageUrl: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Alt Text</Label>
                    <Input
                      value={activeBlock.imageAlt ?? ''}
                      onChange={(e) => updateSelected({ imageAlt: e.target.value })}
                    />
                  </div>
                </>
              )}

              {activeBlock.type === 'two_column' && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs">Left Title</Label>
                    <Input
                      value={activeBlock.leftTitle ?? ''}
                      onChange={(e) => updateSelected({ leftTitle: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Left Copy</Label>
                    <textarea
                      rows={2}
                      className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                      value={activeBlock.leftBody ?? ''}
                      onChange={(e) => updateSelected({ leftBody: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Right Title</Label>
                    <Input
                      value={activeBlock.rightTitle ?? ''}
                      onChange={(e) => updateSelected({ rightTitle: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Right Copy</Label>
                    <textarea
                      rows={2}
                      className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                      value={activeBlock.rightBody ?? ''}
                      onChange={(e) => updateSelected({ rightBody: e.target.value })}
                    />
                  </div>
                </>
              )}

              {(activeBlock.type === 'header' || activeBlock.type === 'hero') && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Background Hex</Label>
                    <Input
                      value={activeBlock.bgColor ?? '#f8fafc'}
                      onChange={(e) => updateSelected({ bgColor: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Text Hex</Label>
                    <Input
                      value={activeBlock.textColor ?? '#0f172a'}
                      onChange={(e) => updateSelected({ textColor: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {activeBlock.type === 'button' && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Button Hex</Label>
                    <Input
                      value={activeBlock.accentColor ?? '#2563eb'}
                      onChange={(e) => updateSelected({ accentColor: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Text Hex</Label>
                    <Input
                      value={activeBlock.textColor ?? '#ffffff'}
                      onChange={(e) => updateSelected({ textColor: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
