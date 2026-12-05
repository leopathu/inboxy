import { useEffect, useId, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
} from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { adminApi, type SystemSettings } from '@/lib/api'

interface SystemSettingsPageProps {
  onDataChanged: () => void
}

const TIMEZONE_OPTIONS = [
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'America/New_York', label: 'America/New_York (Eastern Time)' },
  { value: 'America/Chicago', label: 'America/Chicago (Central Time)' },
  { value: 'America/Denver', label: 'America/Denver (Mountain Time)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (Pacific Time)' },
  { value: 'Europe/London', label: 'Europe/London (GMT / BST)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (Central European)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (Central European)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (Gulf Standard Time)' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (India Standard Time)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (Singapore Time)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (Japan Standard Time)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST / AEDT)' },
] as const

export function SystemSettingsPage({ onDataChanged }: SystemSettingsPageProps) {
  const [company, setCompany] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [hasPassword, setHasPassword] = useState(false)
  const [timezone, setTimezone] = useState('UTC')
  const [apiKey, setApiKey] = useState('')
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [rotating, setRotating] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  const [showPassword, setShowPassword] = useState(false)
  const [showApiKey, setShowApiKey] = useState(false)
  const [copiedApiKey, setCopiedApiKey] = useState(false)

  const companyId = useId()
  const nameId = useId()
  const emailId = useId()
  const passwordId = useId()
  const passwordHintId = useId()
  const timezoneId = useId()
  const apiKeyId = useId()
  const apiKeyHintId = useId()

  function applyLoadedSettings(data: SystemSettings) {
    setCompany(data.company)
    setName(data.name)
    setEmail(data.email)
    setHasPassword(data.has_password)
    setPassword('')
    setTimezone(data.timezone)
    setApiKey(data.api_key)
    setUpdatedAt(data.updated_at)
  }

  useEffect(() => {
    let ignore = false

    async function fetchSettings() {
      try {
        const data = await adminApi.getSystemSettings()
        if (!ignore) {
          applyLoadedSettings(data)
          setLoadError(null)
        }
      } catch (err) {
        if (!ignore) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to load system settings'
          )
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }

    void fetchSettings()
    return () => {
      ignore = true
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaveError(null)
    setSaveMessage(null)

    if (password.trim() !== '' && password.length < 8) {
      setSaveError('Password must be at least 8 characters long.')
      return
    }

    setSaving(true)
    try {
      const updated = await adminApi.updateSystemSettings({
        company,
        name,
        email,
        password: password.trim() === '' ? undefined : password,
        timezone,
        api_key: apiKey.trim() === '' ? undefined : apiKey,
      })
      applyLoadedSettings(updated)
      setSaveMessage('System settings updated successfully.')
      onDataChanged()
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save system settings'
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleRotateApiKey() {
    setSaveError(null)
    setSaveMessage(null)
    setRotating(true)
    try {
      const updated = await adminApi.rotateSystemApiKey()
      applyLoadedSettings(updated)
      setShowApiKey(true)
      setSaveMessage('Generated and saved a new API key.')
      onDataChanged()
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to rotate API key'
      )
    } finally {
      setRotating(false)
    }
  }

  async function handleCopyApiKey() {
    if (!apiKey) return
    try {
      await navigator.clipboard.writeText(apiKey)
      setCopiedApiKey(true)
      setTimeout(() => setCopiedApiKey(false), 2000)
    } catch {
      setSaveError('Clipboard copy is unavailable in this browser context.')
    }
  }

  const timezoneOptions = TIMEZONE_OPTIONS.some((tz) => tz.value === timezone)
    ? TIMEZONE_OPTIONS
    : [{ value: timezone, label: timezone }, ...TIMEZONE_OPTIONS]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            System Settings
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage organization details, administrator credentials, timezone, and API access key.
          </p>
        </div>
        {updatedAt && (
          <Badge variant="outline" className="tabular-nums">
            Updated {new Date(updatedAt).toLocaleString()}
          </Badge>
        )}
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Unable to load system settings</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <form onSubmit={(e) => void handleSubmit(e)}>
            <CardHeader>
              <h2 className="text-base font-semibold">Profile & Credentials</h2>
              <CardDescription>
                Configure the primary system identity and regional defaults stored in FastAPI.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {saveError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertTitle>Save failed</AlertTitle>
                  <AlertDescription>{saveError}</AlertDescription>
                </Alert>
              )}

              {saveMessage && (
                <Alert role="status">
                  <CheckCircle2
                    className="size-4 text-emerald-500"
                    aria-hidden="true"
                  />
                  <AlertTitle>Saved</AlertTitle>
                  <AlertDescription>{saveMessage}</AlertDescription>
                </Alert>
              )}

              {loading ? (
                <div className="space-y-4">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={companyId}>Company</Label>
                      <Input
                        id={companyId}
                        required
                        minLength={2}
                        autoComplete="organization"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="Acme Corp"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={nameId}>Name</Label>
                      <Input
                        id={nameId}
                        required
                        minLength={2}
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Maya Lin"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={emailId}>Email</Label>
                      <Input
                        id={emailId}
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@company.com"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={timezoneId}>Select your timezone</Label>
                      <Select
                        value={timezone}
                        onValueChange={(value) => {
                          if (value) setTimezone(value)
                        }}
                      >
                        <SelectTrigger id={timezoneId} className="w-full">
                          <SelectValue placeholder="Select your timezone" />
                        </SelectTrigger>
                        <SelectContent>
                          {timezoneOptions.map((tz) => (
                            <SelectItem key={tz.value} value={tz.value}>
                              {tz.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={passwordId}>Password</Label>
                      {hasPassword && (
                        <span className="text-xs text-muted-foreground">
                          Password configured
                        </span>
                      )}
                    </div>
                    <p
                      id={passwordHintId}
                      className="text-xs text-muted-foreground"
                    >
                      Leave blank to keep your existing password, or enter at least 8 characters to update it.
                    </p>
                    <div className="relative">
                      <Input
                        id={passwordId}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        aria-describedby={passwordHintId}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          hasPassword
                            ? '•••••••••••• (unchanged)'
                            : 'Enter a strong password'
                        }
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={
                          showPassword ? 'Hide password' : 'Show password'
                        }
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute top-1/2 right-1 -translate-y-1/2"
                      >
                        {showPassword ? (
                          <EyeOff className="size-4" aria-hidden="true" />
                        ) : (
                          <Eye className="size-4" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-1.5">
                    <Label htmlFor={apiKeyId}>Your API key</Label>
                    <p
                      id={apiKeyHintId}
                      className="text-xs text-muted-foreground"
                    >
                      Use this secret token to authenticate programmatic requests against the backend API.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative min-w-60 flex-1">
                        <Input
                          id={apiKeyId}
                          type={showApiKey ? 'text' : 'password'}
                          required
                          minLength={8}
                          aria-describedby={apiKeyHintId}
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          className="pr-10 font-mono text-xs"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={
                            showApiKey ? 'Hide API key' : 'Show API key'
                          }
                          onClick={() => setShowApiKey((prev) => !prev)}
                          className="absolute top-1/2 right-1 -translate-y-1/2"
                        >
                          {showApiKey ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </Button>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleCopyApiKey()}
                        disabled={!apiKey}
                      >
                        {copiedApiKey ? (
                          <Check
                            className="size-4 text-emerald-500"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="size-4" aria-hidden="true" />
                        )}
                        <span>{copiedApiKey ? 'Copied' : 'Copy'}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        disabled={rotating || saving}
                        onClick={() => void handleRotateApiKey()}
                      >
                        <RefreshCw
                          className={`size-4 ${rotating ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{rotating ? 'Rotating...' : 'Regenerate'}</span>
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </CardContent>

            <CardFooter className="mt-4 justify-end border-t pt-4">
              <Button type="submit" disabled={loading || saving}>
                {saving ? 'Saving...' : 'Save System Settings'}
              </Button>
            </CardFooter>
          </form>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">Credential Security</h2>
            <CardDescription>
              How your system settings and secrets are stored.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3">
              <KeyRound
                className="mt-0.5 size-4 shrink-0 text-foreground"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-medium text-foreground">
                  Salted Password Hashing
                </p>
                <p className="text-xs">
                  Passwords are hashed server-side using PBKDF2-HMAC-SHA256 and never returned in API responses.
                </p>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <p className="font-medium text-foreground">Timezone Normalization</p>
              <p>
                Selected IANA timezones are validated on the FastAPI backend before persistence.
              </p>
            </div>

            <div className="space-y-1.5 text-xs">
              <p className="font-medium text-foreground">API Key Rotation</p>
              <p>
                Regenerating your API key immediately replaces the stored token and records a warning entry in Activity Logs.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
