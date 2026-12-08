import { SmtpServersSection } from '@/components/smtp-servers-section'

interface SmtpServersPageProps {
  onDataChanged: () => void
}

export function SmtpServersPage({ onDataChanged }: SmtpServersPageProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">SMTP Servers</h1>
        <p className="text-sm text-muted-foreground">
          Configure outbound SMTP relays including Amazon SES, SendGrid,
          Mailgun, Postmark, Brevo, Resend, Mailjet, or custom SMTP hosts.
        </p>
      </div>

      <SmtpServersSection onDataChanged={onDataChanged} />
    </div>
  )
}
