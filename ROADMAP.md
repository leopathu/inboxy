# Inboxy Open-Source Platform Roadmap

This document tracks what is currently implemented in **Inboxy** and the remaining backend, security, deliverability, and product features needed for a production-ready open-source Email Automation & Marketing platform.

---

## 1. Currently Implemented

- **System & Infrastructure**
  - Organization System Settings (`Company`, `Name`, `Email`, `Password`, `Timezone`, `API Key` + rotation): `backend/app/api/v1/endpoints/system_settings.py`, `frontend/src/pages/system-settings-page.tsx`
  - Dedicated **SMTP Server Management** (`Amazon SES` regions, `SendGrid`, `Mailgun`, `Postmark`, `Brevo`, `Resend`, `Mailjet`, `Custom SMTP`, default relay, config verification): `frontend/src/pages/smtp-servers-page.tsx`, `frontend/src/components/smtp-servers-section.tsx`
  - Workspace Settings, Users Directory, and Audit Activity Logs: `backend/app/api/v1/endpoints/{users,activity,settings}.py`

- **Multi-Brand Tenant Workspaces**
  - Brand CRUD with sender identity, logo upload, sending limits (`No Limit`, `Daily`, `Monthly` with reset day), and automatic brand admin account provisioning: `backend/app/api/v1/endpoints/brands.py`, `frontend/src/pages/brands-page.tsx`
  - Brand-scoped URL routing and sidebar workspace: `frontend/src/lib/router.ts`, `frontend/src/pages/brand-dashboard-page.tsx`

- **Campaigns**
  - Two-step **Create Campaign** flow (`/brands/:brandId/campaigns/new`) with draft `Save` and `Save & Next`: `frontend/src/pages/create-campaign-page.tsx`
  - Step 1: Subject, brand-defaulted sender fields, Query String, Attachments, switches (`Track opens`, `Track clicks`, `Save this email as a template`, `Check for broken links`), CKEditor 5 body with personalization tags (`[webversion]`, `[unsubscribe]`, `[Name,fallback=]`, `[Email]`, date tokens, and brand custom fields) + Plain text version.
  - Step 2: Test emails (`Test send Newsletter`), Define recipients (multi-list selector), broken-link check, `Send Now` / `Schedule this campaign`, and Desktop/Mobile HTML & Plain Text **Newsletter Preview**.

- **Lists, Subscribers & Event Segments**
  - Mailing lists with `Single Opt-In` / `Double Opt-In` OR **Segment** mode (multi-list + event selection such as `Opened`, `Clicked`, `Subscribed`, `Unsubscribed`, `Bounced`, `Spam` with automatic opt-in sync): `frontend/src/components/brand-lists-section.tsx`
  - List Detail view with status breakdown counts, pie & daily signup charts, custom fields, single & CSV bulk subscriber import, bulk delete, mass unsubscribe, and status-filtered CSV export: `frontend/src/pages/list-detail-page.tsx`, `backend/app/api/v1/endpoints/list_details.py`
  - Dedicated **List Settings** page with CKEditor 5 + token support for Thank You, Double Opt-In Confirmation, and Unsubscribe Goodbye messages: `frontend/src/pages/list-settings-page.tsx`

- **Visual Email Automation & Suppression**
  - Visual flow builder (`/brands/:brandId/automations/:automationId`) supporting Triggers, CKEditor Send Email steps, Delays, `Yes`/`No` Condition splits, Subscriber Actions, Exit nodes, starter templates, and Path Simulator: `backend/app/api/v1/endpoints/automations.py`, `frontend/src/pages/automation-builder-page.tsx`
  - Brand **Blocklist** with Email Blocks, Domain Blocks, CSV/line bulk imports, export, and automatic enforcement on subscriber signup/import: `backend/app/api/v1/endpoints/blocklist.py`, `frontend/src/components/brand-blocklist-section.tsx`

---

## 2. Critical Gaps Before Production / Open-Source Release

### 2.1 Authentication, Session Management & RBAC
- [x] Add `/login` and `/logout` pages and JWT/cookie session authentication in FastAPI (enforced across admin routes via `backend/app/core/auth.py` and `backend/app/api/v1/endpoints/auth.py`).
- [x] Enforce role permissions (`admin`, `editor`, `viewer`) and tenant isolation so Brand Admin accounts (`assigned_brand_id`) can only access their assigned brand(s).
- [x] Add `X-API-Key` / Bearer token middleware for external API calls validated against `SystemSetting.api_key`.

### 2.2 Real Email Delivery Worker, Queue & Scheduler
- [x] Implement an async background SMTP dispatch worker (`backend/app/services/delivery.py` + FastAPI lifespan loop + `/system-settings/worker/run-tick` & `/campaigns/{id}/dispatch`) that sends queued campaigns and automation emails through the configured `SmtpServer`.
- [x] Encrypt `SmtpServer.password_secret` at rest using authenticated symmetric encryption (`encrypt_secret` / `decrypt_secret` in `backend/app/core/security.py`).
- [x] Execute scheduled campaigns when `scheduled_at` is reached and advance contacts through `BrandAutomation` `Delay` and `Condition` nodes on schedule.
- [x] Enforce Brand daily/monthly sending quotas and SMTP hourly rate limits (`rate_limit_per_hour`) during actual dispatch with retry + exponential backoff.

