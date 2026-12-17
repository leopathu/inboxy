# Inboxy API Documentation

Base URL (local development): `http://127.0.0.1:8000`
Interactive OpenAPI / Swagger docs: `GET /docs`

## 1. Authentication

Admin and integration endpoints under `/api/v1` accept either:

1. **Session Bearer Token**
   Obtain a JWT-style signed token from `POST /api/v1/auth/login` (`email`, `password`) and pass:
   ```http
   Authorization: Bearer <access_token>
   ```
   (Global admins access all brands; Brand Admins are scoped exclusively to their `assigned_brand_id`.)
2. **System API Key**
   Configured under System Settings (`api_key`), passed via HTTP header for server-to-server integrations:
   ```http
   X-API-Key: <your_api_key>
   ```

---

## 2. Public Endpoints (Unauthenticated)

### Hosted Subscribe Page Metadata
```http
GET /api/v1/public/subscribe-form/{list_id}
```
Returns the brand name, logo URL, list title/description, opt-in mode (`single` or `double`), and custom field definitions needed to render `/subscribe/:brandSlug/:listId`.

### Public List Subscribe Submission
```http
POST /api/v1/brands/{brand_id}/lists/{list_id}/subscribe
Content-Type: application/json
```
Body:
```json
{
  "name": "Alex Rivera",
  "email": "alex@example.com",
  "mobile": "+1-555-0100",
  "custom_fields": {
    "company": "Acme"
  },
  "website_hp": "",
  "captcha_answer": "9",
  "captcha_expected": "9"
}
```
- **Honeypot protection:** Non-empty `website_hp` returns `400 Bad Request`.
- **CAPTCHA check:** If `captcha_expected` is sent, mismatched `captcha_answer` returns `422 Unprocessable Content`.
- **Single vs Double Opt-In:** Creates an `active` subscriber for `single` opt-in (queueing Thank You email if enabled), or an `unconfirmed` subscriber for `double` opt-in (queueing confirmation link email).

### Email Tracking, Confirmation, Webversion & Unsubscribe
- `GET /t/open/{send_id}.png` — Records open timestamp, updates campaign open metrics & engagement segments, returns a 1x1 transparent PNG.
- `GET /t/click/{link_id}` — Increments tracked link click count and redirects (`302`) to destination URL.
- `GET /confirm/{token}` — Confirms Double Opt-In subscription (`status=active`), enrolls subscriber in active `list_subscribe` automations, and renders/redirects.
- `GET /unsubscribe/{token}` & `POST /unsubscribe/{token}` — One-click RFC 8058 unsubscribe, queues goodbye email if enabled.
- `GET /webversion/{send_uuid}` — Renders the archived HTML newsletter in a browser.

---

## 3. Bounce & Complaint Webhooks (Unauthenticated Provider Ingestion)

- `POST /api/v1/webhooks/ses` — Processes Amazon SES / SNS `Bounce` and `Complaint` notifications (`SubscriptionConfirmation` supported).
- `POST /api/v1/webhooks/sendgrid` — Processes SendGrid Event Webhook arrays (`bounce`, `dropped`, `spamreport`, `unsubscribe`).
- `POST /api/v1/webhooks/mailgun` — Processes Mailgun event payloads (`failed`, `bounced`, `complained`, `unsubscribed`).

Matching recipients are marked `bounced` / `spam` / `unsubscribed`, and hard bounces or complaints are automatically added to the brand's suppression blocklist.

---

## 4. Authenticated Brand & System Endpoints (`/api/v1`)

### System & SMTP
- `GET /api/v1/system-settings` / `PATCH /api/v1/system-settings`
- `GET /api/v1/system-settings/smtp-servers`
- `POST /api/v1/system-settings/smtp-servers`
- `PATCH /api/v1/system-settings/smtp-servers/{server_id}`
- `POST /api/v1/system-settings/smtp-servers/{server_id}/test`
- `POST /api/v1/system-settings/worker/run-tick`

