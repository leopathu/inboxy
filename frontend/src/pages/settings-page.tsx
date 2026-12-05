import { useEffect, useId, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Monitor, Moon, Sun } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import {
  adminApi,
  type WorkspaceSettings,
  type WorkspaceSettingsUpdate,
} from '@/lib/api'
import {
  getSystemTheme,
  setThemePreference,
  type ThemePreference,
} from '@/lib/theme'

interface SettingsPageProps {
  settings: WorkspaceSettings | null
  loading: boolean
  themePreference: ThemePreference
  onThemeChange: (next: ThemePreference) => void
  onSettingsSaved: (updated: WorkspaceSettings) => void
}

export function SettingsPage({
  settings,
  loading,
  themePreference,
  onThemeChange,
  onSettingsSaved,
}: SettingsPageProps) {
  const [formState, setFormState] = useState<WorkspaceSettingsUpdate>({
    workspace_name: 'Inboxy Cloud',
    support_email: 'ops@inboxy.dev',
    maintenance_mode: false,
    require_mfa: true,
    audit_retention_days: 90,
  })
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const workspaceNameId = useId()
  const supportEmailId = useId()
  const retentionId = useId()
  const retentionHintId = useId()
  const mfaSwitchId = useId()
  const maintenanceSwitchId = useId()

  useEffect(() => {
    if (settings) {
      setFormState({
        workspace_name: settings.workspace_name,
        support_email: settings.support_email,
        maintenance_mode: settings.maintenance_mode,
        require_mfa: settings.require_mfa,
        audit_retention_days: settings.audit_retention_days,
      })
    }
  }, [settings])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setSaveError(null)
    setSaveMessage(null)
    try {
      const updated = await adminApi.updateSettings(formState)
      onSettingsSaved(updated)
      setSaveMessage('Workspace settings saved to FastAPI.')
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Failed to update settings'
      )
    } finally {
      setSaving(false)
    }
  }

  const systemTheme = getSystemTheme()

  function handleSelectTheme(choice: ThemePreference) {
    setThemePreference(choice)
    onThemeChange(choice)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure workspace metadata, security enforcement, and portal appearance.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Workspace & Security Form */}
        <Card className="lg:col-span-2">
          <form onSubmit={(e) => void handleSubmit(e)}>
            <CardHeader>
              <h2 className="text-base font-semibold">Workspace & Security</h2>
              <CardDescription>
                Changes persist directly to the FastAPI backend database.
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
                <Alert>
                  <CheckCircle2 className="size-4 text-emerald-500" aria-hidden="true" />
                  <AlertTitle>Saved</AlertTitle>
                  <AlertDescription>{saveMessage}</AlertDescription>
                </Alert>
              )}

              {loading ? (
                <div className="space-y-4">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={workspaceNameId}>Workspace Name</Label>
                      <Input
                        id={workspaceNameId}
                        required
                        minLength={2}
                        value={formState.workspace_name}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            workspace_name: e.target.value,
                          }))
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={supportEmailId}>Support Email</Label>
                      <Input
                        id={supportEmailId}
                        type="email"
                        required
                        autoComplete="email"
                        value={formState.support_email}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            support_email: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={retentionId}>Audit Retention (Days)</Label>
                    <p
                      id={retentionHintId}
                      className="text-xs text-muted-foreground"
                    >
                      Number of days (7–3650) to retain administrative audit events.
                    </p>
                    <Input
                      id={retentionId}
                      type="number"
                      min={7}
                      max={3650}
                      required
                      aria-describedby={retentionHintId}
                      value={formState.audit_retention_days}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          audit_retention_days: Number(e.target.value) || 90,
                        }))
                      }
                      className="max-w-48"
                    />
                  </div>

                  <Separator />

                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <Label htmlFor={mfaSwitchId}>
                        Require Multi-Factor Authentication
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Enforce hardware key or TOTP verification for all admin accounts.
                      </p>
                    </div>
                    <Switch
                      id={mfaSwitchId}
                      checked={formState.require_mfa}
                      onCheckedChange={(checked) =>
                        setFormState((prev) => ({
                          ...prev,
                          require_mfa: checked,
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <Label htmlFor={maintenanceSwitchId}>Maintenance Mode</Label>
                      <p className="text-xs text-muted-foreground">
                        Display a maintenance banner across the admin header and log alerts.
                      </p>
                    </div>
                    <Switch
                      id={maintenanceSwitchId}
                      checked={formState.maintenance_mode}
                      onCheckedChange={(checked) =>
                        setFormState((prev) => ({
                          ...prev,
                          maintenance_mode: checked,
                        }))
                      }
                    />
                  </div>
                </>
              )}
            </CardContent>

            <CardFooter className="mt-4 justify-end border-t pt-4">
              <Button type="submit" disabled={loading || saving}>
                {saving ? 'Saving...' : 'Save Settings'}
              </Button>
            </CardFooter>
          </form>
        </Card>

        {/* Three-state Appearance Card */}
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">Appearance</h2>
            <CardDescription>
              Follow your OS preference or pin an explicit color scheme.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {(
              [
                {
                  id: 'system',
                  label: `System (Currently ${systemTheme})`,
                  description: 'Automatically matches your OS theme.',
                  icon: Monitor,
                },
                {
                  id: 'light',
                  label: 'Light',
                  description: 'Always render light surfaces.',
                  icon: Sun,
                },
                {
                  id: 'dark',
                  label: 'Dark',
                  description: 'Always render dark surfaces.',
                  icon: Moon,
                },
              ] as const
            ).map((option) => {
              const Icon = option.icon
              const selected = themePreference === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectTheme(option.id)}
                  className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                    selected
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'hover:bg-muted/60'
                  }`}
                >
                  <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{option.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {option.description}
                    </p>
                  </div>
                </button>
              )
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
