import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  MailCheck,
  MailMinus,
  ShieldCheck,
} from 'lucide-react'

import {
  RichTokenEditor,
  type EditorToken,
} from '@/components/rich-token-editor'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
  adminApi,
  type BrandListUpdatePayload,
  type ListDetailResponse,
  type OptInType,
} from '@/lib/api'

interface ListSettingsPageProps {
  brandId: number
  listId: number
  onBackToList: () => void
  onDataChanged: () => void
}

const SAMPLE_THANK_YOU_MESSAGE = `<p>Hi [Name],</p><p>Thank you for subscribing to <strong>[ListName]</strong> from <strong>[BrandName]</strong>. We have registered your email address ([Email]) and will keep you updated with our latest news.</p><p>If you ever change your mind, you can <a href="[UnsubscribeLink]">unsubscribe here</a> at any time.</p><p>Best regards,<br/>The [BrandName] Team</p>`

const SAMPLE_DOUBLE_OPT_IN_MESSAGE = `<p>Hi [Name],</p><p>Thanks for signing up for <strong>[ListName]</strong> on <strong>[BrandName]</strong>. Please confirm your email address ([Email]) by clicking the link below:</p><p><a href="[ConfirmationLink]">Confirm my subscription</a></p><p>If you did not request this subscription, you can safely ignore this email.</p><p>Best regards,<br/>The [BrandName] Team</p>`

const SAMPLE_GOODBYE_MESSAGE = `<p>Hi [Name],</p><p>This is a confirmation that <strong>[Email]</strong> has been unsubscribed from <strong>[ListName]</strong> on <strong>[BrandName]</strong>.</p><p>We are sorry to see you go. If this was a mistake, you can re-subscribe at any time via our signup form.</p><p>Best regards,<br/>The [BrandName] Team</p>`

