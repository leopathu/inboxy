# Changelog

All notable releases and changes to **Inboxy** are documented in this file.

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
