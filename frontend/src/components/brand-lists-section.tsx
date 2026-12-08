import { useId, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  GitBranch,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'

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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
  type BrandList,
  type OptInType,
  type SegmentEventType,
} from '@/lib/api'

const SEGMENT_EVENT_OPTIONS: Array<{
  id: SegmentEventType
  label: string
  description: string
}> = [
  {
    id: 'opened',
    label: 'Opened',
    description: 'Subscribers who opened campaigns',
  },
  {
    id: 'clicked',
    label: 'Clicked',
    description: 'Subscribers who clicked email links',
  },
  {
    id: 'subscribed',
    label: 'Subscribed',
    description: 'Currently active opted-in contacts',
  },
  {
    id: 'unsubscribed',
    label: 'Unsubscribed',
    description: 'Contacts who unsubscribed',
  },
  {
    id: 'bounced',
    label: 'Bounced',
    description: 'Contacts with email bounces',
  },
  {
    id: 'spam',
    label: 'Spam Complaint',
    description: 'Contacts flagged as spam',
  },
]

interface BrandListsSectionProps {
  brandId: number
  brandName: string
  lists: BrandList[]
  loading: boolean
  onSelectList: (list: BrandList) => void
  onChanged: () => void
}

export function BrandListsSection({
  brandId,
  brandName,
  lists,
  loading,
  onSelectList,
  onChanged,
}: BrandListsSectionProps) {
  const [createOpen, setCreateOpen] = useState(false)
  const [listName, setListName] = useState('')
  const [optInType, setOptInType] = useState<OptInType>('single')
  const [isSegment, setIsSegment] = useState(false)
  const [selectedSourceListIds, setSelectedSourceListIds] = useState<number[]>(
    []
  )
  const [selectedEvents, setSelectedEvents] = useState<SegmentEventType[]>([
    'opened',
  ])
  const [submitting, setSubmitting] = useState(false)
  const [syncingListId, setSyncingListId] = useState<number | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<BrandList | null>(null)
  const [deleting, setDeleting] = useState(false)

  const listNameId = useId()
  const segmentToggleId = useId()

  function openCreateDialog() {
    setListName('')
    setOptInType('single')
    setIsSegment(false)
    setSelectedSourceListIds(lists.length > 0 ? [lists[0].id] : [])
    setSelectedEvents(['opened'])
    setFormError(null)
    setCreateOpen(true)
  }

  function toggleSourceList(listId: number) {
    setSelectedSourceListIds((prev) =>
      prev.includes(listId)
        ? prev.filter((id) => id !== listId)
        : [...prev, listId]
    )
  }

  function toggleSegmentEvent(ev: SegmentEventType) {
    setSelectedEvents((prev) =>
      prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    if (isSegment) {
      if (selectedSourceListIds.length === 0) {
        setFormError('Select at least one source list for this Segment.')
        return
      }
      if (selectedEvents.length === 0) {
        setFormError(
          'Choose at least one event (Opened, Clicked, Unsubscribed, Bounced, etc.).'
        )
        return
      }
    }

    setSubmitting(true)
    try {
      const created = await adminApi.createBrandList(brandId, {
        list_name: listName,
        opt_in_type: optInType,
        is_segment: isSegment,
        segment_source_list_ids: isSegment ? selectedSourceListIds : [],
        segment_events: isSegment ? selectedEvents : [],
      })
      setCreateOpen(false)
      setBanner(
        created.is_segment
          ? `Created Segment list "${created.list_name}" with ${created.subscribers_count.toLocaleString()} automatically opted-in subscriber(s).`
          : `Created list "${created.list_name}" (${created.opt_in_type === 'double' ? 'Double Opt-In' : 'Single Opt-In'}).`
      )
      onChanged()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create list')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSyncSegment(item: BrandList) {
    setSyncingListId(item.id)
    setFormError(null)
    try {
      const synced = await adminApi.syncBrandSegmentList(brandId, item.id)
      setBanner(
        `Synced Segment "${synced.list_name}" — ${synced.subscribers_count.toLocaleString()} subscriber(s) currently opted in.`
      )
      onChanged()
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to sync segment list'
      )
    } finally {
      setSyncingListId(null)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await adminApi.deleteBrandList(brandId, deleteTarget.id)
      setDeleteTarget(null)
      onChanged()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to delete list')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      {banner && (
        <Alert role="status">
          <CheckCircle2
            className="size-4 text-emerald-500"
            aria-hidden="true"
          />
          <AlertTitle>List created</AlertTitle>
          <AlertDescription>{banner}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold">Lists</h2>
            <CardDescription>
              {loading
                ? 'Loading mailing lists...'
                : `${lists.length} list${lists.length === 1 ? '' : 's'} configured for ${brandName}`}
            </CardDescription>
          </div>

          <Button type="button" onClick={openCreateDialog}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Add new list</span>
          </Button>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ) : lists.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="text-sm font-medium">No lists created yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Create your first mailing list and choose Single or Double Opt-In.
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-4"
                onClick={openCreateDialog}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Add new list</span>
              </Button>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Brand lists table"
              className="admin-table-region rounded-md border"
            >
              <Table className="admin-responsive-table">
                <TableCaption className="sr-only">
                  Mailing lists for {brandName} with opt-in mode and subscriber count
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">List name</TableHead>
                    <TableHead scope="col">Opt In</TableHead>
                    <TableHead scope="col" className="text-right">
                      Subscribers
                    </TableHead>
                    <TableHead scope="col">Created</TableHead>
                    <TableHead scope="col" className="text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lists.map((item) => (
                    <TableRow
                      key={item.id}
                      onClick={() => onSelectList(item)}
                      className="cursor-pointer"
                    >
                      <TableCell scope="row" className="font-medium">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onSelectList(item)
                          }}
                          className="inline-flex items-center gap-1 text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          <span>{item.list_name}</span>
                          <ArrowUpRight
                            className="size-3.5 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </button>
                      </TableCell>
                      <TableCell data-label="Opt In">
                        {item.is_segment ? (
                          <div className="space-y-1">
                            <Badge variant="default" className="gap-1">
                              <GitBranch
                                className="size-3"
                                aria-hidden="true"
                              />
                              <span>Segment</span>
                            </Badge>
                            <p className="text-[11px] text-muted-foreground">
                              {item.segment_source_list_ids.length} list(s) ·{' '}
                              {item.segment_events.join(', ')}
                            </p>
                          </div>
                        ) : (
                          <Badge
                            variant={
                              item.opt_in_type === 'double'
                                ? 'secondary'
                                : 'outline'
                            }
                          >
                            {item.opt_in_type === 'double'
                              ? 'Double Opt-In'
                              : 'Single Opt-In'}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell
                        data-label="Subscribers"
                        className="text-right tabular-nums"
                      >
                        {item.subscribers_count.toLocaleString()}
                      </TableCell>
                      <TableCell
                        data-label="Created"
                        className="text-xs text-muted-foreground tabular-nums"
                      >
                        {new Date(item.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell
                        data-label="Actions"
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1">
                          {item.is_segment && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={syncingListId === item.id}
                              aria-label={`Sync segment ${item.list_name}`}
                              onClick={() => void handleSyncSegment(item)}
                            >
                              <RefreshCw
                                className={`size-4 ${
                                  syncingListId === item.id
                                    ? 'animate-spin'
                                    : ''
                                }`}
                                aria-hidden="true"
                              />
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${item.list_name}`}
                            onClick={() => setDeleteTarget(item)}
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

      {/* Add New List Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add new list</DialogTitle>
            <DialogDescription>
              Create a mailing list or event-driven Segment list under{' '}
              {brandName}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {formError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={listNameId}>List name</Label>
              <Input
                id={listNameId}
                required
                minLength={2}
                value={listName}
                onChange={(e) => setListName(e.target.value)}
                placeholder="Product Newsletter"
              />
            </div>

            {/* Segment Toggle Option */}
            <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
              <div>
                <Label htmlFor={segmentToggleId} className="cursor-pointer">
                  Make this list a Segment
                </Label>
                <p className="text-xs text-muted-foreground">
                  Automatically opt in subscribers from selected lists based on
                  events.
                </p>
              </div>
              <Switch
                id={segmentToggleId}
                checked={isSegment}
                onCheckedChange={setIsSegment}
              />
            </div>

            {!isSegment ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Opt In</p>
                <div
                  role="group"
                  aria-label="Opt in preference"
                  className="grid gap-2 sm:grid-cols-2"
                >
                  {(
                    [
                      {
                        id: 'single',
                        title: 'Single Opt-In',
                        description: 'Subscribes contacts immediately.',
                      },
                      {
                        id: 'double',
                        title: 'Double Opt-In',
                        description: 'Requires email confirmation.',
                      },
                    ] as const
                  ).map((option) => {
                    const selected = optInType === option.id
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setOptInType(option.id)}
                        className={`rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                          selected
                            ? 'border-primary bg-accent text-accent-foreground'
                            : 'hover:bg-muted/60'
                        }`}
                      >
                        <p className="text-sm font-medium">{option.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {option.description}
                        </p>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Select multiple lists */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">Select multiple lists</p>
                    <span className="text-xs text-muted-foreground">
                      {selectedSourceListIds.length} selected
                    </span>
                  </div>
                  {lists.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                      Create at least one regular mailing list first to source
                      subscribers from it.
                    </p>
                  ) : (
                    <div className="max-h-40 divide-y overflow-y-auto rounded-lg border">
                      {lists.map((source) => {
                        const checked = selectedSourceListIds.includes(
                          source.id
                        )
                        return (
                          <label
                            key={source.id}
                            className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-muted/50"
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSourceList(source.id)}
                                className="size-4 accent-primary"
                              />
                              <span className="font-medium">
                                {source.list_name}
                              </span>
                            </div>
                            <Badge variant="outline" className="tabular-nums">
                              {source.subscribers_count.toLocaleString()}
                            </Badge>
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Choose events */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">Choose events</p>
                    <span className="text-xs text-muted-foreground">
                      {selectedEvents.length} selected
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {SEGMENT_EVENT_OPTIONS.map((ev) => {
                      const checked = selectedEvents.includes(ev.id)
                      return (
                        <label
                          key={ev.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors ${
                            checked
                              ? 'border-primary bg-accent text-accent-foreground'
                              : 'hover:bg-muted/60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSegmentEvent(ev.id)}
                            className="mt-0.5 size-4 accent-primary"
                          />
                          <div>
                            <p className="text-xs font-semibold">{ev.label}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {ev.description}
                            </p>
                          </div>
                        </label>
                      )
                    })}
                  </div>
                </div>

                <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  Users from the selected lists matching any chosen event will be
                  opted in to this list automatically.
                </p>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? 'Creating...'
                  : isSegment
                    ? 'Save Segment List'
                    : 'Save List'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete List Confirmation */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete {deleteTarget?.list_name}?</DialogTitle>
            <DialogDescription>
              This removes the list definition from {brandName}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? 'Deleting...' : 'Delete List'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
