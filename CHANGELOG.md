# Changelog

All notable releases and changes to **Inboxy** are documented in this file.

## [v1.2.0] - 2026-12-17

Major AI Copilot, Multi-Provider LLM Gateway, Transactional API, Built-in DKIM Signing, Outbound Webhooks, and Security release.

### Highlights

- **Multi-Provider AI Gateway (`System → AI Providers`)**:
  - Connect **OpenAI**, **Anthropic Claude**, **AWS Bedrock** (native pure-Python SigV4 signing), **Azure AI Foundry / Azure OpenAI**, **Google Gemini**, or **Custom OpenAI-compatible** models (Ollama, vLLM, OpenRouter).
  - Encrypted API keys & AWS secrets at rest with secret masking, one-click preset fills, live connection testing (`POST /api/v1/system-settings/ai-providers/{id}/test`), system default selection, and optional per-brand `ai_provider_id` model overrides.
- **AI Management Chatbot Copilot & Content Studio (`/assistant` + Global `Ctrl/Cmd+K` Drawer)**:
  - Chat assistant strictly scoped to the logged-in user's RBAC role and assigned brand with persisted thread history (`AiConversation`, `AiMessage`).
  - Interactive confirmation cards (`Confirm Action` / `Cancel`) before executing mutating operations (creating lists, adding subscribers, drafting campaigns, building automations, blocking domains, triggering worker ticks), plus optional `Auto-approve`.
  - Inline **AI Content Studio** in the Campaign Composer and Templates Library (`POST /api/v1/ai/generate-email`) to draft subject lines, A/B variants, and HTML copy.
- **Transactional Email REST API (`/brands/:brandId/transactional` & `POST /api/v1/transactional/send`)**:
  - High-priority `transactional` queue jobs jump ahead of bulk campaign sends with saved template support, `{{variable}}` substitution, `idempotency_key` deduplication, blocklist suppression, and delivery logs.
- **Built-in 2048-Bit RSA DKIM Signing & Custom CNAME Tracking Domains**:
  - Generate and rotate 2048-bit RSA DKIM keys per brand (`BrandSendingDomain`), automatically attaching RFC 6376 `DKIM-Signature` headers (`relaxed/relaxed`, `rsa-sha256`) on outbound emails and rewriting open/click links to custom CNAME tracking hosts.
- **Outbound Webhooks (`X-Inboxy-Signature`) & `api_event` Automation Triggers**:
  - Subscribe brand webhooks to real-time subscriber and delivery events with HMAC-SHA256 signatures and delivery audit logs (`WebhookDeliveryLog`).
  - Trigger visual `api_event` automation flows programmatically via `POST /api/v1/brands/{brand_id}/events`.
- **Visual Block Email Builder, Dark-Mode Preview & Automated A/B Winner Rollout**:
  - Structured table-safe email block builder alongside CKEditor 5 in campaigns and templates, Dark Mode preview toggle, local timezone flag, and automatic A/B test winner selection after `ab_wait_hours`.
- **Standalone Worker, TOTP 2FA, Rate Limiting, GDPR & Metrics**:
  - Decoupled worker CLI (`python -m app.worker` + Docker Compose `--profile worker`), RFC 6238 TOTP Two-Factor Authentication (`/auth/mfa/*`), sliding-window login/subscribe rate limiters (`429 Retry-After`), subscriber GDPR JSON export & PII erasure, `GET /api/v1/health/ready`, and Prometheus `GET /metrics`.

## [v1.0.0] - 2026-12-16

Initial public open-source `v1.0.0` release of the Inboxy Multi-Brand Email Marketing & Automation Platform.

### Highlights

- **First-Run Web Installer (`/install`)**:
  - 3-step guided setup wizard for Application Name, custom Logo upload/URL, Support Email, Timezone, Super Admin account provisioning, and Database configuration.
  - Supports **PostgreSQL (Default)**, **MySQL / MariaDB**, **SQLite**, and custom SQLAlchemy URLs with live connection testing (`POST /api/v1/install/test-database`) and automatic Docker Compose `DATABASE_URL` detection.
- **Multi-Brand Workspaces & RBAC Authentication**:
  - Session Bearer JWT / HttpOnly cookie auth plus `X-API-Key` programmatic access, Global Admin & Brand-scoped RBAC isolation.
  - Brand identity, logo uploads, sending limits (Unlimited / Daily / Monthly reset day), and dedicated per-brand SMTP server mapping.
- **Campaign Composer, A/B Split Testing & Analytics**:
  - Multi-step campaign builder with CKEditor 5 token insertion (`[Name,fallback=]`, `[Email]`, `[webversion]`, `[unsubscribe]`, custom field tags, date tokens), test newsletter send, scheduling, and preview.
  - Saved Templates Library (`/brands/:brandId/templates`) with create, edit, duplicate, delete, and composer template picker.
  - A/B Split Testing with sample split delivery, per-variant open/click comparison, winner selection, campaign reports (`/brands/:brandId/campaigns/:campaignId/report`), and **Resend to Unopened**.
- **Mailing Lists, Dynamic Segments & Public Subscribe Forms**:
  - Subscriber management (`Active`, `Unsubscribed`, `Unconfirmed`, `Bounced`, `Spam`), custom fields, bulk CSV import/delete, mass unsubscribe, filtered CSV export, and analytics charts.
  - Behavioral Segment-backed lists filtering across source lists and events (`opened`, `clicked`, `subscribed`, `unsubscribed`, `bounced`, `spam`).
  - Double Opt-In confirmation (`[ConfirmationLink]`), Thank You & Goodbye customizable emails, hosted public subscribe forms (`/subscribe/:brandSlug/:listId`), and honeypot/CAPTCHA anti-spam validation.
- **Visual Email Automation Builder**:
  - Flow-based automation canvas supporting Triggers, Send Email, Delay, Condition (`Yes`/`No` branches), List Actions, Exit nodes, flow simulation, and worker execution.
- **Delivery Engine, Tracking, Blocklist & Webhooks**:
  - Encrypted SMTP credentials at rest (`hmac`/`fernet`-style envelope), background retry/backoff worker, open pixel (`/t/open/{send_uuid}.png`), click redirect (`/t/click/{link_token}`), RFC 8058 one-click unsubscribe (`/unsubscribe/{token}`), webversion viewer (`/webversion/{send_uuid}`), and Amazon SES / SendGrid / Mailgun / Postmark bounce & complaint webhooks.
  - Brand SPF / DKIM / DMARC DNS verification check (`/brands/:brandId/domain-dns-check`).
  - Email & domain suppression blocklist with bulk import/export.
- **Packaging & Community Tooling**:
  - Versioned migrations (`backend/app/db/migrations.py` & `backend/alembic/`), Docker Compose with PostgreSQL default & optional MySQL profile, MIT `LICENSE`, `CONTRIBUTING.md`, `docs/API.md`, and GitHub Actions CI.