export function ListSettingsPage({
  brandId,
  listId,
  onBackToList,
  onDataChanged,
}: ListSettingsPageProps) {
  const [detail, setDetail] = useState<ListDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const [formState, setFormState] = useState<BrandListUpdatePayload>({
    list_name: '',
    opt_in_type: 'single',
    subscribe_form_title: '',
    subscribe_form_description: '',
    confirmation_redirect_url: '',
    unsubscribe_redirect_url: '',
    send_thank_you_email: true,
    thank_you_subject: '',
    thank_you_message: SAMPLE_THANK_YOU_MESSAGE,
    double_opt_in_subject: '',
    double_opt_in_message: SAMPLE_DOUBLE_OPT_IN_MESSAGE,
    send_unsubscribe_email: true,
    goodbye_subject: '',
    goodbye_message: SAMPLE_GOODBYE_MESSAGE,
  })

  const listNameId = useId()
  const formTitleId = useId()
  const formDescId = useId()
  const confirmUrlId = useId()
  const unsubUrlId = useId()
  const sendThankYouId = useId()
  const thankYouSubjectId = useId()
  const thankYouMessageId = useId()
  const doubleOptInSubjectId = useId()
  const doubleOptInMessageId = useId()
  const sendUnsubId = useId()
  const goodbyeSubjectId = useId()
  const goodbyeMessageId = useId()

  const loadSettings = useCallback(async () => {
    try {
      const res = await adminApi.getListDetail(brandId, listId)
      setDetail(res)
      setFormState({
        list_name: res.list.list_name,
        opt_in_type: res.list.opt_in_type,
        subscribe_form_title: res.list.subscribe_form_title,
        subscribe_form_description: res.list.subscribe_form_description,
        confirmation_redirect_url: res.list.confirmation_redirect_url,
        unsubscribe_redirect_url: res.list.unsubscribe_redirect_url,
        send_thank_you_email: res.list.send_thank_you_email,
        thank_you_subject: res.list.thank_you_subject,
        thank_you_message:
          res.list.thank_you_message || SAMPLE_THANK_YOU_MESSAGE,
        double_opt_in_subject: res.list.double_opt_in_subject,
        double_opt_in_message:
          res.list.double_opt_in_message || SAMPLE_DOUBLE_OPT_IN_MESSAGE,
        send_unsubscribe_email: res.list.send_unsubscribe_email,
        goodbye_subject: res.list.goodbye_subject,
        goodbye_message: res.list.goodbye_message || SAMPLE_GOODBYE_MESSAGE,
      })
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load list settings'
      )
    } finally {
      setLoading(false)
    }
  }, [brandId, listId])

  useEffect(() => {
    void loadSettings()
  }, [loadSettings])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSavedMessage(null)
    setSaving(true)
    try {
      await adminApi.updateListSettings(brandId, listId, formState)
      setSavedMessage('List settings and email templates saved.')
      await loadSettings()
      onDataChanged()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save list settings'
      )
    } finally {
      setSaving(false)
    }
  }

  const customFieldTokens: EditorToken[] = (detail?.custom_fields ?? []).map(
    (field) => ({
      token: `[${field.field_key}]`,
      label: field.field_name,
    })
  )

  const thankYouTokens: EditorToken[] = [
    { token: '[Name]', label: 'Subscriber Name' },
    { token: '[Email]', label: 'Subscriber Email' },
    { token: '[Mobile]', label: 'Mobile' },
    { token: '[ListName]', label: 'List Name' },
    { token: '[BrandName]', label: 'Brand Name' },
    { token: '[UnsubscribeLink]', label: 'Unsubscribe Link' },
    ...customFieldTokens,
  ]

  const doubleOptInTokens: EditorToken[] = [
    { token: '[Name]', label: 'Subscriber Name' },
    { token: '[Email]', label: 'Subscriber Email' },
    { token: '[ListName]', label: 'List Name' },
    { token: '[BrandName]', label: 'Brand Name' },
    { token: '[ConfirmationLink]', label: 'Confirmation Link' },
    ...customFieldTokens,
  ]

  const goodbyeTokens: EditorToken[] = [
    { token: '[Name]', label: 'Subscriber Name' },
    { token: '[Email]', label: 'Subscriber Email' },
    { token: '[ListName]', label: 'List Name' },
    { token: '[BrandName]', label: 'Brand Name' },
  ]

  if (error && !detail) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="size-4" aria-hidden="true" />
        <AlertTitle>Unable to load list settings</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <Button type="button" size="sm" variant="outline" onClick={onBackToList}>
            Back to List
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBackToList}
              className="-ml-2"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>{detail?.list.list_name ?? 'Back to List'}</span>
            </Button>
            <span className="text-muted-foreground">/</span>
            <h1 className="text-2xl font-semibold tracking-tight">
              List Settings
            </h1>
            {detail && (
              <Badge
                variant={
                  formState.opt_in_type === 'double' ? 'secondary' : 'outline'
                }
              >
                {formState.opt_in_type === 'double'
                  ? 'Double Opt-In'
                  : 'Single Opt-In'}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Configure general options, subscription confirmation, double opt-in, and unsubscribe emails.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={onBackToList}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading || saving}>
            {saving ? 'Saving...' : 'Save List Settings'}
          </Button>
        </div>
      </div>

      {savedMessage && (
        <Alert role="status">
          <CheckCircle2
            className="size-4 text-emerald-500"
            aria-hidden="true"
          />
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{savedMessage}</AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <>
          {/* General & Redirects */}
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold">General & Form Settings</h2>
              <CardDescription>
                Basic list metadata, opt-in behavior, and redirect URLs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={listNameId}>List name</Label>
                  <Input
                    id={listNameId}
                    required
                    minLength={2}
                    value={formState.list_name}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        list_name: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <p className="text-sm font-medium">Opt In</p>
                  <Select
                    value={formState.opt_in_type}
                    onValueChange={(value) => {
                      if (value) {
                        setFormState((prev) => ({
                          ...prev,
                          opt_in_type: value as OptInType,
                        }))
                      }
                    }}
                  >
                    <SelectTrigger aria-label="Opt In Type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="single">Single Opt-In</SelectItem>
                      <SelectItem value="double">Double Opt-In</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={formTitleId}>Subscribe Form Title</Label>
                  <Input
                    id={formTitleId}
                    required
                    value={formState.subscribe_form_title}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        subscribe_form_title: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={formDescId}>Subscribe Form Description</Label>
                  <Input
                    id={formDescId}
                    value={formState.subscribe_form_description}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        subscribe_form_description: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={confirmUrlId}>Confirmation Redirect URL</Label>
                  <Input
                    id={confirmUrlId}
                    type="url"
                    value={formState.confirmation_redirect_url}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        confirmation_redirect_url: e.target.value,
                      }))
                    }
                    placeholder="https://example.com/welcome"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={unsubUrlId}>Unsubscribe Redirect URL</Label>
                  <Input
                    id={unsubUrlId}
                    type="url"
                    value={formState.unsubscribe_redirect_url}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        unsubscribe_redirect_url: e.target.value,
                      }))
                    }
                    placeholder="https://example.com/goodbye"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Subscription Confirm */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <MailCheck className="size-4 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold">Subscription confirm</h2>
              </div>
              <CardDescription>
                Configure the thank-you email sent after a subscriber joins.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3.5">
                <input
                  id={sendThankYouId}
                  type="checkbox"
                  checked={formState.send_thank_you_email}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      send_thank_you_email: e.target.checked,
                    }))
                  }
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <Label
                  htmlFor={sendThankYouId}
                  className="cursor-pointer leading-snug"
                >
                  Send user a thank you email after they subscribe through the
                  subscribe form or API?
                </Label>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={thankYouSubjectId}>
                  Thank you email subject
                </Label>
                <Input
                  id={thankYouSubjectId}
                  value={formState.thank_you_subject}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      thank_you_subject: e.target.value,
                    }))
                  }
                  placeholder="Thank you for subscribing to [ListName]!"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={thankYouMessageId}>
                  Thank you email message
                </Label>
                <RichTokenEditor
                  id={thankYouMessageId}
                  value={formState.thank_you_message}
                  onChange={(html) =>
                    setFormState((prev) => ({
                      ...prev,
                      thank_you_message: html,
                    }))
                  }
                  tokens={thankYouTokens}
                  sampleTemplate={SAMPLE_THANK_YOU_MESSAGE}
                  placeholder="Write your thank you email..."
                />
              </div>
            </CardContent>
          </Card>

          {/* Double Opt-In */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold">Double Opt-In</h2>
              </div>
              <CardDescription>
                Configure the verification email sent when Double Opt-In is enabled.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor={doubleOptInSubjectId}>
                  Confirmation email subject
                </Label>
                <Input
                  id={doubleOptInSubjectId}
                  value={formState.double_opt_in_subject}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      double_opt_in_subject: e.target.value,
                    }))
                  }
                  placeholder="Confirm your subscription to [ListName]"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={doubleOptInMessageId}>
                  Double Opt-In confirmation message
                </Label>
                <RichTokenEditor
                  id={doubleOptInMessageId}
                  value={formState.double_opt_in_message}
                  onChange={(html) =>
                    setFormState((prev) => ({
                      ...prev,
                      double_opt_in_message: html,
                    }))
                  }
                  tokens={doubleOptInTokens}
                  sampleTemplate={SAMPLE_DOUBLE_OPT_IN_MESSAGE}
                  placeholder="Write your double opt-in confirmation email..."
                />
              </div>
            </CardContent>
          </Card>

          {/* Unsubscribe */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <MailMinus className="size-4 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold">Unsubscribe</h2>
              </div>
              <CardDescription>
                Configure the goodbye email sent after a subscriber opts out.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3.5">
                <input
                  id={sendUnsubId}
                  type="checkbox"
                  checked={formState.send_unsubscribe_email}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      send_unsubscribe_email: e.target.checked,
                    }))
                  }
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <Label
                  htmlFor={sendUnsubId}
                  className="cursor-pointer leading-snug"
                >
                  Send user a confirmation email after they unsubscribe from a
                  newsletter or through the API?
                </Label>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={goodbyeSubjectId}>Goodbye email subject</Label>
                <Input
                  id={goodbyeSubjectId}
                  value={formState.goodbye_subject}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      goodbye_subject: e.target.value,
                    }))
                  }
                  placeholder="You have been unsubscribed from [ListName]"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={goodbyeMessageId}>Goodbye email message</Label>
                <RichTokenEditor
                  id={goodbyeMessageId}
                  value={formState.goodbye_message}
                  onChange={(html) =>
                    setFormState((prev) => ({
                      ...prev,
                      goodbye_message: html,
                    }))
                  }
                  tokens={goodbyeTokens}
                  sampleTemplate={SAMPLE_GOODBYE_MESSAGE}
                  placeholder="Write your goodbye email..."
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onBackToList}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save List Settings'}
            </Button>
          </div>
        </>
      )}
    </form>
  )
}
