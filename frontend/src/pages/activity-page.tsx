import { useEffect, useId, useState } from 'react'
import { AlertCircle, Search } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/components/ui/card'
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
import { adminApi, type ActivityLog, type LogStatus } from '@/lib/api'

function logStatusVariant(
  status: LogStatus
): 'secondary' | 'outline' | 'destructive' {
  if (status === 'success') return 'secondary'
  if (status === 'warning') return 'outline'
  return 'destructive'
}

export function ActivityPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  const searchInputId = useId()

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await adminApi.listActivity({
          search,
          status: statusFilter,
        })
        setLogs(res.items)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load logs')
      } finally {
        setLoading(false)
      }
    }, 150)

    return () => clearTimeout(timer)
  }, [search, statusFilter])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Activity Logs</h1>
        <p className="text-sm text-muted-foreground">
          Review security events, user provisioning changes, and gateway warnings.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Unable to load activity logs</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">Audit Trail</h2>
            <CardDescription>
              {loading
                ? 'Fetching audit records...'
                : `${logs.length} event${logs.length === 1 ? '' : 's'} recorded`}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1 sm:flex-initial">
              <Label htmlFor={searchInputId} className="sr-only">
                Search audit logs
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
                placeholder="Search actor, action, target..."
                className="pl-8"
              />
            </div>

            <Select
              value={statusFilter}
              onValueChange={(value) => {
                if (value) setStatusFilter(value)
              }}
            >
              <SelectTrigger aria-label="Filter by event status" className="w-36">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Severities</SelectItem>
                <SelectItem value="success">Success</SelectItem>
                <SelectItem value="warning">Warning</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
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
          ) : logs.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <p className="text-sm font-medium">No audit events match your filters</p>
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Audit trail table"
              className="admin-table-region rounded-md border"
            >
              <Table className="admin-responsive-table">
                <TableCaption className="sr-only">
                  Administrative activity logs with actor, target, status, and timestamp
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Action</TableHead>
                    <TableHead scope="col">Actor</TableHead>
                    <TableHead scope="col">Target</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col">Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell scope="row" className="max-w-xs whitespace-normal">
                        <p className="font-medium">{entry.action}</p>
                        {entry.details && (
                          <p className="text-xs text-muted-foreground">
                            {entry.details}
                          </p>
                        )}
                      </TableCell>
                      <TableCell data-label="Actor">
                        <div>
                          <p className="font-medium">{entry.actor_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {entry.actor_email}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell
                        data-label="Target"
                        className="font-mono text-xs"
                      >
                        {entry.target}
                      </TableCell>
                      <TableCell data-label="Status">
                        <Badge
                          variant={logStatusVariant(entry.status)}
                          className="capitalize"
                        >
                          {entry.status}
                        </Badge>
                      </TableCell>
                      <TableCell
                        data-label="Timestamp"
                        className="text-xs text-muted-foreground tabular-nums"
                      >
                        {new Date(entry.created_at).toLocaleString()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
