import { useId, useState, type FormEvent } from 'react'
import { AlertCircle, Command, Eye, EyeOff, Lock, LogIn } from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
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
import { adminApi, type AuthUser } from '@/lib/api'

interface LoginPageProps {
  appName?: string
  appLogo?: string
  onLoginSuccess: (user: AuthUser) => void
}

export function LoginPage({
  appName = 'Inboxy',
  appLogo = '',
  onLoginSuccess,
}: LoginPageProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const emailId = useId()
  const passwordId = useId()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await adminApi.login(email.trim(), password)
      onLoginSuccess(res.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          {!appLogo || appLogo === '/inboxy-logo.png' ? (
            <div className="rounded-2xl border bg-white px-4 py-2.5 shadow-sm">
              <img
                src="/inboxy-logo.png"
                alt={appName}
                className="h-11 w-auto object-contain"
              />
            </div>
          ) : (
            <Avatar className="size-12 rounded-xl border bg-white shadow-sm">
              <AvatarImage src={appLogo} alt={appName} />
              <AvatarFallback className="rounded-xl bg-primary text-primary-foreground">
                <Command className="size-5" aria-hidden="true" />
              </AvatarFallback>
            </Avatar>
          )}
          <h1 className="text-2xl font-semibold tracking-tight">
            Sign in to {appName}
          </h1>
          <p className="text-sm text-muted-foreground">
            Open-source Email Automation &amp; Marketing Console
          </p>
        </div>

        <Card>
          <form onSubmit={(e) => void handleSubmit(e)}>
            <CardHeader>
              <h2 className="text-base font-semibold">Workspace Login</h2>
              <CardDescription>
                Enter your administrator, editor, viewer, or brand admin
                credentials.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-1.5">
                <Label htmlFor={emailId}>Email</Label>
                <Input
                  id={emailId}
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="maya.lin@inboxy.dev"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={passwordId}>Password</Label>
                <div className="relative">
                  <Input
                    id={passwordId}
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="pr-10"
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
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

              <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">
                      Demo Seed Admin
                    </p>
                    <p className="font-mono">
                      maya.lin@inboxy.dev / AdminPortal#2026
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setEmail('maya.lin@inboxy.dev')
                      setPassword('AdminPortal#2026')
                    }}
                  >
                    <Lock className="size-3" aria-hidden="true" />
                    <span>Fill</span>
                  </Button>
                </div>
              </div>
            </CardContent>

            <CardFooter className="border-t pt-4">
              <Button type="submit" className="w-full" disabled={submitting}>
                <LogIn className="size-4" aria-hidden="true" />
                <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  )
}
