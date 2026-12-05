import { useId, useState, type FormEvent } from 'react'
import { AlertCircle, ArrowUpRight, CheckCircle2, Plus, Trash2 } from 'lucide-react'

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
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { adminApi, type BrandList, type OptInType } from '@/lib/api'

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
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<BrandList | null>(null)
  const [deleting, setDeleting] = useState(false)

  const listNameId = useId()

  function openCreateDialog() {
    setListName('')
    setOptInType('single')
    setFormError(null)
    setCreateOpen(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setSubmitting(true)
    try {
      const created = await adminApi.createBrandList(brandId, {
        list_name: listName,
        opt_in_type: optInType,
      })
      setCreateOpen(false)
      setBanner(
        `Created list "${created.list_name}" (${created.opt_in_type === 'double' ? 'Double Opt-In' : 'Single Opt-In'}).`
      )
      onChanged()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create list')
    } finally {
      setSubmitting(false)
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
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${item.list_name}`}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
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
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add new list</DialogTitle>
            <DialogDescription>
              Create a mailing list under {brandName}.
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

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Creating...' : 'Save List'}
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
