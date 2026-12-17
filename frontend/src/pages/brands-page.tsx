import {
  useEffect,
  useId,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'

import { BrandLimitFields } from '@/components/brand-limit-fields'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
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
import { Separator } from '@/components/ui/separator'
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
  type AiProvider,
  type Brand,
  type BrandCreatePayload,
  type SmtpServer,
} from '@/lib/api'

interface BrandsPageProps {
  onSelectBrand: (brand: Brand) => void
  onDataChanged: () => void
}

const INITIAL_FORM: BrandCreatePayload = {
  brand_name: '',
  from_name: '',
  from_email: '',
  reply_to_email: '',
  brand_logo: '',
  sending_limit_type: 'no_limit',
  sending_limit: null,
  reset_day_of_month: 1,
  smtp_server_id: null,
  ai_provider_id: null,
  admin_email: '',
  admin_password: '',
}

function initialsFromBrand(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function formatSendingLimit(brand: Brand): string {
  if (brand.sending_limit_type === 'no_limit') return 'No limit'
  if (brand.sending_limit_type === 'daily') {
    return `${(brand.sending_limit ?? 0).toLocaleString()} / day`
  }
  return `${(brand.sending_limit ?? 0).toLocaleString()} / month`
}

export function BrandsPage({ onSelectBrand, onDataChanged }: BrandsPageProps) {
  const [brands, setBrands] = useState<Brand[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [bannerMessage, setBannerMessage] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [formState, setFormState] = useState<BrandCreatePayload>(INITIAL_FORM)
  const [showAdminPassword, setShowAdminPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<Brand | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [smtpServers, setSmtpServers] = useState<SmtpServer[]>([])
  const [aiProviders, setAiProviders] = useState<AiProvider[]>([])

  const searchId = useId()
  const brandNameId = useId()
  const fromNameId = useId()
  const fromEmailId = useId()
  const replyToEmailId = useId()
  const brandLogoUrlId = useId()
  const brandLogoFileId = useId()
  const brandLogoHintId = useId()
  const adminEmailId = useId()
  const adminPasswordId = useId()
  const adminPasswordHintId = useId()

  async function refreshBrands(currentSearch = search) {
    setLoading(true)
    setError(null)
    try {
      const res = await adminApi.listBrands({ search: currentSearch })
      setBrands(res.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load brands')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    const timer = setTimeout(async () => {
      try {
        const [res, smtpRes, aiRes] = await Promise.all([
          adminApi.listBrands({ search }),
          adminApi.listSmtpServers().catch(() => ({
            items: [] as SmtpServer[],
            total: 0,
            default_server_id: null,
          })),
          adminApi.listAiProviders().catch(() => ({
            items: [] as AiProvider[],
            total: 0,
            default_provider_id: null,
          })),
        ])
        if (!ignore) {
          setBrands(res.items)
          setSmtpServers(smtpRes.items)
          setAiProviders(aiRes.items)
          setError(null)
        }
      } catch (err) {
        if (!ignore) {
          setError(err instanceof Error ? err.message : 'Failed to load brands')
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }, 150)

    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [search])

  function openCreateModal() {
    setFormState(INITIAL_FORM)
    setShowAdminPassword(false)
    setFormError(null)
    setCreateOpen(true)
  }

  function handleLogoFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setFormError('Please select a valid PNG, JPEG, WEBP, or GIF image.')
      return
    }
    if (file.size > 450 * 1024) {
      setFormError('Brand logo image must be smaller than 450 KB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormError(null)
        setFormState((prev) => ({ ...prev, brand_logo: reader.result as string }))
      }
    }
    reader.readAsDataURL(file)
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    if (
      formState.sending_limit_type !== 'no_limit' &&
      (!formState.sending_limit || formState.sending_limit < 1)
    ) {
      setFormError('Please enter a valid positive sending limit.')
      return
    }
    if (
      formState.sending_limit_type === 'monthly' &&
      (!formState.reset_day_of_month ||
        formState.reset_day_of_month < 1 ||
        formState.reset_day_of_month > 31)
    ) {
      setFormError('Please choose a reset day between 1 and 31.')
      return
    }
    if (formState.admin_password.length < 8) {
      setFormError('Brand admin password must be at least 8 characters long.')
      return
    }

    setSubmitting(true)
    try {
      const created = await adminApi.createBrand({
        ...formState,
        sending_limit:
          formState.sending_limit_type === 'no_limit'
            ? null
            : formState.sending_limit,
        reset_day_of_month:
          formState.sending_limit_type === 'monthly'
            ? formState.reset_day_of_month
            : null,
      })
      setCreateOpen(false)
      setBannerMessage(
        `Created brand "${created.brand_name}" and provisioned admin user ${created.admin_email}.`
      )
      await refreshBrands()
      onDataChanged()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create brand')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await adminApi.deleteBrand(deleteTarget.id)
      setDeleteTarget(null)
      await refreshBrands()
      onDataChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete brand')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Brands</h1>
          <p className="text-sm text-muted-foreground">
            Configure sender identities, sending limits, and dedicated brand admin accounts.
          </p>
        </div>
        <Button type="button" onClick={openCreateModal}>
          <Plus className="size-4" aria-hidden="true" />
          <span>Add new brand</span>
        </Button>
      </div>

      {bannerMessage && (
        <Alert role="status">
          <CheckCircle2
            className="size-4 text-emerald-500"
            aria-hidden="true"
          />
          <AlertTitle>Brand created</AlertTitle>
          <AlertDescription>{bannerMessage}</AlertDescription>
        </Alert>
      )}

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
            <h2 className="text-base font-semibold">Brands Directory</h2>
            <CardDescription>
              {loading
                ? 'Loading configured brands...'
                : `${brands.length} brand${brands.length === 1 ? '' : 's'} registered`}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1 sm:flex-initial">
              <Label htmlFor={searchId} className="sr-only">
                Search brands
              </Label>
              <Search
                className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id={searchId}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search brand, sender, admin..."
                className="pl-8"
              />
            </div>

            <Button type="button" variant="outline" onClick={openCreateModal}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Add new brand</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : brands.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="text-sm font-medium">No brands found</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Add a new brand to configure sender details and provision its brand admin account.
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-4"
                onClick={openCreateModal}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Add new brand</span>
              </Button>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Brands listing table"
              className="admin-table-region rounded-md border"
            >
              <Table className="admin-responsive-table">
                <TableCaption className="sr-only">
                  Brands with sender identity, reply-to email, sending limit, and brand admin
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Brand</TableHead>
                    <TableHead scope="col">From</TableHead>
                    <TableHead scope="col">Reply-To</TableHead>
                    <TableHead scope="col">Sending Limit</TableHead>
                    <TableHead scope="col">Brand Admin</TableHead>
                    <TableHead scope="col" className="text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {brands.map((brand) => (
                    <TableRow
                      key={brand.id}
                      onClick={() => onSelectBrand(brand)}
                      className="cursor-pointer"
                    >
                      <TableCell scope="row">
                        <div className="flex items-center gap-3">
                          <Avatar className="size-9 rounded-lg border">
                            {brand.brand_logo ? (
                              <AvatarImage
                                src={brand.brand_logo}
                                alt={`${brand.brand_name} logo`}
                              />
                            ) : null}
                            <AvatarFallback className="rounded-lg">
                              {initialsFromBrand(brand.brand_name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onSelectBrand(brand)
                              }}
                              className="inline-flex items-center gap-1 truncate text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            >
                              <span>{brand.brand_name}</span>
                              <ArrowUpRight
                                className="size-3.5 text-muted-foreground"
                                aria-hidden="true"
                              />
                            </button>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              Created{' '}
                              {new Date(brand.created_at).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell data-label="From">
                        <p className="font-medium">{brand.from_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {brand.from_email}
                        </p>
                      </TableCell>
                      <TableCell
                        data-label="Reply-To"
                        className="text-xs text-muted-foreground"
                      >
                        {brand.reply_to_email}
                      </TableCell>
                      <TableCell data-label="Sending Limit">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant={
                                brand.sending_limit_type === 'no_limit'
                                  ? 'outline'
                                  : 'secondary'
                              }
                            >
                              {brand.sending_limit_type === 'no_limit'
                                ? 'No limit'
                                : brand.sending_limit_type === 'daily'
                                  ? 'Daily Limit'
                                  : 'Monthly Limit'}
                            </Badge>
                            {brand.sending_limit_type !== 'no_limit' && (
                              <span className="text-xs font-medium tabular-nums">
                                {formatSendingLimit(brand)}
                              </span>
                            )}
                          </div>
                          {brand.sending_limit_type === 'monthly' &&
                            brand.reset_day_of_month && (
                              <span className="text-xs text-muted-foreground">
                                Resets on day {brand.reset_day_of_month}
                              </span>
                            )}
                        </div>
                      </TableCell>
                      <TableCell data-label="Brand Admin">
                        <div className="flex items-center gap-2">
                          <span className="text-sm">{brand.admin_email}</span>
                          <Badge variant="outline">Admin</Badge>
                        </div>
                      </TableCell>
                      <TableCell
                        data-label="Actions"
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${brand.brand_name}`}
                              />
                            }
                          >
                            <MoreHorizontal
                              className="size-4"
                              aria-hidden="true"
                            />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() => onSelectBrand(brand)}
                            >
                              <ArrowUpRight
                                className="size-4"
                                aria-hidden="true"
                              />
                              <span>Open dashboard</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setDeleteTarget(brand)}
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                              <span>Delete brand</span>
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

      {/* Add New Brand Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add new brand</DialogTitle>
            <DialogDescription>
              Configure sender identity, sending limits, and automatically create the brand admin user account.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="space-y-5"
          >
            {formError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            {/* 1 & 2. Brand Name & From Name */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={brandNameId}>Brand Name</Label>
                <Input
                  id={brandNameId}
                  required
                  minLength={2}
                  value={formState.brand_name}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      brand_name: e.target.value,
                    }))
                  }
                  placeholder="Northstar Mail"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={fromNameId}>From name</Label>
                <Input
                  id={fromNameId}
                  required
                  minLength={2}
                  value={formState.from_name}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      from_name: e.target.value,
                    }))
                  }
                  placeholder="Northstar Team"
                />
              </div>
            </div>

            {/* 3 & 4. From Email & Reply-To Email */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={fromEmailId}>From email</Label>
                <Input
                  id={fromEmailId}
                  type="email"
                  required
                  value={formState.from_email}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      from_email: e.target.value,
                    }))
                  }
                  placeholder="hello@northstar.dev"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={replyToEmailId}>Reply to email</Label>
                <Input
                  id={replyToEmailId}
                  type="email"
                  required
                  value={formState.reply_to_email}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      reply_to_email: e.target.value,
                    }))
                  }
                  placeholder="support@northstar.dev"
                />
              </div>
            </div>

            {/* 5. Brand Logo */}
            <div className="space-y-2">
              <Label htmlFor={brandLogoUrlId}>Brand logo</Label>
              <p
                id={brandLogoHintId}
                className="text-xs text-muted-foreground"
              >
                Paste an image URL or upload a logo file (PNG, JPEG, WEBP, GIF up to 450 KB).
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Avatar className="size-12 rounded-lg border">
                  {formState.brand_logo ? (
                    <AvatarImage
                      src={formState.brand_logo}
                      alt="Brand logo preview"
                    />
                  ) : null}
                  <AvatarFallback className="rounded-lg text-xs">
                    {formState.brand_name
                      ? initialsFromBrand(formState.brand_name)
                      : 'LOGO'}
                  </AvatarFallback>
                </Avatar>

                <div className="min-w-52 flex-1">
                  <Input
                    id={brandLogoUrlId}
                    type="url"
                    aria-describedby={brandLogoHintId}
                    value={
                      formState.brand_logo.startsWith('data:')
                        ? ''
                        : formState.brand_logo
                    }
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        brand_logo: e.target.value,
                      }))
                    }
                    placeholder="https://example.com/logo.png"
                  />
                </div>

                <div>
                  <Label
                    htmlFor={brandLogoFileId}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium transition-colors hover:bg-muted"
                  >
                    <ImagePlus className="size-4" aria-hidden="true" />
                    <span>Upload</span>
                  </Label>
                  <input
                    id={brandLogoFileId}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleLogoFileChange}
                    className="sr-only"
                  />
                </div>

                {formState.brand_logo && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Clear brand logo"
                    onClick={() =>
                      setFormState((prev) => ({ ...prev, brand_logo: '' }))
                    }
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>

            <Separator />

            {/* 6. Sending Limit */}
            <BrandLimitFields
              limitType={formState.sending_limit_type}
              sendingLimit={formState.sending_limit}
              resetDayOfMonth={formState.reset_day_of_month}
              onChange={(next) =>
                setFormState((prev) => ({ ...prev, ...next }))
              }
            />

            <div className="space-y-1.5">
              <Label htmlFor="create-brand-smtp">Preferred SMTP Relay</Label>
              <Select
                value={
                  formState.smtp_server_id
                    ? String(formState.smtp_server_id)
                    : 'default'
                }
                onValueChange={(value) => {
                  if (!value) return
                  setFormState((prev) => ({
                    ...prev,
                    smtp_server_id: value === 'default' ? null : Number(value),
                  }))
                }}
              >
                <SelectTrigger id="create-brand-smtp" className="w-full">
                  <SelectValue placeholder="Use System Default Relay" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">
                    Use System Default Relay
                  </SelectItem>
                  {smtpServers.map((srv) => (
                    <SelectItem key={srv.id} value={String(srv.id)}>
                      {srv.name} ({srv.host})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="create-brand-ai">Preferred AI Model</Label>
              <Select
                value={
                  formState.ai_provider_id
                    ? String(formState.ai_provider_id)
                    : 'default'
                }
                onValueChange={(value) => {
                  if (!value) return
                  setFormState((prev) => ({
                    ...prev,
                    ai_provider_id: value === 'default' ? null : Number(value),
                  }))
                }}
              >
                <SelectTrigger id="create-brand-ai" className="w-full">
                  <SelectValue placeholder="Use System Default AI Model" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">
                    Use System Default AI Model
                  </SelectItem>
                  {aiProviders.map((prov) => (
                    <SelectItem key={prov.id} value={String(prov.id)}>
                      {prov.name} ({prov.model_id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Separator />

            {/* 7. Brand Admin */}
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium">Brand Admin</p>
                <p className="text-xs text-muted-foreground">
                  Saving this form creates an active admin user account with these credentials.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={adminEmailId}>Brand Admin Email</Label>
                  <Input
                    id={adminEmailId}
                    type="email"
                    required
                    autoComplete="email"
                    value={formState.admin_email}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        admin_email: e.target.value,
                      }))
                    }
                    placeholder="admin@northstar.dev"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={adminPasswordId}>Brand Admin Password</Label>
                  <div className="relative">
                    <Input
                      id={adminPasswordId}
                      type={showAdminPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      aria-describedby={adminPasswordHintId}
                      value={formState.admin_password}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          admin_password: e.target.value,
                        }))
                      }
                      placeholder="Minimum 8 characters"
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={
                        showAdminPassword ? 'Hide password' : 'Show password'
                      }
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      className="absolute top-1/2 right-1 -translate-y-1/2"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  <p
                    id={adminPasswordHintId}
                    className="text-xs text-muted-foreground"
                  >
                    Minimum 8 characters. Hashed securely on save.
                  </p>
                </div>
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
                {submitting ? 'Saving...' : 'Save Brand'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Brand Confirmation */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete {deleteTarget?.brand_name}?</DialogTitle>
            <DialogDescription>
              This removes the brand sender configuration. The admin user{' '}
              {deleteTarget?.admin_email} remains listed under Users.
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
              {deleting ? 'Deleting...' : 'Delete Brand'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