### Brands & Domain Deliverability
- `GET /api/v1/brands` / `POST /api/v1/brands` / `PATCH /api/v1/brands/{brand_id}` / `DELETE /api/v1/brands/{brand_id}` (`smtp_server_id` assigns brand-specific SMTP relay)
- `GET /api/v1/brands/{brand_id}/domain-dns-check?dkim_selector=inboxy` — Verifies SPF, DKIM, and DMARC TXT records with expected DNS values.

### Campaigns, Analytics, A/B Split Testing & Templates
- `POST /api/v1/brands/{brand_id}/campaigns` (supports `is_ab_test`, `ab_variant_b_subject`, `ab_variant_b_body_html`, `ab_sample_percent`, `ab_winner_metric`)
- `POST /api/v1/brands/{brand_id}/campaigns/{campaign_id}/dispatch`
- `GET /api/v1/brands/{brand_id}/campaigns/{campaign_id}/report` — Delivery rates, open/click stats, top clicked links, A/B variant comparison, and job logs
- `POST /api/v1/brands/{brand_id}/campaigns/{campaign_id}/resend-unopened` — Queues follow-up delivery to unopened `sent` recipients
- `POST /api/v1/brands/{brand_id}/campaigns/{campaign_id}/ab-winner` — Selects `"A"` or `"B"` winner and queues remaining subscribers
- `GET / POST /api/v1/brands/{brand_id}/templates`
- `PATCH / DELETE /api/v1/brands/{brand_id}/templates/{template_id}`
- `POST /api/v1/brands/{brand_id}/templates/{template_id}/duplicate`

### Lists, Blocklist, GDPR & Visual Automations
- `GET / POST / DELETE /api/v1/brands/{brand_id}/lists` & `POST /api/v1/brands/{brand_id}/lists/{list_id}/sync-segment`
- `GET /api/v1/brands/{brand_id}/lists/{list_id}/detail` & `/subscribers/*` (`bulk-import`, `bulk-delete`, `mass-unsubscribe`, `export`)
- `GET /api/v1/brands/{brand_id}/lists/{list_id}/subscribers/{subscriber_id}/gdpr-export` — Full subscriber & delivery telemetry JSON export
- `DELETE /api/v1/brands/{brand_id}/lists/{list_id}/subscribers/{subscriber_id}/gdpr-erase` — GDPR Right-to-Erasure PII anonymization
- `GET / POST /api/v1/brands/{brand_id}/blocklist` & `POST /bulk-import`
- `GET / POST / PATCH / DELETE /api/v1/brands/{brand_id}/automations` & `POST /{automation_id}/simulate`
- `POST /api/v1/brands/{brand_id}/events` — Ingest custom JSON `api_event` payloads to enroll subscribers into active workflows

### Transactional Email, DKIM & Outbound Webhooks (`v1.2.0`)
- `POST /api/v1/transactional/send` — High-priority transactional dispatch with saved `template_id`, `{{var}}` substitution, and `idempotency_key` deduplication
- `GET /api/v1/transactional/{brand_id}/logs` — Recent transactional jobs and tracking metrics
- `GET / POST /api/v1/brands/{brand_id}/domains`, `POST /{brand_id}/domains/{domain_id}/rotate-dkim`, `DELETE /{brand_id}/domains/{domain_id}` — 2048-bit RSA DKIM keys & custom tracking CNAMEs
- `GET / POST /api/v1/brands/{brand_id}/webhooks`, `PATCH / DELETE / POST .../test`, `GET /api/v1/brands/{brand_id}/webhooks/logs` — HMAC-SHA256 signed outbound webhooks

### AI Providers, AI Copilot & Auth Security (`v1.2.0`)
- `GET /presets`, `GET / POST / PATCH / DELETE /api/v1/system-settings/ai-providers`, `POST /{id}/set-default`, `POST /{id}/test`
- `GET /api/v1/ai/conversations`, `POST /api/v1/ai/chat`, `POST /api/v1/ai/conversations/{id}/messages/{msg_id}/confirm|cancel`, `POST /api/v1/ai/generate-email`
- `POST /api/v1/auth/login/mfa`, `POST /api/v1/auth/mfa/setup`, `POST /api/v1/auth/mfa/verify`, `POST /api/v1/auth/mfa/disable`
- `GET /api/v1/health/ready` & `GET /metrics` (Prometheus text exposition)
