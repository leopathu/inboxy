import {
  useId,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Command,
  Database,
  Eye,
  EyeOff,
  ImagePlus,
  Rocket,
  ShieldCheck,
  X,
} from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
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
import { Switch } from '@/components/ui/switch'
import {
  adminApi,
  type AuthUser,
  type DatabaseConfigPayload,
  type DatabaseEngineType,
  type InstallStatusResponse,
  type InstallTestDatabaseResponse,
} from '@/lib/api'

interface InstallWizardPageProps {
  installStatus: InstallStatusResponse
  onInstalled: (payload: {
    appName: string
    appLogo: string
    user: AuthUser
  }) => void
}

const TIMEZONE_OPTIONS = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
]

export function InstallWizardPage({
  installStatus,
  onInstalled,
}: InstallWizardPageProps) {
  const defaultDialect = installStatus.current_database_dialect
  const defaultSqlitePath = installStatus.sqlite_default_path
  const envConfigured = Boolean(installStatus.env_database_configured)
  const parsedDefaults = installStatus.default_db_config ?? {}
  const [step, setStep] = useState<1 | 2 | 3>(1)

  // Step 1: Application Settings & Branding
  const [appName, setAppName] = useState('Inboxy')
  const [appLogo, setAppLogo] = useState('/inboxy-logo.png')
  const [company, setCompany] = useState('')
  const [supportEmail, setSupportEmail] = useState('')
  const [timezone, setTimezone] = useState('UTC')
  const [requireMfa, setRequireMfa] = useState(false)

  // Step 2: Super Admin User
  const [adminName, setAdminName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  // Step 3: Database Settings (auto-uses Docker/env DATABASE_URL if present; PostgreSQL default otherwise)
  const [database, setDatabase] = useState<DatabaseConfigPayload>({
    db_type:
      parsedDefaults.db_type ||
      (defaultDialect === 'mysql' ? 'mysql' : 'postgresql'),
    use_configured_env_db: envConfigured,
    sqlite_path:
      parsedDefaults.sqlite_path || defaultSqlitePath || './inboxy_admin.db',
    pg_host: parsedDefaults.pg_host || 'localhost',
    pg_port: parsedDefaults.pg_port || 5432,
    pg_database: parsedDefaults.pg_database || 'inboxy',
    pg_username: parsedDefaults.pg_username || 'postgres',
    pg_password: '',
    pg_sslmode: 'prefer',
    mysql_host: parsedDefaults.mysql_host || 'localhost',
    mysql_port: parsedDefaults.mysql_port || 3306,
    mysql_database: parsedDefaults.mysql_database || 'inboxy',
    mysql_username: parsedDefaults.mysql_username || 'root',
    mysql_password: '',
    custom_url: '',
  })
  const [seedDemoData, setSeedDemoData] = useState(false)
  const [testingDb, setTestingDb] = useState(false)
  const [dbTestResult, setDbTestResult] =
    useState<InstallTestDatabaseResponse | null>(null)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const logoFileId = useId()
  const tzId = useId()
  const dbTypeId = useId()
  const sslModeId = useId()

  function handleLogoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > 450 * 1024) {
      setError('Application logo must be an image under 450 KB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setError(null)
        setAppLogo(reader.result)
      }
    }
    reader.readAsDataURL(file)
  }

  function validateStep1(): boolean {
    if (appName.trim().length < 2) {
      setError('Application name must be at least 2 characters.')
      return false
    }
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailPattern.test(supportEmail.trim())) {
      setError('Enter a valid support email address.')
      return false
    }
    return true
  }

  function validateStep2(): boolean {
    if (adminName.trim().length < 2) {
      setError('Super admin full name is required.')
      return false
    }
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailPattern.test(adminEmail.trim())) {
      setError('Enter a valid super admin email address.')
      return false
    }
    if (adminPassword.length < 8) {
      setError('Super admin password must be at least 8 characters.')
      return false
    }
    if (adminPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return false
    }
    return true
  }

  function handleNext() {
    setError(null)
    if (step === 1 && validateStep1()) {
      if (!adminEmail && supportEmail) {
        setAdminEmail(supportEmail)
      }
      setStep(2)
      return
    }
    if (step === 2 && validateStep2()) {
      setStep(3)
    }
  }

  async function handleTestConnection() {
    setError(null)
    setDbTestResult(null)
    setTestingDb(true)
    try {
      const res = await adminApi.testInstallDatabase(database)
      setDbTestResult(res)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to test database.'
      )
    } finally {
      setTestingDb(false)
    }
  }

  async function handleFinishInstall(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (!validateStep1()) {
      setStep(1)
      return
    }
    if (!validateStep2()) {
      setStep(2)
      return
    }

    setSubmitting(true)
    try {
      const res = await adminApi.completeInstall({
        app_name: appName.trim(),
        app_logo: appLogo.trim(),
        company: company.trim() || appName.trim(),
        support_email: supportEmail.trim(),
        timezone,
        require_mfa: requireMfa,
        seed_demo_data: seedDemoData,
        admin_name: adminName.trim(),
        admin_email: adminEmail.trim(),
        admin_password: adminPassword,
        database,
      })
      onInstalled({
        appName: res.app_name,
        appLogo: res.app_logo,
        user: res.user,
      })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Installation failed. Check inputs.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4 md:p-8">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          {!appLogo || appLogo === '/inboxy-logo.png' ? (
            <div className="rounded-2xl border bg-white px-4 py-2.5 shadow-sm">
              <img
                src="/inboxy-logo.png"
                alt={appName || 'Inboxy'}
                className="h-11 w-auto object-contain"
              />
            </div>
          ) : (
            <Avatar className="size-12 rounded-xl border bg-white shadow-sm">
              <AvatarImage src={appLogo} alt={appName || 'App Logo'} />
              <AvatarFallback className="rounded-xl bg-primary text-primary-foreground">
                <Command className="size-5" aria-hidden="true" />
              </AvatarFallback>
            </Avatar>
          )}
          <Badge variant="outline">First-Run Setup Wizard</Badge>
          <h1 className="text-2xl font-semibold tracking-tight">
            Install {appName.trim() || 'Inboxy'}
          </h1>
          <p className="max-w-lg text-sm text-muted-foreground">
            Configure your application identity, create the Super Admin
            account, and verify database connectivity in three quick steps.
          </p>
        </div>

        {/* 3-Step Indicator */}
        <ol className="grid gap-2 sm:grid-cols-3">
          {(
            [
              { num: 1, title: 'App Identity', icon: Building2 },
              { num: 2, title: 'Super Admin', icon: ShieldCheck },
              { num: 3, title: 'Database & Launch', icon: Database },
            ] as const
          ).map((item) => {
            const Icon = item.icon
            const active = step === item.num
            const done = step > item.num
            return (
              <li
                key={item.num}
                className={`flex items-center gap-2.5 rounded-xl border p-3 text-sm transition-colors ${
                  active
                    ? 'border-primary bg-accent font-medium'
                    : 'bg-card text-muted-foreground'
                }`}
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    done
                      ? 'bg-emerald-500 text-white'
                      : active
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {done ? <Check className="size-3.5" /> : item.num}
                </span>
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.title}</span>
              </li>
            )
          })}
        </ol>

        <Card className="shadow-md">
          <form onSubmit={(e) => void handleFinishInstall(e)}>
            <CardHeader>
              <CardTitle>
                {step === 1
                  ? 'Step 1: Application Identity & Defaults'
                  : step === 2
                    ? 'Step 2: Super Admin Credentials'
                    : 'Step 3: Database Configuration & Install'}
              </CardTitle>
              <CardDescription>
                {step === 1
                  ? 'Set your platform name, optional custom logo, organization name, and default timezone.'
                  : step === 2
                    ? 'Provision the root Super Admin login for this workspace.'
                    : 'Choose PostgreSQL (default), MySQL, or SQLite, test the connection, and initialize tables.'}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {step === 1 && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="install-app-name">
                        Application Name *
                      </Label>
                      <Input
                        id="install-app-name"
                        required
                        minLength={2}
                        value={appName}
                        onChange={(e) => setAppName(e.target.value)}
                        placeholder="Acme Mail Studio"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="install-company">
                        Organization / Company
                      </Label>
                      <Input
                        id="install-company"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="Acme Corp."
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="install-logo-url">
                      Application Logo (URL or Upload)
                    </Label>
                    <div className="flex flex-wrap items-center gap-3">
                      <Avatar className="size-10 rounded-lg border">
                        {appLogo ? (
                          <AvatarImage src={appLogo} alt="App logo preview" />
                        ) : null}
                        <AvatarFallback className="rounded-lg text-xs">
                          <Command className="size-4" />
                        </AvatarFallback>
                      </Avatar>
                      <Input
                        id="install-logo-url"
                        type="text"
                        value={appLogo.startsWith('data:') ? '' : appLogo}
                        onChange={(e) => setAppLogo(e.target.value)}
                        placeholder="/inboxy-logo.png or https://example.com/logo.png"
                        className="min-w-48 flex-1"
                      />
                      <div>
                        <Label
                          htmlFor={logoFileId}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium hover:bg-muted"
                        >
                          <ImagePlus className="size-4" aria-hidden="true" />
                          <span>Upload</span>
                        </Label>
                        <input
                          id={logoFileId}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                          onChange={handleLogoUpload}
                          className="sr-only"
                        />
                      </div>
                      {appLogo && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setAppLogo('')}
                          aria-label="Clear app logo"
                        >
                          <X className="size-4" />
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="install-support-email">
                        Support / Sender Contact Email *
                      </Label>
                      <Input
                        id="install-support-email"
                        type="email"
                        required
                        value={supportEmail}
                        onChange={(e) => setSupportEmail(e.target.value)}
                        placeholder="admin@example.com"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={tzId}>Default Timezone</Label>
                      <Select
                        value={timezone}
                        onValueChange={(value) => {
                          if (value) setTimezone(value)
                        }}
                      >
                        <SelectTrigger id={tzId} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TIMEZONE_OPTIONS.map((tz) => (
                            <SelectItem key={tz} value={tz}>
                              {tz}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-3">
                    <div>
                      <p className="text-sm font-medium">
                        Enforce Workspace MFA Policy
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Mark multi-factor authentication policy enabled in
                        workspace settings.
                      </p>
                    </div>
                    <Switch
                      checked={requireMfa}
                      onCheckedChange={setRequireMfa}
                    />
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="install-admin-name">
                        Super Admin Name *
                      </Label>
                      <Input
                        id="install-admin-name"
                        required
                        minLength={2}
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
                        placeholder="Alex Rivera"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="install-admin-email">
                        Super Admin Email *
                      </Label>
                      <Input
                        id="install-admin-email"
                        type="email"
                        required
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="alex@example.com"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="install-admin-pass">
                        Password (min 8 characters) *
                      </Label>
                      <div className="relative">
                        <Input
                          id="install-admin-pass"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          placeholder="Create strong password"
                          className="pr-10"
                        />
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute top-1/2 right-1 -translate-y-1/2"
                          aria-label={
                            showPassword ? 'Hide password' : 'Show password'
                          }
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" />
                          ) : (
                            <Eye className="size-4" />
                          )}
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="install-admin-confirm">
                        Confirm Password *
                      </Label>
                      <Input
                        id="install-admin-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                      />
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  {envConfigured && (
                    <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">
                            Use Docker / Environment Database Automatically
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Detected{' '}
                            <span className="font-mono">DATABASE_URL</span> from
                            your environment / Compose stack.
                          </p>
                        </div>
                        <Switch
                          checked={Boolean(database.use_configured_env_db)}
                          onCheckedChange={(checked) => {
                            setDatabase((prev) => ({
                              ...prev,
                              use_configured_env_db: checked,
                            }))
                            setDbTestResult(null)
                          }}
                        />
                      </div>
                      {database.use_configured_env_db &&
                        installStatus.masked_database_url && (
                          <div className="rounded border bg-background px-2.5 py-1.5 font-mono text-xs text-muted-foreground">
                            {installStatus.masked_database_url}
                          </div>
                        )}
                    </div>
                  )}

                  {!database.use_configured_env_db && (
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={dbTypeId}>Database Engine</Label>
                      <Select
                        value={database.db_type}
                        onValueChange={(value) => {
                          if (
                            value === 'postgresql' ||
                            value === 'mysql' ||
                            value === 'sqlite' ||
                            value === 'custom'
                          ) {
                            setDatabase((prev) => ({
                              ...prev,
                              db_type: value as DatabaseEngineType,
                            }))
                            setDbTestResult(null)
                          }
                        }}
                      >
                        <SelectTrigger id={dbTypeId} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="postgresql">
                            PostgreSQL (Default)
                          </SelectItem>
                          <SelectItem value="mysql">
                            MySQL / MariaDB
                          </SelectItem>
                          <SelectItem value="sqlite">
                            SQLite (Single File / Embedded)
                          </SelectItem>
                          <SelectItem value="custom">
                            Custom SQLAlchemy URL
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {database.db_type === 'sqlite' && (
                      <div className="space-y-1.5">
                        <Label htmlFor="install-sqlite-path">
                          SQLite File Path
                        </Label>
                        <Input
                          id="install-sqlite-path"
                          value={database.sqlite_path}
                          onChange={(e) =>
                            setDatabase((prev) => ({
                              ...prev,
                              sqlite_path: e.target.value,
                            }))
                          }
                          placeholder="./inboxy_admin.db"
                        />
                      </div>
                    )}
                  </div>

                  {database.db_type === 'postgresql' && (
                    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label htmlFor="pg-host">Host</Label>
                          <Input
                            id="pg-host"
                            value={database.pg_host}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                pg_host: e.target.value,
                              }))
                            }
                            placeholder="localhost"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="pg-port">Port</Label>
                          <Input
                            id="pg-port"
                            type="number"
                            value={database.pg_port}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                pg_port: Number(e.target.value) || 5432,
                              }))
                            }
                          />
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="pg-db">Database Name</Label>
                          <Input
                            id="pg-db"
                            value={database.pg_database}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                pg_database: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={sslModeId}>SSL Mode</Label>
                          <Select
                            value={database.pg_sslmode}
                            onValueChange={(value) => {
                              if (value) {
                                setDatabase((prev) => ({
                                  ...prev,
                                  pg_sslmode: value,
                                }))
                              }
                            }}
                          >
                            <SelectTrigger id={sslModeId} className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="prefer">prefer</SelectItem>
                              <SelectItem value="require">require</SelectItem>
                              <SelectItem value="disable">disable</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="pg-user">Username</Label>
                          <Input
                            id="pg-user"
                            value={database.pg_username}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                pg_username: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="pg-pass">Password</Label>
                          <Input
                            id="pg-pass"
                            type="password"
                            value={database.pg_password}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                pg_password: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {database.db_type === 'mysql' && (
                    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label htmlFor="mysql-host">MySQL Host</Label>
                          <Input
                            id="mysql-host"
                            value={database.mysql_host ?? 'localhost'}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                mysql_host: e.target.value,
                              }))
                            }
                            placeholder="localhost"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="mysql-port">Port</Label>
                          <Input
                            id="mysql-port"
                            type="number"
                            value={database.mysql_port ?? 3306}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                mysql_port: Number(e.target.value) || 3306,
                              }))
                            }
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="mysql-db">Database Name</Label>
                        <Input
                          id="mysql-db"
                          value={database.mysql_database ?? 'inboxy'}
                          onChange={(e) =>
                            setDatabase((prev) => ({
                              ...prev,
                              mysql_database: e.target.value,
                            }))
                          }
                        />
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="mysql-user">Username</Label>
                          <Input
                            id="mysql-user"
                            value={database.mysql_username ?? 'root'}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                mysql_username: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="mysql-pass">Password</Label>
                          <Input
                            id="mysql-pass"
                            type="password"
                            value={database.mysql_password ?? ''}
                            onChange={(e) =>
                              setDatabase((prev) => ({
                                ...prev,
                                mysql_password: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {database.db_type === 'custom' && (
                    <div className="space-y-1.5">
                      <Label htmlFor="custom-db-url">
                        Custom SQLAlchemy Connection URL
                      </Label>
                      <Input
                        id="custom-db-url"
                        value={database.custom_url}
                        onChange={(e) =>
                          setDatabase((prev) => ({
                            ...prev,
                            custom_url: e.target.value,
                          }))
                        }
                        placeholder="postgresql+psycopg://user:pass@host:5432/inboxy"
                      />
                    </div>
                  )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={testingDb}
                      onClick={() => void handleTestConnection()}
                    >
                      <Database className="mr-1.5 size-4" />
                      {testingDb
                        ? 'Testing Connection...'
                        : 'Test Database Connection'}
                    </Button>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={seedDemoData}
                        onChange={(e) => setSeedDemoData(e.target.checked)}
                      />
                      Include sample starter brands, lists &amp; campaigns
                    </label>
                  </div>

                  {dbTestResult && (
                    <Alert
                      variant={dbTestResult.ok ? 'default' : 'destructive'}
                    >
                      {dbTestResult.ok ? (
                        <CheckCircle2 className="size-4 text-emerald-500" />
                      ) : (
                        <AlertCircle className="size-4" />
                      )}
                      <AlertTitle>
                        {dbTestResult.ok
                          ? 'Database Connection Verified'
                          : 'Connection Failed'}
                      </AlertTitle>
                      <AlertDescription className="text-xs">
                        <div>{dbTestResult.message}</div>
                        <div className="mt-1 font-mono opacity-80">
                          {dbTestResult.masked_url}
                        </div>
                      </AlertDescription>
                    </Alert>
                  )}

                  <Separator />

                  <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                    Installing <strong>{appName}</strong> as{' '}
                    <strong>{adminEmail || 'Super Admin'}</strong> using{' '}
                    <span className="font-mono uppercase">
                      {database.use_configured_env_db
                        ? `${defaultDialect || 'configured'} (Docker / Env)`
                        : database.db_type}
                    </span>
                    .
                  </div>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex justify-between gap-2 border-t pt-4">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setError(null)
                    setStep((prev) => (prev === 3 ? 2 : 1))
                  }}
                >
                  <ArrowLeft className="mr-1.5 size-4" />
                  Back
                </Button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <Button type="button" onClick={handleNext}>
                  Next
                  <ArrowRight className="ml-1.5 size-4" />
                </Button>
              ) : (
                <Button type="submit" disabled={submitting}>
                  <Rocket className="mr-1.5 size-4" />
                  {submitting ? 'Installing...' : 'Complete Installation'}
                </Button>
              )}
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  )
}
