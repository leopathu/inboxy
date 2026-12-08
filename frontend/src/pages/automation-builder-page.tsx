import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  GitBranch,
  Mail,
  Pause,
  Play,
  Plus,
  Save,
  Tag,
  Trash2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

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
  CardHeader,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  adminApi,
  type AutomationBranchType,
  type AutomationFlowGraph,
  type AutomationNode,
  type AutomationNodeType,
  type AutomationSimulateResponse,
  type AutomationStatus,
  type AutomationTriggerType,
  type Brand,
  type BrandCustomFieldRef,
  type BrandList,
} from '@/lib/api'
import {
  createDefaultNode,
  deleteNodeFromGraph,
  insertNodeOnBranch,
} from '@/lib/automation-templates'

interface AutomationBuilderPageProps {
  brand: Brand
  automationId: number
  onBackToAutomations: () => void
  onChanged?: () => void
}

const STEP_PALETTE: Array<{
  type: Exclude<AutomationNodeType, 'trigger'>
  title: string
  description: string
  icon: typeof Mail
  accent: string
}> = [
  {
    type: 'send_email',
    title: 'Send Email',
    description: 'Deliver a personalized CKEditor email with open/click tracking.',
    icon: Mail,
    accent: 'border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400',
  },
  {
    type: 'delay',
    title: 'Wait / Time Delay',
    description: 'Pause the contact for minutes, hours, days, or weeks.',
    icon: Clock,
    accent:
      'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  {
    type: 'condition',
    title: 'Condition Split (Yes / No)',
    description: 'Branch the journey based on opens, clicks, or subscriber fields.',
    icon: GitBranch,
    accent:
      'border-violet-500/40 bg-violet-500/10 text-violet-600 dark:text-violet-400',
  },
  {
    type: 'list_action',
    title: 'Subscriber Action',
    description: 'Add a tag, move between mailing lists, or update status.',
    icon: Tag,
    accent:
      'border-teal-500/40 bg-teal-500/10 text-teal-600 dark:text-teal-400',
  },
  {
    type: 'exit',
    title: 'Goal Reached / Exit',
    description: 'Mark the journey complete and exit this branch.',
    icon: Flag,
    accent:
      'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400',
  },
]

const CORE_EMAIL_TOKENS: EditorToken[] = [
  { token: '[Name,fallback=]', label: 'Name with fallback' },
  { token: '[Name]', label: 'Name' },
  { token: '[Email]', label: 'Email' },
  { token: '[webversion]', label: 'Web version' },
  { token: '[unsubscribe]', label: 'Unsubscribe' },
]

function nodeStyle(type: AutomationNodeType) {
  switch (type) {
    case 'trigger':
      return {
        badge: 'Trigger',
        border: 'border-emerald-500/45',
        iconWrap:
          'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
        Icon: Zap,
      }
    case 'send_email':
      return {
        badge: 'Send Email',
        border: 'border-sky-500/45',
        iconWrap: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
        Icon: Mail,
      }
    case 'delay':
      return {
        badge: 'Delay',
        border: 'border-amber-500/45',
        iconWrap: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
        Icon: Clock,
      }
    case 'condition':
      return {
        badge: 'If / Else Split',
        border: 'border-violet-500/45',
        iconWrap: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
        Icon: GitBranch,
      }
    case 'list_action':
      return {
        badge: 'Action',
        border: 'border-teal-500/45',
        iconWrap: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
        Icon: Tag,
      }
    case 'exit':
    default:
      return {
        badge: 'Exit',
        border: 'border-rose-500/45',
        iconWrap: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
        Icon: Flag,
      }
  }
}

