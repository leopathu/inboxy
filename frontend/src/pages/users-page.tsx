import { useEffect, useId, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserCog,
} from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
  type User,
  type UserCreatePayload,
  type UserRole,
  type UserStatus,
} from '@/lib/api'

interface UsersPageProps {
  createDialogTriggerCount: number
  onDataChanged: () => void
}

function initialsFromName(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function statusBadgeVariant(
  status: UserStatus
): 'secondary' | 'outline' | 'destructive' {
  if (status === 'active') return 'secondary'
  if (status === 'invited') return 'outline'
  return 'destructive'
}

export function UsersPage({
  createDialogTriggerCount,
  onDataChanged,
}: UsersPageProps) {
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')

  const [formOpen, setFormOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [formState, setFormState] = useState<UserCreatePayload>({
    name: '',
    email: '',
    role: 'viewer',
    status: 'invited',
    department: 'Operations',
  })
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null)
  const [deleting, setDeleting] = useState(false)

  const searchInputId = useId()
  const nameInputId = useId()
  const emailInputId = useId()
  const emailHintId = useId()
  const departmentInputId = useId()
  const roleSelectId = useId()
  const statusSelectId = useId()

  async function loadUsers(
    currentSearch = search,
    currentRole = roleFilter,
    currentStatus = statusFilter
  ) {
    setLoading(true)
    setError(null)
    try {
      const result = await adminApi.listUsers({
        search: currentSearch,
        role: currentRole,
        status: currentStatus,
      })
      setUsers(result.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers(search, roleFilter, statusFilter)
    }, 150)
    return () => clearTimeout(timer)
  }, [search, roleFilter, statusFilter])

  useEffect(() => {
    if (createDialogTriggerCount > 0) {
      openCreateDialog()
    }
  }, [createDialogTriggerCount])

  function openCreateDialog() {
    setEditingUser(null)
    setFormState({
      name: '',
      email: '',
      role: 'viewer',
      status: 'invited',
      department: 'Operations',
    })
    setFormError(null)
    setFormOpen(true)
  }

  function openEditDialog(user: User) {
    setEditingUser(user)
    setFormState({
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      department: user.department,
    })
    setFormError(null)
    setFormOpen(true)
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setSubmitting(true)
    try {
      if (editingUser) {
        await adminApi.updateUser(editingUser.id, formState)
      } else {
        await adminApi.createUser(formState)
      }
      setFormOpen(false)
      await loadUsers()
      onDataChanged()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save user')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleQuickToggleStatus(user: User) {
    const nextStatus: UserStatus =
      user.status === 'active' ? 'suspended' : 'active'
    try {
      await adminApi.updateUser(user.id, { status: nextStatus })
      await loadUsers()
      onDataChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status')
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await adminApi.deleteUser(deleteTarget.id)
      setDeleteTarget(null)
      await loadUsers()
      onDataChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove user')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
          <p className="text-sm text-muted-foreground">
            Provision team members, manage RBAC roles, and control access status.
          </p>
        </div>
        <Button type="button" onClick={openCreateDialog}>
          <Plus className="size-4" aria-hidden="true" />
          <span>Add Member</span>
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">Directory</h2>
            <CardDescription>
              {loading
                ? 'Loading workspace members...'
                : `${users.length} member${users.length === 1 ? '' : 's'} matching filters`}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1 sm:flex-initial">
              <Label htmlFor={searchInputId} className="sr-only">
                Search users by name, email, or department
              </Label>
              <Search
                className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id={searchInputId}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, dept..."
                className="pl-8"
              />
            </div>

            <Select
              value={roleFilter}
              onValueChange={(value) => {
                if (value) setRoleFilter(value)
              }}
            >
              <SelectTrigger aria-label="Filter by role" className="w-32">
                <SelectValue placeholder="Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="editor">Editor</SelectItem>
                <SelectItem value="viewer">Viewer</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(value) => {
                if (value) setStatusFilter(value)
              }}
            >
              <SelectTrigger aria-label="Filter by status" className="w-36">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="invited">Invited</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ) : users.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="text-sm font-medium">No matching members found</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Try clearing your search filters or invite a new member.
              </p>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Workspace member directory"
              className="admin-table-region rounded-md border"
            >
              <Table className="admin-responsive-table">
                <TableCaption className="sr-only">
                  Workspace users with role, department, status, and actions
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Member</TableHead>
                    <TableHead scope="col">Department</TableHead>
                    <TableHead scope="col">Role</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col">Joined</TableHead>
                    <TableHead scope="col" className="text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell scope="row">
                        <div className="flex items-center gap-3">
                          <Avatar className="size-8">
                            <AvatarFallback>
                              {initialsFromName(user.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="truncate font-medium">{user.name}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell data-label="Department">
                        {user.department}
                      </TableCell>
                      <TableCell data-label="Role">
                        <Badge variant="outline" className="capitalize">
                          {user.role}
                        </Badge>
                      </TableCell>
                      <TableCell data-label="Status">
                        <Badge
                          variant={statusBadgeVariant(user.status)}
                          className="capitalize"
                        >
                          {user.status}
                        </Badge>
                      </TableCell>
                      <TableCell
                        data-label="Joined"
                        className="text-muted-foreground tabular-nums"
                      >
                        {new Date(user.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell data-label="Actions" className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${user.name}`}
                              />
                            }
                          >
                            <MoreHorizontal className="size-4" aria-hidden="true" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEditDialog(user)}>
                              <UserCog className="size-4" aria-hidden="true" />
                              <span>Edit details</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void handleQuickToggleStatus(user)}
                            >
                              <UserCheck className="size-4" aria-hidden="true" />
                              <span>
                                {user.status === 'active'
                                  ? 'Suspend access'
                                  : 'Activate access'}
                              </span>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setDeleteTarget(user)}
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                              <span>Remove member</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Member Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingUser ? `Edit ${editingUser.name}` : 'Invite New Member'}
            </DialogTitle>
            <DialogDescription>
              {editingUser
                ? 'Update profile details, department, or permission tier.'
                : 'Provision a new workspace account via FastAPI.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-4">
            {formError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={nameInputId}>Full Name</Label>
              <Input
                id={nameInputId}
                required
                minLength={2}
                autoComplete="name"
                value={formState.name}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Jordan Avery"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={emailInputId}>Work Email</Label>
              <p id={emailHintId} className="text-xs text-muted-foreground">
                Must be a unique company email address.
              </p>
              <Input
                id={emailInputId}
                type="email"
                required
                autoComplete="email"
                aria-describedby={emailHintId}
                value={formState.email}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, email: e.target.value }))
                }
                placeholder="jordan@inboxy.dev"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={departmentInputId}>Department</Label>
              <Input
                id={departmentInputId}
                required
                minLength={2}
                value={formState.department}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    department: e.target.value,
                  }))
                }
                placeholder="Platform"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={roleSelectId}>Role</Label>
                <Select
                  value={formState.role}
                  onValueChange={(value) => {
                    if (value) {
                      setFormState((prev) => ({
                        ...prev,
                        role: value as UserRole,
                      }))
                    }
                  }}
                >
                  <SelectTrigger id={roleSelectId} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="editor">Editor</SelectItem>
                    <SelectItem value="viewer">Viewer</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={statusSelectId}>Status</Label>
                <Select
                  value={formState.status}
                  onValueChange={(value) => {
                    if (value) {
                      setFormState((prev) => ({
                        ...prev,
                        status: value as UserStatus,
                      }))
                    }
                  }}
                >
                  <SelectTrigger id={statusSelectId} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="invited">Invited</SelectItem>
                    <SelectItem value="suspended">Suspended</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? 'Saving...'
                  : editingUser
                    ? 'Save Changes'
                    : 'Create Member'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove {deleteTarget?.name}?</DialogTitle>
            <DialogDescription>
              This permanently revokes access for {deleteTarget?.email} and logs
              the removal in the audit trail.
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
              {deleting ? 'Removing...' : 'Remove Member'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
