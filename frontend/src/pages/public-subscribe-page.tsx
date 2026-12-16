import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CheckCircle2, Mail, ShieldCheck } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { adminApi, type PublicSubscribeForm } from '@/lib/api'

interface PublicSubscribePageProps {
  listId: number
}

export function PublicSubscribePage({ listId }: PublicSubscribePageProps) {
  const [meta, setMeta] = useState<PublicSubscribeForm | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [customValues, setCustomValues] = useState<Record<string, string>>({})
  const [websiteHp, setWebsiteHp] = useState('')
  const [captchaAnswer, setCaptchaAnswer] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null)

  const challenge = useMemo(() => {
    const a = 3 + (listId % 6)
    const b = 2 + ((listId * 3) % 5)
    return { a, b, expected: String(a + b) }
  }, [listId])

  useEffect(() => {
    let ignore = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const data = await adminApi.getPublicSubscribeForm(listId)
        if (!ignore) {
          setMeta(data)
          document.title = `${data.subscribe_form_title} | ${data.brand_name}`
        }
      } catch (err) {
        if (!ignore) {
          setError(
            err instanceof Error
              ? err.message
              : 'This subscribe form is unavailable.'
          )
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }
    void load()
    return () => {
      ignore = true
    }
  }, [listId])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!meta) return
    setSubmitting(true)
    setError(null)
    setSubmittedMessage(null)
    try {
      const sub = await adminApi.submitListSubscribeForm(
        meta.brand_id,
        meta.list_id,
        {
          name: name.trim(),
          email: email.trim(),
          mobile: mobile.trim(),
          custom_fields: customValues,
          website_hp: websiteHp,
          captcha_answer: captchaAnswer.trim(),
          captcha_expected: challenge.expected,
        }
      )
      setSubmittedMessage(
        meta.opt_in_type === 'double'
          ? `Thanks, ${sub.name}! Check ${sub.email} for your confirmation link.`
          : `You're subscribed, ${sub.name}! ${sub.email} has been added to ${meta.list_name}.`
      )
      setName('')
      setEmail('')
      setMobile('')
      setCustomValues({})
      setCaptchaAnswer('')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete subscription.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4 md:p-8">
      <div className="w-full max-w-md space-y-4">
        {loading ? (
          <Skeleton className="h-96 w-full rounded-xl" />
        ) : !meta ? (
          <Alert variant="destructive">
            <AlertTitle>Form Not Found</AlertTitle>
            <AlertDescription>
              {error || 'The requested subscription page does not exist.'}
            </AlertDescription>
          </Alert>
        ) : (
          <Card className="shadow-md">
            <CardHeader className="space-y-3 text-center">
              <div className="flex items-center justify-center gap-2">
                <Avatar className="size-9 border">
                  {meta.brand_logo ? (
                    <AvatarImage src={meta.brand_logo} alt={meta.brand_name} />
                  ) : null}
                  <AvatarFallback>
                    <Mail className="size-4" />
                  </AvatarFallback>
                </Avatar>
                <span className="text-sm font-medium text-muted-foreground">
                  {meta.brand_name}
                </span>
                <Badge variant="outline" className="text-[11px]">
                  {meta.opt_in_type === 'double'
                    ? 'Double Opt-In'
                    : 'Instant Subscribe'}
                </Badge>
              </div>
              <CardTitle className="text-xl">
                {meta.subscribe_form_title}
              </CardTitle>
              {meta.subscribe_form_description && (
                <CardDescription>
                  {meta.subscribe_form_description}
                </CardDescription>
              )}
            </CardHeader>

            <CardContent className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {submittedMessage ? (
                <Alert>
                  <CheckCircle2 className="size-4" />
                  <AlertTitle>Subscription Recorded</AlertTitle>
                  <AlertDescription>{submittedMessage}</AlertDescription>
                </Alert>
              ) : (
                <form
                  onSubmit={(e) => void handleSubmit(e)}
                  className="space-y-4"
                >
                  {/* Hidden honeypot input for anti-spam */}
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="hp-website">Website</label>
                    <input
                      id="hp-website"
                      name="website_hp"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={websiteHp}
                      onChange={(e) => setWebsiteHp(e.target.value)}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="pub-sub-name">Full Name</Label>
                    <Input
                      id="pub-sub-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="pub-sub-email">Email Address</Label>
                    <Input
                      id="pub-sub-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="pub-sub-mobile">Mobile (optional)</Label>
                    <Input
                      id="pub-sub-mobile"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="+1 555 0100"
                    />
                  </div>

                  {meta.custom_fields.map((field) => (
                    <div key={field.id} className="space-y-2">
                      <Label htmlFor={`pub-cf-${field.field_key}`}>
                        {field.field_name}
                        {field.required ? ' *' : ''}
                      </Label>
                      <Input
                        id={`pub-cf-${field.field_key}`}
                        required={field.required}
                        type={field.field_type === 'number' ? 'number' : 'text'}
                        value={customValues[field.field_key] ?? ''}
                        onChange={(e) =>
                          setCustomValues((prev) => ({
                            ...prev,
                            [field.field_key]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}

                  <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                    <Label
                      htmlFor="pub-captcha"
                      className="flex items-center gap-1.5 text-xs font-medium"
                    >
                      <ShieldCheck className="size-3.5 text-muted-foreground" />
                      Human check: what is {challenge.a} + {challenge.b}?
                    </Label>
                    <Input
                      id="pub-captcha"
                      value={captchaAnswer}
                      onChange={(e) => setCaptchaAnswer(e.target.value)}
                      placeholder="Enter sum"
                      required
                    />
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={submitting}
                  >
                    {submitting ? 'Submitting...' : 'Subscribe Now'}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