function summarizeNode(node: AutomationNode, lists: BrandList[]): string {
  if (node.type === 'trigger') {
    const trig = String(node.config.trigger_type ?? 'list_subscribe')
    const listId =
      typeof node.config.list_id === 'number' ? node.config.list_id : null
    const listLabel = listId
      ? lists.find((l) => l.id === listId)?.list_name ?? `List #${listId}`
      : 'Any list'
    if (trig === 'list_subscribe') return `List: ${listLabel}`
    if (trig === 'link_clicked') return `Link click · ${listLabel}`
    if (trig === 'custom_field_update') return `Field update · ${listLabel}`
    if (trig === 'date_anniversary') return `Date rule · ${listLabel}`
    return `API event · ${listLabel}`
  }
  if (node.type === 'send_email') {
    return String(node.config.subject || 'Configure email subject...')
  }
  if (node.type === 'delay') {
    const amount = Number(node.config.amount ?? 1)
    const unit = String(node.config.unit ?? 'days')
    return `Wait ${amount} ${unit}`
  }
  if (node.type === 'condition') {
    const rule = String(node.config.rule ?? 'opened_email')
    const val = String(node.config.value ?? '')
    return val ? `${rule}: ${val}` : rule
  }
  if (node.type === 'list_action') {
    const action = String(node.config.action ?? 'add_tag')
    const val = String(node.config.value ?? '')
    return val ? `${action} -> ${val}` : action
  }
  return 'Contact exits automation'
}

