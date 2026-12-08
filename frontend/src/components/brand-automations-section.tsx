import {
  useCallback,
  useEffect,
  useId,
  useState,
  type FormEvent,
} from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  GitBranch,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
  Workflow,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  adminApi,
  type AutomationStatus,
  type Brand,
  type BrandAutomation,
  type BrandList,
} from '@/lib/api'
import {
  AUTOMATION_TEMPLATES,
  type AutomationTemplatePreset,
} from '@/lib/automation-templates'

interface BrandAutomationsSectionProps {
  brand: Brand
  lists: BrandList[]
  onOpenBuilder: (automationId: number) => void
  onChanged?: () => void
}

const TRIGGER_LABELS: Record<string, string> = {
  list_subscribe: 'Joins Mailing List',
  custom_field_update: 'Custom Field Updated',
  link_clicked: 'Campaign Link Clicked',
  date_anniversary: 'Date / Anniversary',
  api_event: 'API Webhook Event',
}

export function BrandAutomationsSection({
  brand,
  lists,
  onOpenBuilder,
  onChanged,
}: BrandAutomationsSectionProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | AutomationStatus>(
    'all'
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [items, setItems] = useState<BrandAutomation[]>([])
  const [activeCount, setActiveCount] = useState(0)
  const [totalEnrolled, setTotalEnrolled] = useState(0)
  const [totalCompleted, setTotalCompleted] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  // New Automation dialog
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedPreset, setSelectedPreset] = useState<
    AutomationTemplatePreset['key']
  >('welcome')
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [triggerListId, setTriggerListId] = useState<string>(
    lists[0] ? String(lists[0].id) : 'none'
  )
  const [submitting, setSubmitting] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const searchInputId = useId()
  const nameInputId = useId()
  const descInputId = useId()
  const listSelectId = useId()

  const loadAutomations = useCallback(async () => {
    setLoading(true)
    try {
      const data = await adminApi.listBrandAutomations(brand.id, {
        status: statusFilter,
        search: searchQuery,
      })
      setItems(data.items)
      setActiveCount(data.active_count)
      setTotalEnrolled(data.total_enrolled)
      setTotalCompleted(data.total_completed)
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load automations'
      )
    } finally {
      setLoading(false)
    }
  }, [brand.id, statusFilter, searchQuery])

  useEffect(() => {
    void loadAutomations()
  }, [loadAutomations])

  function openCreateDialog(presetKey: AutomationTemplatePreset['key'] = 'welcome') {
    const preset =
      AUTOMATION_TEMPLATES.find((t) => t.key === presetKey) ??
      AUTOMATION_TEMPLATES[0]
    setSelectedPreset(preset.key)
    setNewName(preset.key === 'blank' ? 'Untitled Automation' : preset.name)
    setNewDesc(preset.description)
    setTriggerListId(lists[0] ? String(lists[0].id) : 'none')
    setCreateError(null)
    setCreateOpen(true)
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreateError(null)
    const preset =
      AUTOMATION_TEMPLATES.find((t) => t.key === selectedPreset) ??
      AUTOMATION_TEMPLATES[0]
    const listIdNum =
      triggerListId !== 'none' && Number(triggerListId) > 0
        ? Number(triggerListId)
        : null

    setSubmitting(true)
    try {
      const created = await adminApi.createBrandAutomation(brand.id, {
        name: newName.trim(),
        description: newDesc.trim(),
        status: 'draft',
        trigger_type: preset.triggerType,
        trigger_list_id: listIdNum,
        flow: preset.buildFlow(brand, listIdNum),
      })
      setCreateOpen(false)
      onChanged?.()
      onOpenBuilder(created.id)
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Unable to create automation'
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleToggleActive(item: BrandAutomation, checked: boolean) {
    setError(null)
    const nextStatus: AutomationStatus = checked ? 'active' : 'paused'
    try {
      await adminApi.updateBrandAutomation(brand.id, item.id, {
        name: item.name,
        description: item.description,
        status: nextStatus,
        trigger_type: item.trigger_type,
        trigger_list_id: item.trigger_list_id,
        flow: item.flow,
      })
      setBanner(
        `Automation "${item.name}" is now ${nextStatus === 'active' ? 'Active' : 'Paused'}.`
      )
      await loadAutomations()
      onChanged?.()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update automation status'
      )
    }
  }

  async function handleDuplicate(item: BrandAutomation) {
    setError(null)
    try {
      const cloned = await adminApi.duplicateBrandAutomation(brand.id, item.id)
      setBanner(`Duplicated "${item.name}" as "${cloned.name}".`)
      await loadAutomations()
      onChanged?.()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to duplicate automation'
      )
    }
  }

  async function handleDelete(item: BrandAutomation) {
    setError(null)
    try {
      await adminApi.deleteBrandAutomation(brand.id, item.id)
      setBanner(`Deleted automation "${item.name}".`)
      await loadAutomations()
      onChanged?.()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to delete automation'
      )
    }
  }

  function listNameFor(id: number | null): string {
    if (!id) return 'Any list'
    return lists.find((l) => l.id === id)?.list_name ?? `List #${id}`
  }

  return (
    <div className="space-y-4">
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

      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">
              Visual Workflows
            </span>
            <Workflow
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">{items.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {activeCount} currently active for {brand.brand_name}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">
              Enrolled Contacts
            </span>
            <Users
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">
              {totalEnrolled.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Subscribers triggered into automation flows
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">
              Completed Journeys
            </span>
            <Zap
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">
              {totalCompleted.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Subscribers reaching end-of-flow goals
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Automations Table Card */}
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold">
                Email Automation Flows
              </h2>
              <CardDescription>
                Create multi-step visual customer journeys with email steps,
                delays, and Yes/No conditional branches.
              </CardDescription>
            </div>

            <Button type="button" onClick={() => openCreateDialog('welcome')}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Create Automation</span>
            </Button>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              value={statusFilter}
              onValueChange={(value) => {
                if (
                  value === 'all' ||
                  value === 'active' ||
                  value === 'paused' ||
                  value === 'draft'
                ) {
                  setStatusFilter(value)
                }
              }}
            >
              <TabsList aria-label="Automation status filter">
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="active">Active</TabsTrigger>
                <TabsTrigger value="paused">Paused</TabsTrigger>
                <TabsTrigger value="draft">Draft</TabsTrigger>
              </TabsList>
              <TabsContent value="all" className="hidden" />
              <TabsContent value="active" className="hidden" />
              <TabsContent value="paused" className="hidden" />
              <TabsContent value="draft" className="hidden" />
            </Tabs>

            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Label htmlFor={searchInputId} className="sr-only">
                Search automations
              </Label>
              <Input
                id={searchInputId}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workflow name..."
                className="pl-8"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <GitBranch
                className="mx-auto size-8 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-medium">
                No email automation workflows yet
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Start from a pre-built visual flow template or build one from
                scratch.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openCreateDialog('welcome')}
                >
                  <Sparkles className="size-4" aria-hidden="true" />
                  <span>Welcome Series</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openCreateDialog('split')}
                >
                  <GitBranch className="size-4" aria-hidden="true" />
                  <span>Yes/No Branch Template</span>
                </Button>
              </div>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Brand automations table"
              className="admin-table-region rounded-md border"
            >
              <Table className="admin-responsive-table">
                <TableCaption className="sr-only">
                  Visual email automation workflows for {brand.brand_name}
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Workflow</TableHead>
                    <TableHead scope="col">Trigger</TableHead>
                    <TableHead scope="col">Steps</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col" className="text-right">
                      Active
                    </TableHead>
                    <TableHead scope="col" className="text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow
                      key={item.id}
                      onClick={() => onOpenBuilder(item.id)}
                      className="cursor-pointer"
                    >
                      <TableCell scope="row">
                        <p className="font-medium hover:underline">
                          {item.name}
                        </p>
                        {item.description && (
                          <p className="max-w-md truncate text-xs text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                      </TableCell>
                      <TableCell data-label="Trigger" className="text-xs">
                        <p className="font-medium">
                          {TRIGGER_LABELS[item.trigger_type] ??
                            item.trigger_type}
                        </p>
                        <p className="text-muted-foreground">
                          {listNameFor(item.trigger_list_id)}
                        </p>
                      </TableCell>
                      <TableCell
                        data-label="Steps"
                        className="text-xs text-muted-foreground tabular-nums"
                      >
                        {item.flow.nodes.length} node(s)
                      </TableCell>
                      <TableCell data-label="Status">
                        <Badge
                          variant={
                            item.status === 'active'
                              ? 'default'
                              : item.status === 'paused'
                                ? 'secondary'
                                : 'outline'
                          }
                          className="capitalize"
                        >
                          {item.status}
                        </Badge>
                      </TableCell>
                      <TableCell
                        data-label="Active"
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end">
                          <Switch
                            checked={item.status === 'active'}
                            aria-label={`Toggle active status for ${item.name}`}
                            onCheckedChange={(checked) =>
                              void handleToggleActive(item, checked)
                            }
                          />
                        </div>
                      </TableCell>
                      <TableCell
                        data-label="Actions"
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => onOpenBuilder(item.id)}
                          >
                            <Play className="size-3" aria-hidden="true" />
                            <span>Open Flow</span>
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Duplicate ${item.name}`}
                            onClick={() => void handleDuplicate(item)}
                          >
                            <Copy className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Delete ${item.name}`}
                            onClick={() => void handleDelete(item)}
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
      </Card>

      {/* New Automation Dialog with Starter Templates */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Visual Email Automation</DialogTitle>
            <DialogDescription>
              Pick a starter flow template or blank canvas to customize in the
              visual workflow editor.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="space-y-4"
          >
            {createError && (
              <Alert variant="destructive">
                <AlertDescription>{createError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label>Starter Template</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {AUTOMATION_TEMPLATES.map((tpl) => {
                  const selected = selectedPreset === tpl.key
                  return (
                    <button
                      key={tpl.key}
                      type="button"
                      onClick={() => {
                        setSelectedPreset(tpl.key)
                        setNewName(
                          tpl.key === 'blank' ? 'Untitled Automation' : tpl.name
                        )
                        setNewDesc(tpl.description)
                      }}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? 'border-primary bg-accent text-accent-foreground'
                          : 'hover:bg-muted/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold">{tpl.name}</p>
                        <Badge variant="outline" className="text-[10px]">
                          {tpl.stepCountLabel}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {tpl.description}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={nameInputId}>Workflow Name</Label>
                <Input
                  id={nameInputId}
                  required
                  minLength={2}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={listSelectId}>Trigger Mailing List</Label>
                <Select
                  value={triggerListId}
                  onValueChange={(value) => {
                    if (value) setTriggerListId(value)
                  }}
                >
                  <SelectTrigger id={listSelectId} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Any subscriber list</SelectItem>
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
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={descInputId}>Description (optional)</Label>
              <Input
                id={descInputId}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Describe when contacts enter and exit this journey"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                <Workflow className="size-4" aria-hidden="true" />
                <span>
                  {submitting ? 'Creating...' : 'Create & Open Visual Builder'}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
