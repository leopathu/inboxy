import {
  useCallback,
  useEffect,
  useId,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import {
  AlertCircle,
  AtSign,
  Ban,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Globe,
  Plus,
  Search,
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
  type BlocklistBulkImportResponse,
  type BlocklistEntryType,
  type BrandBlocklistEntry,
} from '@/lib/api'

interface BrandBlocklistSectionProps {
  brandId: number
  brandName: string
  onChanged?: () => void
}

const SAMPLE_EMAIL_BULK = `email,reason
bounce@disposable-mail.example,Hard bounce
spam.trap@junkdomain.example,Spam trap
abuse@badactor.example,Abuse complaint`

const SAMPLE_DOMAIN_BULK = `domain,reason
disposable-mail.example,Disposable domain
junkdomain.example,High bounce domain
spamhost.example,Spam complaint source`

export function BrandBlocklistSection({
  brandId,
  brandName,
  onChanged,
}: BrandBlocklistSectionProps) {
  const [activeTab, setActiveTab] = useState<'all' | BlocklistEntryType>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const [entries, setEntries] = useState<BrandBlocklistEntry[]>([])
  const [emailCount, setEmailCount] = useState(0)
  const [domainCount, setDomainCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const [selectedIds, setSelectedIds] = useState<number[]>([])

  // Add single block modal
  const [addOpen, setAddOpen] = useState(false)
  const [addType, setAddType] = useState<BlocklistEntryType>('email')
  const [addValue, setAddValue] = useState('')
  const [addReason, setAddReason] = useState('')
  const [addSubmitting, setAddSubmitting] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  // Bulk import modal
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkType, setBulkType] = useState<BlocklistEntryType>('email')
  const [bulkCsvText, setBulkCsvText] = useState('')
  const [bulkDefaultReason, setBulkDefaultReason] = useState('')
  const [bulkSubmitting, setBulkSubmitting] = useState(false)
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [bulkResult, setBulkResult] =
    useState<BlocklistBulkImportResponse | null>(null)

  const [bulkDeleting, setBulkDeleting] = useState(false)

  const searchInputId = useId()
  const addValueId = useId()
  const addReasonId = useId()
  const bulkFileId = useId()
  const bulkReasonId = useId()
  const bulkTextId = useId()

  const loadBlocklist = useCallback(async () => {
    setLoading(true)
    try {
      const data = await adminApi.listBrandBlocklist(brandId, {
        entry_type: activeTab,
        search: searchQuery,
      })
      setEntries(data.items)
      setEmailCount(data.email_count)
      setDomainCount(data.domain_count)
      setSelectedIds((prev) =>
        prev.filter((id) => data.items.some((entry) => entry.id === id))
      )
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load blocklist rules'
      )
    } finally {
      setLoading(false)
    }
  }, [brandId, activeTab, searchQuery])

  useEffect(() => {
    void loadBlocklist()
  }, [loadBlocklist])

  function openAddDialog(defaultType?: BlocklistEntryType) {
    const resolvedType =
      defaultType ?? (activeTab === 'domain' ? 'domain' : 'email')
    setAddType(resolvedType)
    setAddValue('')
    setAddReason('')
    setAddError(null)
    setAddOpen(true)
  }

  function openBulkDialog(defaultType?: BlocklistEntryType) {
    const resolvedType =
      defaultType ?? (activeTab === 'domain' ? 'domain' : 'email')
    setBulkType(resolvedType)
    setBulkCsvText('')
    setBulkDefaultReason('')
    setBulkError(null)
    setBulkResult(null)
    setBulkOpen(true)
  }

  async function handleAddSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAddError(null)
    setAddSubmitting(true)
    try {
      const created = await adminApi.createBrandBlocklistEntry(brandId, {
        entry_type: addType,
        value: addValue,
        reason: addReason,
      })
      setAddOpen(false)
      setBanner(
        `Added ${created.entry_type} block "${created.value}" to ${brandName}.`
      )
      await loadBlocklist()
      onChanged?.()
    } catch (err) {
      setAddError(
        err instanceof Error ? err.message : 'Unable to add blocklist entry'
      )
    } finally {
      setAddSubmitting(false)
    }
  }

  async function handleBulkImportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBulkError(null)
    setBulkResult(null)
    if (!bulkCsvText.trim()) {
      setBulkError('Paste entries or upload a CSV/TXT file to import.')
      return
    }
    setBulkSubmitting(true)
    try {
      const result = await adminApi.bulkImportBrandBlocklist(brandId, {
        entry_type: bulkType,
        csv_text: bulkCsvText,
        default_reason: bulkDefaultReason,
      })
      setBulkResult(result)
      setBanner(
        `Bulk ${result.entry_type} import complete: ${result.imported} added, ${result.duplicates} duplicate(s), ${result.invalid} invalid.`
      )
      await loadBlocklist()
      if (result.imported > 0) {
        onChanged?.()
      }
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : 'Bulk blocklist import failed'
      )
    } finally {
      setBulkSubmitting(false)
    }
  }

  function handleBulkFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBulkCsvText(reader.result)
        setBulkError(null)
      }
    }
    reader.readAsText(file)
    event.target.value = ''
  }

  async function handleDeleteSingle(entry: BrandBlocklistEntry) {
    setError(null)
    try {
      await adminApi.deleteBrandBlocklistEntry(brandId, entry.id)
      setBanner(`Removed ${entry.entry_type} block "${entry.value}".`)
      await loadBlocklist()
      onChanged?.()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to remove blocklist rule'
      )
    }
  }

  async function handleBulkDelete() {
    if (selectedIds.length === 0) return
    setBulkDeleting(true)
    setError(null)
    try {
      const res = await adminApi.bulkDeleteBrandBlocklist(brandId, selectedIds)
      setBanner(`Removed ${res.deleted_count} blocklist rule(s).`)
      setSelectedIds([])
      await loadBlocklist()
      onChanged?.()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to remove selected entries'
      )
    } finally {
      setBulkDeleting(false)
    }
  }

  function toggleRowSelection(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const allSelected =
    entries.length > 0 && entries.every((item) => selectedIds.includes(item.id))

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(entries.map((item) => item.id))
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
          <AlertDescription>{banner}</AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">
              Total Blocked Rules
            </span>
            <Ban className="size-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">
              {(emailCount + domainCount).toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Active suppression rules for {brandName}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">
              Email Blocks
            </span>
            <AtSign
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">
              {emailCount.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Exact email addresses suppressed
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium text-muted-foreground">
              Domain Blocks
            </span>
            <Globe
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">
              {domainCount.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Entire domains blocked on import & signup
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Blocklist Card */}
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold">Suppression & Blocklist</h2>
              <CardDescription>
                Addresses and domains listed here cannot subscribe or be bulk
                imported into {brandName}&apos;s lists.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={bulkDeleting}
                  onClick={() => void handleBulkDelete()}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span>
                    {bulkDeleting
                      ? 'Removing...'
                      : `Delete Selected (${selectedIds.length})`}
                  </span>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openBulkDialog()}
              >
                <FileSpreadsheet className="size-4" aria-hidden="true" />
                <span>Bulk Import</span>
              </Button>

              <a
                href={adminApi.getBrandBlocklistExportUrl(brandId, {
                  entry_type: activeTab,
                  search: searchQuery,
                })}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium transition-colors hover:bg-muted"
              >
                <Download className="size-4" aria-hidden="true" />
                <span>Export CSV</span>
              </a>

              <Button
                type="button"
                size="sm"
                onClick={() => openAddDialog()}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>
                  {activeTab === 'domain'
                    ? 'Add Domain Block'
                    : activeTab === 'email'
                      ? 'Add Email Block'
                      : 'Add Block'}
                </span>
              </Button>
            </div>
          </div>

          {/* Filter Tabs + Search */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              value={activeTab}
              onValueChange={(value) => {
                if (
                  value === 'all' ||
                  value === 'email' ||
                  value === 'domain'
                ) {
                  setActiveTab(value)
                }
              }}
            >
              <TabsList aria-label="Blocklist type filter">
                <TabsTrigger value="all">
                  All ({emailCount + domainCount})
                </TabsTrigger>
                <TabsTrigger value="email">
                  Email Blocks ({emailCount})
                </TabsTrigger>
                <TabsTrigger value="domain">
                  Domain Blocks ({domainCount})
                </TabsTrigger>
              </TabsList>
              <TabsContent value="all" className="hidden" />
              <TabsContent value="email" className="hidden" />
              <TabsContent value="domain" className="hidden" />
            </Tabs>

            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Label htmlFor={searchInputId} className="sr-only">
                Search blocklist entries
              </Label>
              <Input
                id={searchInputId}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search email, domain, or reason..."
                className="pl-8"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="text-sm font-medium">
                No {activeTab === 'all' ? 'blocklist rules' : `${activeTab} blocks`}{' '}
                found
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Add individual email/domain blocks or bulk import lists of
                blocked addresses and domains.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openBulkDialog('email')}
                >
                  Bulk Import Emails
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openBulkDialog('domain')}
                >
                  Bulk Import Domains
                </Button>
              </div>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Brand blocklist table"
              className="admin-table-region rounded-md border"
            >
              <Table className="admin-responsive-table">
                <TableCaption className="sr-only">
                  Blocked emails and domains for {brandName}
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col" className="w-10">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        aria-label="Select all visible blocklist rows"
                        className="size-4 accent-primary"
                      />
                    </TableHead>
                    <TableHead scope="col">Type</TableHead>
                    <TableHead scope="col">Blocked Value</TableHead>
                    <TableHead scope="col">Reason</TableHead>
                    <TableHead scope="col">Blocked On</TableHead>
                    <TableHead scope="col" className="text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(entry.id)}
                          onChange={() => toggleRowSelection(entry.id)}
                          aria-label={`Select ${entry.value}`}
                          className="size-4 accent-primary"
                        />
                      </TableCell>
                      <TableCell data-label="Type">
                        <Badge
                          variant={
                            entry.entry_type === 'domain'
                              ? 'secondary'
                              : 'outline'
                          }
                          className="capitalize"
                        >
                          {entry.entry_type === 'domain' ? (
                            <Globe className="mr-1 size-3" aria-hidden="true" />
                          ) : (
                            <AtSign
                              className="mr-1 size-3"
                              aria-hidden="true"
                            />
                          )}
                          {entry.entry_type}
                        </Badge>
                      </TableCell>
                      <TableCell scope="row" className="font-mono text-sm">
                        {entry.entry_type === 'domain'
                          ? `@${entry.value}`
                          : entry.value}
                      </TableCell>
                      <TableCell
                        data-label="Reason"
                        className="text-sm text-muted-foreground"
                      >
                        {entry.reason || '—'}
                      </TableCell>
                      <TableCell
                        data-label="Blocked On"
                        className="text-xs text-muted-foreground tabular-nums"
                      >
                        {new Date(entry.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell data-label="Actions" className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Unblock ${entry.value}`}
                          onClick={() => void handleDeleteSingle(entry)}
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

      {/* Single Add Block Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Blocklist Rule</DialogTitle>
            <DialogDescription>
              Block an email address or entire domain for {brandName}.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleAddSubmit(e)}
            className="space-y-4"
          >
            {addError && (
              <Alert variant="destructive">
                <AlertDescription>{addError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label>Block Type</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={addType === 'email' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setAddType('email')}
                >
                  <AtSign className="size-4" aria-hidden="true" />
                  <span>Email Block</span>
                </Button>
                <Button
                  type="button"
                  variant={addType === 'domain' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setAddType('domain')}
                >
                  <Globe className="size-4" aria-hidden="true" />
                  <span>Domain Block</span>
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={addValueId}>
                {addType === 'email' ? 'Email address' : 'Domain name'}
              </Label>
              <Input
                id={addValueId}
                required
                value={addValue}
                onChange={(e) => setAddValue(e.target.value)}
                placeholder={
                  addType === 'email'
                    ? 'spammer@example.com'
                    : 'disposable-mail.example'
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={addReasonId}>Reason (optional)</Label>
              <Input
                id={addReasonId}
                value={addReason}
                onChange={(e) => setAddReason(e.target.value)}
                placeholder="Spam complaint or hard bounce"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={addSubmitting}>
                {addSubmitting ? 'Adding...' : 'Add Block'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Import Dialog (Email Blocks / Domain Blocks) */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Bulk Import Blocklist</DialogTitle>
            <DialogDescription>
              Import multiple email blocks or domain blocks via CSV, file
              upload, or newline/comma-separated text.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleBulkImportSubmit(e)}
            className="space-y-4"
          >
            {bulkError && (
              <Alert variant="destructive">
                <AlertDescription>{bulkError}</AlertDescription>
              </Alert>
            )}

            {bulkResult && (
              <Alert>
                <CheckCircle2
                  className="size-4 text-emerald-500"
                  aria-hidden="true"
                />
                <AlertTitle>Import Summary</AlertTitle>
                <AlertDescription className="space-y-1 text-xs">
                  <p>
                    Imported: <strong>{bulkResult.imported}</strong> ·
                    Duplicates skipped: <strong>{bulkResult.duplicates}</strong>{' '}
                    · Invalid: <strong>{bulkResult.invalid}</strong>
                  </p>
                  {bulkResult.errors.length > 0 && (
                    <ul className="list-disc pl-4 text-destructive">
                      {bulkResult.errors.slice(0, 5).map((errLine) => (
                        <li key={errLine}>{errLine}</li>
                      ))}
                    </ul>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label>Import Target</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={bulkType === 'email' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setBulkType('email')}
                >
                  <AtSign className="size-4" aria-hidden="true" />
                  <span>Email Blocks</span>
                </Button>
                <Button
                  type="button"
                  variant={bulkType === 'domain' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setBulkType('domain')}
                >
                  <Globe className="size-4" aria-hidden="true" />
                  <span>Domain Blocks</span>
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={bulkFileId}>Upload CSV / TXT file</Label>
                <Input
                  id={bulkFileId}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  onChange={handleBulkFileUpload}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={bulkReasonId}>Default reason (optional)</Label>
                <Input
                  id={bulkReasonId}
                  value={bulkDefaultReason}
                  onChange={(e) => setBulkDefaultReason(e.target.value)}
                  placeholder="Bulk suppression import"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={bulkTextId}>
                  {bulkType === 'email'
                    ? 'Email addresses (CSV or one per line)'
                    : 'Domain names (CSV or one per line)'}
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    setBulkCsvText(
                      bulkType === 'email'
                        ? SAMPLE_EMAIL_BULK
                        : SAMPLE_DOMAIN_BULK
                    )
                  }
                >
                  Fill sample CSV
                </Button>
              </div>
              <textarea
                id={bulkTextId}
                rows={6}
                value={bulkCsvText}
                onChange={(e) => setBulkCsvText(e.target.value)}
                placeholder={
                  bulkType === 'email'
                    ? SAMPLE_EMAIL_BULK
                    : SAMPLE_DOMAIN_BULK
                }
                className="w-full rounded-lg border border-input bg-transparent p-2.5 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBulkOpen(false)}
              >
                Close
              </Button>
              <Button type="submit" disabled={bulkSubmitting}>
                <FileSpreadsheet className="size-4" aria-hidden="true" />
                <span>
                  {bulkSubmitting
                    ? 'Importing...'
                    : `Import ${bulkType === 'email' ? 'Email' : 'Domain'} Blocks`}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