export function AutomationBuilderPage({
  brand,
  automationId,
  onBackToAutomations,
  onChanged,
}: AutomationBuilderPageProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<AutomationStatus>('draft')
  const [triggerType, setTriggerType] =
    useState<AutomationTriggerType>('list_subscribe')
  const [triggerListId, setTriggerListId] = useState<number | null>(null)
  const [flow, setFlow] = useState<AutomationFlowGraph>({
    nodes: [],
    edges: [],
  })

  const [lists, setLists] = useState<BrandList[]>([])
  const [customFieldRefs, setCustomFieldRefs] = useState<BrandCustomFieldRef[]>(
    []
  )

  const [selectedNodeId, setSelectedNodeId] = useState<string>('trigger-1')
  const [inspectorTab, setInspectorTab] = useState<'edit' | 'simulate'>('edit')
  const [zoom, setZoom] = useState<number>(100)

  // Step palette insertion target
  const [insertSlot, setInsertSlot] = useState<{
    sourceId: string
    branch: AutomationBranchType
  } | null>(null)

  // Simulator state
  const [simEmail, setSimEmail] = useState('alex@example.com')
  const [simChoices, setSimChoices] = useState<Record<string, 'yes' | 'no'>>({})
  const [simResult, setSimResult] = useState<AutomationSimulateResponse | null>(
    null
  )
  const [simulating, setSimulating] = useState(false)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const nameInputId = useId()
  const descInputId = useId()
  const simEmailId = useId()

  const loadWorkflow = useCallback(async () => {
    setLoading(true)
    try {
      const [automation, listsRes, cfRes] = await Promise.all([
        adminApi.getBrandAutomation(brand.id, automationId),
        adminApi.listBrandLists(brand.id),
        adminApi.listBrandCustomFields(brand.id),
      ])
      setName(automation.name)
      setDescription(automation.description)
      setStatus(automation.status)
      setTriggerType(automation.trigger_type)
      setTriggerListId(automation.trigger_list_id)
      setFlow(automation.flow)
      setLists(listsRes.items)
      setCustomFieldRefs(cfRes)
      const trig = automation.flow.nodes.find((n) => n.type === 'trigger')
      setSelectedNodeId(trig?.id ?? automation.flow.nodes[0]?.id ?? '')
      setDirty(false)
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load email automation flow'
      )
    } finally {
      setLoading(false)
    }
  }, [brand.id, automationId])

  useEffect(() => {
    void loadWorkflow()
  }, [loadWorkflow])

  const selectedNode = useMemo(
    () => flow.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [flow.nodes, selectedNodeId]
  )

  const conditionNodes = useMemo(
    () => flow.nodes.filter((n) => n.type === 'condition'),
    [flow.nodes]
  )

  const emailTokens: EditorToken[] = useMemo(
    () => [
      ...CORE_EMAIL_TOKENS,
      ...customFieldRefs.map((cf) => ({
        token: cf.tag,
        label: `${cf.field_name} (${cf.list_name})`,
      })),
    ],
    [customFieldRefs]
  )

  async function saveWorkflow(nextStatus: AutomationStatus = status) {
    if (name.trim().length < 2) {
      setError('Workflow name must be at least 2 characters.')
      return null
    }
    setError(null)
    setNotice(null)
    setSaving(true)
    try {
      const updated = await adminApi.updateBrandAutomation(
        brand.id,
        automationId,
        {
          name: name.trim(),
          description: description.trim(),
          status: nextStatus,
          trigger_type: triggerType,
          trigger_list_id: triggerListId,
          flow,
        }
      )
      setStatus(updated.status)
      setFlow(updated.flow)
      setDirty(false)
      setNotice(
        nextStatus === 'active'
          ? 'Automation saved and activated.'
          : 'Workflow changes saved.'
      )
      onChanged?.()
      return updated
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save automation workflow'
      )
      return null
    } finally {
      setSaving(false)
    }
  }

  async function handleRunSimulation() {
    setError(null)
    setSimulating(true)
    try {
      // Persist current flow before simulating on server
      const saved = dirty ? await saveWorkflow(status) : true
      if (!saved) {
        setSimulating(false)
        return
      }
      const res = await adminApi.simulateBrandAutomation(
        brand.id,
        automationId,
        {
          contact_email: simEmail.trim() || 'alex@example.com',
          branch_choices: simChoices,
        }
      )
      setSimResult(res)
      setInspectorTab('simulate')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to simulate workflow'
      )
    } finally {
      setSimulating(false)
    }
  }

  function updateNode(
    nodeId: string,
    patch: { label?: string; configPatch?: Record<string, unknown> }
  ) {
    setFlow((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.id !== nodeId
          ? n
          : {
              ...n,
              label: patch.label ?? n.label,
              config: patch.configPatch
                ? { ...n.config, ...patch.configPatch }
                : n.config,
            }
      ),
    }))
    setDirty(true)
    setSimResult(null)
  }

  function handleInsertStep(nodeType: Exclude<AutomationNodeType, 'trigger'>) {
    if (!insertSlot) return
    const newNode = createDefaultNode(nodeType, brand, triggerListId)
    setFlow((prev) =>
      insertNodeOnBranch(prev, insertSlot.sourceId, insertSlot.branch, newNode)
    )
    setSelectedNodeId(newNode.id)
    setInspectorTab('edit')
    setInsertSlot(null)
    setDirty(true)
    setSimResult(null)
  }

  function handleDeleteNode(nodeId: string) {
    setFlow((prev) => deleteNodeFromGraph(prev, nodeId))
    if (selectedNodeId === nodeId) {
      const trig = flow.nodes.find((n) => n.type === 'trigger')
      setSelectedNodeId(trig?.id ?? '')
    }
    setDirty(true)
    setSimResult(null)
  }

  function renderAddButton(sourceId: string, branch: AutomationBranchType) {
    return (
      <div className="flex flex-col items-center">
        <div className="h-5 w-0.5 bg-border" />
        <button
          type="button"
          onClick={() => setInsertSlot({ sourceId, branch })}
          aria-label={`Insert step after ${sourceId} (${branch})`}
          className="inline-flex size-7 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-xs transition-all hover:scale-110 hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="size-3.5" aria-hidden="true" />
        </button>
        <div className="h-5 w-0.5 bg-border" />
      </div>
    )
  }

  function renderChain(
    nodeId: string | undefined,
    visitedRender: Set<string> = new Set()
  ): React.ReactNode {
    if (!nodeId || visitedRender.has(nodeId)) {
      return null
    }
    const node = flow.nodes.find((n) => n.id === nodeId)
    if (!node) return null

    const nextVisited = new Set(visitedRender)
    nextVisited.add(node.id)

    const { badge, border, iconWrap, Icon } = nodeStyle(node.type)
    const isSelected = selectedNodeId === node.id
    const simStepIndex =
      simResult?.visited_node_ids.indexOf(node.id) ?? -1
    const isHighlighted = simStepIndex >= 0

    const defaultEdge = flow.edges.find(
      (e) => e.source === node.id && e.branch === 'default'
    )
    const yesEdge = flow.edges.find(
      (e) => e.source === node.id && e.branch === 'yes'
    )
    const noEdge = flow.edges.find(
      (e) => e.source === node.id && e.branch === 'no'
    )

    return (
      <div key={node.id} className="flex flex-col items-center">
        {/* Visual Node Card */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            setSelectedNodeId(node.id)
            setInspectorTab('edit')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setSelectedNodeId(node.id)
              setInspectorTab('edit')
            }
          }}
          className={`group relative w-72 cursor-pointer rounded-xl border-2 bg-card p-3.5 text-left shadow-sm transition-all ${border} ${
            isSelected
              ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
              : 'hover:shadow-md'
          } ${
            isHighlighted
              ? 'outline-2 outline-offset-2 outline-emerald-500'
              : ''
          }`}
        >
          {isHighlighted && (
            <Badge className="absolute -top-2.5 right-3 bg-emerald-600 text-[10px] text-white">
              Step {simStepIndex + 1}
            </Badge>
          )}

          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${iconWrap}`}
              >
                <Icon className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {badge}
                </p>
                <p className="truncate text-sm font-semibold text-foreground">
                  {node.label}
                </p>
              </div>
            </div>

            {node.type !== 'trigger' && (
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={`Delete ${node.label}`}
                onClick={(e) => {
                  e.stopPropagation()
                  handleDeleteNode(node.id)
                }}
                className="opacity-70 transition-opacity hover:opacity-100"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>

          <p className="mt-2.5 truncate rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
            {summarizeNode(node, lists)}
          </p>
        </div>

        {/* Downstream Connections */}
        {node.type === 'exit' ? (
          <div className="mt-2 rounded-full border bg-muted px-3 py-0.5 text-[11px] text-muted-foreground">
            Journey completed
          </div>
        ) : node.type === 'condition' ? (
          <div className="flex flex-col items-center">
            <div className="h-5 w-0.5 bg-border" />
            {/* Horizontal Split Bar */}
            <div className="relative flex w-full min-w-[540px] justify-center gap-10 border-t-2 border-border pt-0">
              {/* Left Arm: YES */}
              <div className="flex flex-1 flex-col items-center">
                <div className="h-4 w-0.5 bg-border" />
                <Badge className="bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/20 dark:text-emerald-300">
                  Yes (True)
                </Badge>
                {renderAddButton(node.id, 'yes')}
                {yesEdge ? (
                  renderChain(yesEdge.target, nextVisited)
                ) : (
                  <div className="rounded-full border border-dashed px-3 py-1 text-[11px] text-muted-foreground">
                    End of Yes branch
                  </div>
                )}
              </div>

              {/* Right Arm: NO */}
              <div className="flex flex-1 flex-col items-center">
                <div className="h-4 w-0.5 bg-border" />
                <Badge className="bg-amber-600/15 text-amber-700 hover:bg-amber-600/20 dark:text-amber-300">
                  No (False)
                </Badge>
                {renderAddButton(node.id, 'no')}
                {noEdge ? (
                  renderChain(noEdge.target, nextVisited)
                ) : (
                  <div className="rounded-full border border-dashed px-3 py-1 text-[11px] text-muted-foreground">
                    End of No branch
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            {renderAddButton(node.id, 'default')}
            {defaultEdge ? (
              renderChain(defaultEdge.target, nextVisited)
            ) : (
              <div className="rounded-full border border-dashed px-3 py-1 text-[11px] text-muted-foreground">
                End of flow
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  const rootTrigger = flow.nodes.find((n) => n.type === 'trigger')

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-[560px] w-full rounded-xl" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5 shadow-xs">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBackToAutomations}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Automations</span>
          </Button>
          <Separator orientation="vertical" className="hidden h-5 sm:block" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor={nameInputId} className="sr-only">
                Automation Name
              </Label>
              <Input
                id={nameInputId}
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setDirty(true)
                }}
                className="h-8 w-56 font-semibold sm:w-72"
              />
              <Badge
                variant={
                  status === 'active'
                    ? 'default'
                    : status === 'paused'
                      ? 'secondary'
                      : 'outline'
                }
                className="capitalize"
              >
                {status}
              </Badge>
              {dirty && (
                <Badge variant="outline" className="text-amber-600">
                  Unsaved changes
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center rounded-lg border bg-muted/40 p-0.5"
            role="group"
            aria-label="Canvas zoom controls"
          >
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              aria-label="Zoom out"
              disabled={zoom <= 75}
              onClick={() => setZoom((z) => Math.max(75, z - 10))}
            >
              <ZoomOut className="size-3.5" aria-hidden="true" />
            </Button>
            <span className="px-2 text-xs font-medium tabular-nums">
              {zoom}%
            </span>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              aria-label="Zoom in"
              disabled={zoom >= 115}
              onClick={() => setZoom((z) => Math.min(115, z + 10))}
            >
              <ZoomIn className="size-3.5" aria-hidden="true" />
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={simulating || saving}
            onClick={() => void handleRunSimulation()}
          >
            <Play className="size-3.5" aria-hidden="true" />
            <span>{simulating ? 'Simulating...' : 'Simulate Path'}</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() => void saveWorkflow(status)}
          >
            <Save className="size-3.5" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </Button>

          {status === 'active' ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={() => void saveWorkflow('paused')}
            >
              <Pause className="size-3.5" aria-hidden="true" />
              <span>Pause</span>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void saveWorkflow('active')}
            >
              <Zap className="size-3.5" aria-hidden="true" />
              <span>Activate Flow</span>
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Check automation configuration</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert role="status">
          <CheckCircle2
            className="size-4 text-emerald-500"
            aria-hidden="true"
          />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {/* Main Split Workspace: Visual Flow Canvas + Inspector */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Visual Dot-Grid Canvas */}
        <Card className="xl:col-span-7 2xl:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b py-3">
            <div>
              <h2 className="text-sm font-semibold">Visual Workflow Canvas</h2>
              <CardDescription className="text-xs">
                Click any node to configure its settings, or click{' '}
                <strong>+</strong> on any connector to add an email, delay, or
                Yes/No split.
              </CardDescription>
            </div>
            <Badge variant="outline" className="tabular-nums">
              {flow.nodes.length} node(s)
            </Badge>
          </CardHeader>

          <CardContent className="p-0">
            <div
              className="min-h-[620px] overflow-auto rounded-b-xl p-8"
              style={{
                backgroundImage:
                  'radial-gradient(circle, color-mix(in oklab, var(--border) 75%, transparent) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              <div
                className="mx-auto flex w-fit origin-top flex-col items-center transition-transform"
                style={{ transform: `scale(${zoom / 100})` }}
              >
                {rootTrigger ? (
                  renderChain(rootTrigger.id)
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No trigger node present in workflow.
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right Inspector & Path Simulator */}
        <Card className="xl:col-span-5 2xl:col-span-4">
          <CardHeader className="border-b pb-3">
            <Tabs
              value={inspectorTab}
              onValueChange={(value) => {
                if (value === 'edit' || value === 'simulate') {
                  setInspectorTab(value)
                }
              }}
            >
              <TabsList className="w-full" aria-label="Inspector mode">
                <TabsTrigger value="edit" className="flex-1">
                  Step Inspector
                </TabsTrigger>
                <TabsTrigger value="simulate" className="flex-1">
                  Path Simulator
                </TabsTrigger>
              </TabsList>
              <TabsContent value="edit" className="hidden" />
              <TabsContent value="simulate" className="hidden" />
            </Tabs>
          </CardHeader>

          <CardContent className="space-y-4 pt-4">
            {inspectorTab === 'edit' ? (
              !selectedNode ? (
                <p className="text-sm text-muted-foreground">
                  Select any step on the canvas to configure it.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary" className="capitalize">
                      {selectedNode.type.replace('_', ' ')}
                    </Badge>
                    {selectedNode.type !== 'trigger' && (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => handleDeleteNode(selectedNode.id)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        <span>Remove step</span>
                      </Button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="node-label-input">Step Label</Label>
                    <Input
                      id="node-label-input"
                      value={selectedNode.label}
                      onChange={(e) =>
                        updateNode(selectedNode.id, { label: e.target.value })
                      }
                    />
                  </div>

                  {/* TRIGGER INSPECTOR */}
                  {selectedNode.type === 'trigger' && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="trigger-type-select">
                          Trigger Event
                        </Label>
                        <Select
                          value={triggerType}
                          onValueChange={(value) => {
                            if (value) {
                              const nextTrig = value as AutomationTriggerType
                              setTriggerType(nextTrig)
                              updateNode(selectedNode.id, {
                                configPatch: { trigger_type: nextTrig },
                              })
                            }
                          }}
                        >
                          <SelectTrigger
                            id="trigger-type-select"
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="list_subscribe">
                              Subscriber Joins Mailing List
                            </SelectItem>
                            <SelectItem value="custom_field_update">
                              Custom Field Updated
                            </SelectItem>
                            <SelectItem value="link_clicked">
                              Campaign Link Clicked
                            </SelectItem>
                            <SelectItem value="date_anniversary">
                              Specific Date / Anniversary
                            </SelectItem>
                            <SelectItem value="api_event">
                              API Custom Event
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="trigger-list-select">
                          Target Mailing List
                        </Label>
                        <Select
                          value={
                            triggerListId !== null
                              ? String(triggerListId)
                              : 'none'
                          }
                          onValueChange={(value) => {
                            if (value) {
                              const nextId =
                                value === 'none' ? null : Number(value)
                              setTriggerListId(nextId)
                              updateNode(selectedNode.id, {
                                configPatch: { list_id: nextId },
                              })
                            }
                          }}
                        >
                          <SelectTrigger
                            id="trigger-list-select"
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">
                              Any brand subscriber list
                            </SelectItem>
                            {lists.map((listItem) => (
                              <SelectItem
                                key={listItem.id}
                                value={String(listItem.id)}
                              >
                                {listItem.list_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor={descInputId}>
                          Workflow Description
                        </Label>
                        <Input
                          id={descInputId}
                          value={description}
                          onChange={(e) => {
                            setDescription(e.target.value)
                            setDirty(true)
                          }}
                          placeholder="Notes about this automation"
                        />
                      </div>
                    </div>
                  )}

                  {/* SEND EMAIL INSPECTOR */}
                  {selectedNode.type === 'send_email' && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="email-subject-input">
                          Email Subject
                        </Label>
                        <Input
                          id="email-subject-input"
                          value={String(selectedNode.config.subject ?? '')}
                          onChange={(e) =>
                            updateNode(selectedNode.id, {
                              configPatch: { subject: e.target.value },
                            })
                          }
                          placeholder="Welcome to our newsletter!"
                        />
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="email-from-name">From Name</Label>
                          <Input
                            id="email-from-name"
                            value={String(
                              selectedNode.config.from_name ?? brand.from_name
                            )}
                            onChange={(e) =>
                              updateNode(selectedNode.id, {
                                configPatch: { from_name: e.target.value },
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="email-from-addr">From Email</Label>
                          <Input
                            id="email-from-addr"
                            value={String(
                              selectedNode.config.from_email ?? brand.from_email
                            )}
                            onChange={(e) =>
                              updateNode(selectedNode.id, {
                                configPatch: { from_email: e.target.value },
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="flex items-center justify-between rounded-lg border p-2.5 text-xs">
                          <Label htmlFor="email-track-opens">Track opens</Label>
                          <Switch
                            id="email-track-opens"
                            checked={Boolean(
                              selectedNode.config.track_opens ?? true
                            )}
                            onCheckedChange={(checked) =>
                              updateNode(selectedNode.id, {
                                configPatch: { track_opens: checked },
                              })
                            }
                          />
                        </div>
                        <div className="flex items-center justify-between rounded-lg border p-2.5 text-xs">
                          <Label htmlFor="email-track-clicks">
                            Track clicks
                          </Label>
                          <Switch
                            id="email-track-clicks"
                            checked={Boolean(
                              selectedNode.config.track_clicks ?? true
                            )}
                            onCheckedChange={(checked) =>
                              updateNode(selectedNode.id, {
                                configPatch: { track_clicks: checked },
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor={`email-body-${selectedNode.id}`}>
                          Email Message (CKEditor)
                        </Label>
                        <RichTokenEditor
                          key={selectedNode.id}
                          id={`email-body-${selectedNode.id}`}
                          value={String(selectedNode.config.body_html ?? '')}
                          onChange={(html) =>
                            updateNode(selectedNode.id, {
                              configPatch: { body_html: html },
                            })
                          }
                          tokens={emailTokens}
                        />
                      </div>
                    </div>
                  )}

                  {/* DELAY INSPECTOR */}
                  {selectedNode.type === 'delay' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="delay-amount">Wait Duration</Label>
                        <Input
                          id="delay-amount"
                          type="number"
                          min={1}
                          value={Number(selectedNode.config.amount ?? 1)}
                          onChange={(e) => {
                            const amount = Math.max(
                              1,
                              Number(e.target.value) || 1
                            )
                            const unit = String(
                              selectedNode.config.unit ?? 'days'
                            )
                            updateNode(selectedNode.id, {
                              label: `Wait ${amount} ${unit}`,
                              configPatch: { amount },
                            })
                          }}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="delay-unit">Unit</Label>
                        <Select
                          value={String(selectedNode.config.unit ?? 'days')}
                          onValueChange={(value) => {
                            if (value) {
                              const amount = Number(
                                selectedNode.config.amount ?? 1
                              )
                              updateNode(selectedNode.id, {
                                label: `Wait ${amount} ${value}`,
                                configPatch: { unit: value },
                              })
                            }
                          }}
                        >
                          <SelectTrigger id="delay-unit" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="minutes">Minutes</SelectItem>
                            <SelectItem value="hours">Hours</SelectItem>
                            <SelectItem value="days">Days</SelectItem>
                            <SelectItem value="weeks">Weeks</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {/* CONDITION SPLIT INSPECTOR */}
                  {selectedNode.type === 'condition' && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="condition-rule">Condition Rule</Label>
                        <Select
                          value={String(
                            selectedNode.config.rule ?? 'opened_email'
                          )}
                          onValueChange={(value) => {
                            if (value) {
                              updateNode(selectedNode.id, {
                                configPatch: { rule: value },
                              })
                            }
                          }}
                        >
                          <SelectTrigger id="condition-rule" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="opened_email">
                              Opened previous email
                            </SelectItem>
                            <SelectItem value="clicked_link">
                              Clicked a link in email
                            </SelectItem>
                            <SelectItem value="subscriber_status">
                              Subscriber status matches
                            </SelectItem>
                            <SelectItem value="custom_field">
                              Custom field matches
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="condition-val">
                          Target Campaign / Field Value
                        </Label>
                        <Input
                          id="condition-val"
                          value={String(selectedNode.config.value ?? '')}
                          onChange={(e) =>
                            updateNode(selectedNode.id, {
                              configPatch: { value: e.target.value },
                            })
                          }
                          placeholder="e.g. Welcome Email or active"
                        />
                      </div>
                    </div>
                  )}

                  {/* SUBSCRIBER ACTION INSPECTOR */}
                  {selectedNode.type === 'list_action' && (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="action-type">Action</Label>
                        <Select
                          value={String(
                            selectedNode.config.action ?? 'add_tag'
                          )}
                          onValueChange={(value) => {
                            if (value) {
                              updateNode(selectedNode.id, {
                                configPatch: { action: value },
                              })
                            }
                          }}
                        >
                          <SelectTrigger id="action-type" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="add_tag">
                              Add Tag / Segment Label
                            </SelectItem>
                            <SelectItem value="add_to_list">
                              Add to Another List
                            </SelectItem>
                            <SelectItem value="remove_from_list">
                              Remove from List
                            </SelectItem>
                            <SelectItem value="update_field">
                              Update Custom Field
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="action-val">Tag / Value</Label>
                        <Input
                          id="action-val"
                          value={String(selectedNode.config.value ?? '')}
                          onChange={(e) =>
                            updateNode(selectedNode.id, {
                              configPatch: { value: e.target.value },
                            })
                          }
                          placeholder="vip-customer"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : (
              /* PATH SIMULATOR TAB */
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor={simEmailId}>Test Contact Email</Label>
                  <Input
                    id={simEmailId}
                    type="email"
                    value={simEmail}
                    onChange={(e) => setSimEmail(e.target.value)}
                    placeholder="alex@example.com"
                  />
                </div>

                {conditionNodes.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase">
                      Condition Outcomes
                    </p>
                    {conditionNodes.map((cond) => {
                      const val = simChoices[cond.id] ?? 'yes'
                      return (
                        <div
                          key={cond.id}
                          className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
                        >
                          <span className="truncate font-medium">
                            {cond.label}
                          </span>
                          <div className="flex shrink-0 gap-1">
                            <Button
                              type="button"
                              size="xs"
                              variant={val === 'yes' ? 'default' : 'outline'}
                              onClick={() =>
                                setSimChoices((prev) => ({
                                  ...prev,
                                  [cond.id]: 'yes',
                                }))
                              }
                            >
                              Yes
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant={val === 'no' ? 'default' : 'outline'}
                              onClick={() =>
                                setSimChoices((prev) => ({
                                  ...prev,
                                  [cond.id]: 'no',
                                }))
                              }
                            >
                              No
                            </Button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                <Button
                  type="button"
                  className="w-full"
                  disabled={simulating || saving}
                  onClick={() => void handleRunSimulation()}
                >
                  <Play className="size-4" aria-hidden="true" />
                  <span>
                    {simulating ? 'Simulating...' : 'Validate & Simulate Flow'}
                  </span>
                </Button>

                {simResult && (
                  <div className="space-y-3 border-t pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <Badge
                        variant={simResult.valid ? 'secondary' : 'destructive'}
                      >
                        {simResult.valid
                          ? 'Flow Valid'
                          : `${simResult.warnings.length} issue(s)`}
                      </Badge>
                      <span className="text-muted-foreground tabular-nums">
                        Total delay: {simResult.total_delay_hours}h
                      </span>
                    </div>

                    {simResult.warnings.length > 0 && (
                      <Alert variant="destructive">
                        <AlertDescription>
                          <ul className="list-disc space-y-1 pl-4 text-xs">
                            {simResult.warnings.map((w) => (
                              <li key={w}>{w}</li>
                            ))}
                          </ul>
                        </AlertDescription>
                      </Alert>
                    )}

                    <ol className="space-y-2">
                      {simResult.steps.map((step, idx) => (
                        <li
                          key={`${step.node_id}-${idx}`}
                          className="rounded-lg border bg-muted/30 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">
                              {idx + 1}. {step.label}
                            </span>
                            {step.branch_taken !== 'default' && (
                              <Badge variant="outline" className="uppercase">
                                {step.branch_taken}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1 text-muted-foreground">
                            {step.detail}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add Step Picker Dialog */}
      <Dialog
        open={insertSlot !== null}
        onOpenChange={(open) => {
          if (!open) setInsertSlot(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Step to Automation Flow</DialogTitle>
            <DialogDescription>
              Choose the next action, delay, or branch to insert into this path.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5">
            {STEP_PALETTE.map((option) => {
              const Icon = option.icon
              return (
                <button
                  key={option.type}
                  type="button"
                  onClick={() => handleInsertStep(option.type)}
                  className="flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors hover:border-primary hover:bg-accent"
                >
                  <div
                    className={`flex size-9 shrink-0 items-center justify-center rounded-lg border ${option.accent}`}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{option.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {option.description}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