### 2.3 Public Tracking, Unsubscribe & Opt-In Endpoints
- [x] `GET /t/open/{send_id}.png` — Record open events (respecting `track_opens`) and feed engagement metadata into Automations and Segment lists.
- [x] `GET /t/click/{link_id}` — Rewrite links when `track_clicks` is enabled, append `query_string`, log click events, and 302 redirect.
- [x] `GET /confirm/{token}` — Complete Double Opt-In confirmation, transition `unconfirmed` -> `active`, redirect to `confirmation_redirect_url`, and trigger Thank You email if enabled.
- [x] `GET /unsubscribe/{token}` & `POST /unsubscribe/{token}` (RFC 8058 one-click `List-Unsubscribe`) — Transition subscriber -> `unsubscribed`, redirect to `unsubscribe_redirect_url`, and send Goodbye email if enabled.
- [x] `GET /webversion/{send_uuid}` — Render personalized campaign HTML for `[webversion]` links.

### 2.4 Bounce & Complaint Webhooks
- [x] Add webhook endpoints (`backend/app/api/v1/endpoints/webhooks.py`) for **Amazon SES (SNS notifications)**, **SendGrid**, **Mailgun**, and **Postmark** to ingest hard bounces and spam complaints automatically, mark contacts `bounced`/`spam`, auto-add to Brand Blocklist, and update campaign metrics.

---

## 3. High-Value Product & Open-Source Enhancements

### 3.1 Email & Campaign Features
- [x] **Saved Templates Library** (under Brand): `BrandTemplate` records are already persisted when *"Save this email as a template"* is enabled; add a UI page to browse, edit, duplicate, delete, and load saved templates directly in Step 1 of Create Campaign.
- [x] **Campaign Reports & Analytics Page**: Detailed view per sent campaign showing delivery rate, unique opens vs total opens, top clicked links, bounce/unsubscribe reasons, and **"Resend to Unopened"**.
- [x] **A/B Split Testing**: Test subject lines or email content on a configurable subset before sending the winning variant to the remaining subscribers.
- [x] **Brand-to-SMTP Mapping & Domain Verification (SPF/DKIM/DMARC)**: Allow assigning a specific `SmtpServer` per brand and checking DNS records before sending.

### 3.2 Growth, API & Open-Source Packaging
- [x] **Public Hosted Subscribe Forms & Embed Snippets**: Hosted `/subscribe/:brandSlug/:listId` endpoint and copyable HTML/JS embed snippet per list with honeypot / CAPTCHA spam protection.
- [x] **Database Migrations & Production Compose**: Replace startup SQLite `ALTER TABLE` helpers in `backend/app/main.py` with **Alembic** migrations and test PostgreSQL service profiles in `compose.yaml`.
- [x] **Open-Source Community Files**: Add `LICENSE` (e.g., MIT / Apache-2.0 / AGPL-3.0), `CONTRIBUTING.md`, `.github/workflows` CI (pytest + `tsc -b` + `oxlint` + Docker build), and public API documentation for `/subscribe` and transactional send endpoints.

---

## 4. Delivered in `v1.2.0`

- [x] **AI Providers Hub (`System → AI Providers`)**: Encrypted connections for OpenAI, Anthropic Claude, AWS Bedrock (SigV4), Azure AI Foundry, Google Gemini, and Custom OpenAI-compatible endpoints (`ai_providers.py`, `ai_gateway.py`), plus optional per-brand `ai_provider_id` overrides.
- [x] **AI Management Chatbot Copilot & Content Studio (`/assistant` + `Ctrl/Cmd+K` Drawer)**: RBAC-enforced conversational assistant with persisted thread history, confirmation cards (`confirm`/`cancel`) for mutating actions, and inline campaign/template copy generation (`ai_assistant.py`, `ai_agent.py`).
- [x] **Transactional Email API & Priority Queue**: `POST /api/v1/transactional/send` (`template_id`, `{{var}}` substitution, `idempotency_key`) and `/brands/:brandId/transactional` dashboard (`transactional.py`, `transactional-page.tsx`).
- [x] **Built-in 2048-Bit RSA DKIM Signing & Custom CNAME Tracking Domains**: Key generation/rotation (`BrandSendingDomain`), automatic RFC 6376 `DKIM-Signature` header attachment, and custom tracking URL rewriting (`dkim.py`, `brand-domains-webhooks-section.tsx`).
- [x] **Outbound HMAC Webhooks & API Event Automation Triggers**: Signed `X-Inboxy-Signature` webhook delivery + logs (`webhooks_outbound.py`) and incoming `POST /api/v1/brands/{brand_id}/events` trigger ingestion.
- [x] **Visual Block Email Builder, Dark-Mode Preview & Automated A/B Winner Rollout**: Structured responsive block builder (`block-email-builder.tsx`), Dark Mode preview, `ab_wait_hours` / `ab_auto_pick_winner`, and `timezone_send_local`.
- [x] **Standalone Worker, TOTP 2FA, Rate Limiting, GDPR & Observability**: `backend/app/worker.py` (`--profile worker`), RFC 6238 TOTP MFA (`/auth/mfa/*`), sliding-window rate limiters (`429`), GDPR export/erase (`list_details.py`), `/api/v1/health/ready`, and Prometheus `/metrics`.
