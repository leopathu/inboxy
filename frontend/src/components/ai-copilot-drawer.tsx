import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import {
  adminApi,
  type AiConversation,
  type AiMessage,
  type Brand,
} from '@/lib/api'

interface AiCopilotPanelProps {
  selectedBrand: Brand | null
  availableBrands: Brand[]
  onDataChanged?: () => void
  compact?: boolean
}

const STARTER_PROMPTS = [
  'List brands',
  'List campaigns',
  'List mailing lists',
  'Create a new list named VIP Launch Users',
  'Draft a campaign about v1.2.0 Release Highlights',
  'Create automation Welcome Onboarding',
]

export function AiCopilotPanel({
  selectedBrand,
  availableBrands,
  onDataChanged,
  compact = false,
}: AiCopilotPanelProps) {
  const [conversations, setConversations] = useState<AiConversation[]>([])
  const [activeConvId, setActiveConvId] = useState<number | null>(null)
  const [messages, setMessages] = useState<AiMessage[]>([])
  const [contextBrandId, setContextBrandId] = useState<string>(
    selectedBrand ? String(selectedBrand.id) : 'all'
  )
  const [autoApprove, setAutoApprove] = useState(false)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [actingMessageId, setActingMessageId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (selectedBrand) {
      setContextBrandId(String(selectedBrand.id))
    }
  }, [selectedBrand])

  const loadConversations = useCallback(async () => {
    try {
      const list = await adminApi.listAiConversations()
      setConversations(list)
    } catch {
      // ignore initial auth timing
    }
  }, [])

  useEffect(() => {
    void loadConversations()
  }, [loadConversations])

  async function selectConversation(convId: number) {
    setError(null)
    try {
      const detail = await adminApi.getAiConversation(convId)
      setActiveConvId(convId)
      setMessages(detail.messages)
      if (detail.conversation.brand_id) {
        setContextBrandId(String(detail.conversation.brand_id))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation.')
    }
  }

  function startNewChat() {
    setActiveConvId(null)
    setMessages([])
    setError(null)
  }

  async function handleDeleteConversation(convId: number) {
    try {
      await adminApi.deleteAiConversation(convId)
      if (activeConvId === convId) {
        startNewChat()
      }
      await loadConversations()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete thread.')
    }
  }

  async function submitMessage(text: string) {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setSending(true)
    setError(null)
    try {
      const parsedBrand =
        contextBrandId !== 'all' ? Number(contextBrandId) : selectedBrand?.id ?? null
      const res = await adminApi.sendAiChat({
        conversation_id: activeConvId,
        brand_id: parsedBrand,
        message: trimmed,
        auto_approve: autoApprove,
      })
      setActiveConvId(res.conversation.id)
      setMessages((prev) => [...prev, res.user_message, res.assistant_message])
      setInput('')
      await loadConversations()
      if (res.assistant_message.action_status === 'executed') {
        onDataChanged?.()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach AI Copilot.')
    } finally {
      setSending(false)
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault()
    void submitMessage(input)
  }

  async function handleConfirmAction(msg: AiMessage) {
    if (!activeConvId) return
    setActingMessageId(msg.id)
    setError(null)
    try {
      const updated = await adminApi.confirmAiAction(activeConvId, msg.id)
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)))
      onDataChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action execution failed.')
    } finally {
      setActingMessageId(null)
    }
  }

  async function handleCancelAction(msg: AiMessage) {
    if (!activeConvId) return
    setActingMessageId(msg.id)
    setError(null)
    try {
      const updated = await adminApi.cancelAiAction(activeConvId, msg.id)
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel action.')
    } finally {
      setActingMessageId(null)
    }
  }

  return (
    <div className={`grid gap-4 ${compact ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
      {!compact && (
        <div className="space-y-3 rounded-lg border bg-card p-3 lg:col-span-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Threads
            </span>
            <Button type="button" size="sm" variant="outline" onClick={startNewChat}>
              <Plus className="size-3.5" aria-hidden="true" />
              New Chat
            </Button>
          </div>
          <div className="space-y-1 max-h-[520px] overflow-y-auto">
            {conversations.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No previous conversations yet.
              </p>
            ) : (
              conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`flex items-center justify-between gap-1 rounded-md px-2.5 py-2 text-xs transition-colors ${
                    activeConvId === conv.id ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-muted'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectConversation(conv.id)}
                    className="min-w-0 flex-1 truncate text-left"
                  >
                    {conv.title || `Thread #${conv.id}`}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete conversation"
                    onClick={() => handleDeleteConversation(conv.id)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <div
        className={`flex flex-col rounded-lg border bg-card ${
          compact ? 'h-[calc(100vh-11rem)]' : 'min-h-[600px] lg:col-span-9'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Bot className="size-4 text-primary" aria-hidden="true" />
            <span className="text-sm font-semibold">Inboxy Copilot</span>
            {compact && (
              <Button type="button" size="sm" variant="ghost" onClick={startNewChat}>
                New
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {availableBrands.length > 0 && !selectedBrand && (
              <div className="flex items-center gap-1.5">
                <Label htmlFor="copilot-brand" className="text-xs text-muted-foreground">
                  Brand:
                </Label>
                <Select
                  value={contextBrandId}
                  onValueChange={(value) => {
                    if (value) setContextBrandId(value)
                  }}
                >
                  <SelectTrigger id="copilot-brand" className="h-8 w-[160px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Workspace Auto</SelectItem>
                    {availableBrands.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {b.brand_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <Switch
                id="copilot-auto-approve"
                checked={autoApprove}
                onCheckedChange={setAutoApprove}
              />
              <Label htmlFor="copilot-auto-approve" className="text-xs">
                Auto-approve
              </Label>
            </div>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <div className="space-y-4 py-6 text-center">
              <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Sparkles className="size-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  Manage brands, campaigns, lists, and blocklists via natural language
                </p>
                <p className="text-xs text-muted-foreground">
                  Mutating operations pause for your confirmation unless Auto-approve is enabled.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitMessage(prompt)}
                    className="rounded-full border bg-muted/40 px-3 py-1 text-xs hover:bg-muted"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-2 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-sm whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-primary text-primary-foreground'
                      : 'border bg-muted/30 text-foreground'
                  }`}
                >
                  {msg.content}
                </div>

                {msg.pending_action && (
                  <div className="w-full max-w-[88%] rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <ShieldAlert className="size-4 text-amber-600" aria-hidden="true" />
                        <span>Pending Action: {msg.pending_action.tool}</span>
                      </div>
                      <Badge
                        variant={
                          msg.action_status === 'executed'
                            ? 'default'
                            : msg.action_status === 'cancelled'
                              ? 'secondary'
                              : 'outline'
                        }
                      >
                        {msg.action_status || 'pending'}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{msg.pending_action.summary}</p>
                    <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-[11px]">
                      {JSON.stringify(msg.pending_action.arguments, null, 2)}
                    </pre>
                    {msg.action_status === 'pending' && (
                      <div className="flex gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          disabled={actingMessageId === msg.id}
                          onClick={() => handleConfirmAction(msg)}
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          {actingMessageId === msg.id ? 'Executing...' : 'Confirm Action'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={actingMessageId === msg.id}
                          onClick={() => handleCancelAction(msg)}
                        >
                          <XCircle className="size-3.5" aria-hidden="true" />
                          Cancel
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {error && (
          <div className="px-4 pb-2">
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="flex gap-2 border-t p-3">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Copilot to inspect campaigns, create lists, draft emails..."
            disabled={sending}
          />
          <Button type="submit" disabled={sending || !input.trim()}>
            <Send className="size-4" aria-hidden="true" />
            <span>{sending ? 'Thinking...' : 'Send'}</span>
          </Button>
        </form>
      </div>
    </div>
  )
}

interface AiCopilotDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedBrand: Brand | null
  availableBrands: Brand[]
  onDataChanged: () => void
}

export function AiCopilotDrawer({
  open,
  onOpenChange,
  selectedBrand,
  availableBrands,
  onDataChanged,
}: AiCopilotDrawerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-4">
        <SheetHeader className="pb-2">
          <SheetTitle className="flex items-center gap-2">
            <Bot className="size-4 text-primary" aria-hidden="true" />
            AI Application Copilot
          </SheetTitle>
          <SheetDescription>
            Shortcut: Ctrl/Cmd+K. Inspect metrics or manage resources with confirmation guardrails.
          </SheetDescription>
        </SheetHeader>
        <div className="mt-2">
          <AiCopilotPanel
            selectedBrand={selectedBrand}
            availableBrands={availableBrands}
            onDataChanged={onDataChanged}
            compact
          />
        </div>
      </SheetContent>
    </Sheet>
  )
}
