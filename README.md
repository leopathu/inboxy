<p align="center">
  <img src="frontend/public/inboxy-logo.png" alt="Inboxy Logo" height="84" />
</p>

# Inboxy Email Marketing & Automation Platform (`v1.2.0`)

Open-source, self-hosted multi-brand email marketing, transactional delivery, visual automation, and AI copilot platform built with **FastAPI** (Python, SQLAlchemy, Alembic) and **React + TypeScript + Vite + Tailwind CSS + shadcn/ui**.

> **Release `v1.2.0`** — Adds the **AI Providers Hub** (OpenAI, Anthropic Claude, AWS Bedrock, Azure AI Foundry, Google Gemini, Custom), **AI Management Copilot** (`/assistant` & global `Ctrl/Cmd+K` drawer), **Transactional Email REST API**, built-in **2048-bit RSA DKIM signing**, **Custom CNAME Tracking Domains**, **Outbound HMAC Webhooks**, **Visual Block Email Builder** with **Dark-Mode Preview**, **Automated A/B Winner Rollout**, **TOTP 2FA**, **GDPR Export/Erasure**, **Standalone Worker (`--profile worker`)**, and **Prometheus `/metrics`**.
>
> See [CHANGELOG.md](CHANGELOG.md), [ROADMAP.md](ROADMAP.md), and [docs/API.md](docs/API.md) for full details.

---

## Core Capabilities

### Multi-Brand Workspaces, Auth & Security
- **Multi-Tenant Brands**: Dedicated sender profiles (`From Name`, `From Email`, `Reply-To`), logos, daily/monthly sending quotas with configurable reset days, brand admin account provisioning, and per-brand SMTP + AI provider overrides.
- **Role-Based Access & API Keys**: Bearer JWT / HttpOnly cookie sessions for Global Admins, Editors, Viewers, and Brand-restricted Admins, plus `X-API-Key` header auth for programmatic integrations.
- **Two-Factor Authentication (TOTP 2FA)**: RFC 6238 authenticator provisioning (`/auth/mfa/setup`, `/auth/mfa/verify`, `/auth/mfa/disable`) and login verification challenge (`/auth/login/mfa`).
- **Rate Limiting & GDPR Compliance**: Sliding-window rate limiters (`429 Retry-After`) on `/auth/login` and public `/subscribe`, plus per-subscriber GDPR JSON export (`gdpr-export`) and PII anonymization (`gdpr-erase`).

### AI Providers Hub, AI Management Copilot & Content Studio
- **Multi-Provider AI Gateway (`System → AI Providers`)**: Connect **OpenAI**, **Anthropic Claude**, **AWS Bedrock** (native SigV4 request signing), **Azure AI Foundry / Azure OpenAI**, **Google Gemini**, or **Custom OpenAI-compatible** servers (Ollama, vLLM, OpenRouter). API keys and AWS secrets are encrypted at rest and masked in API responses.
- **AI Management Copilot (`/assistant` & `Ctrl/Cmd+K` Drawer)**: Conversational assistant strictly scoped to the user's RBAC role and assigned brand, with persistent threads, offline heuristic fallback routing, and interactive **Confirm Action / Cancel** guardrails before mutating resources (or optional `Auto-approve`).
- **Inline AI Content Studio**: Draft subject lines, A/B subject variants, and HTML copy directly inside the **Create Campaign** wizard and **Templates Library** (`/api/v1/ai/generate-email`).

### Campaigns, Visual Block Builder, Templates & A/B Testing
- **Two-Step Campaign Composer (`/brands/:brandId/campaigns/new`)**:
  - **Step 1**: Dual **Rich Text (CKEditor 5)** and **Visual Block Email Builder** (table-safe Header, Hero, Text, CTA Button, 2-Column, Image, Divider, and Footer blocks), personalization tokens (`[Name,fallback=]`, `[Email]`, `[webversion]`, `[unsubscribe]`, date tokens, custom fields), plain-text version, attachments, UTM query strings, and open/click/broken-link controls.
  - **Step 2**: Test email sending, multi-list recipient targeting, **Dark / Light Mode** + Desktop/Mobile preview, local timezone flag, immediate send or scheduling.
- **Automated A/B Split Testing & Reports**: Split sample delivery by open rate or click rate with manual or automatic winner rollout (`ab_wait_hours` + `ab_auto_pick_winner`), top clicked links, recipient logs, and **Resend to Unopened**.
- **Saved Templates Library (`/brands/:brandId/templates`)**: Browse, create (Rich Text or Block Builder), duplicate, AI-draft, and reuse templates across campaigns and Transactional emails.

### Lists, Behavioral Segments, Blocklist & Visual Automations
- **Subscriber Lists & Settings**: Single & Double Opt-In flows, customizable Thank You / Double Opt-In Confirmation / Goodbye emails, custom fields, bulk CSV import/delete, mass unsubscribe, filtered CSV export, and hosted public subscribe forms (`/subscribe/:brandSlug/:listId`) with honeypot + CAPTCHA checks.
- **Behavioral Segment Lists**: Dynamic multi-list segments filtered automatically by subscriber events (`opened`, `clicked`, `subscribed`, `unsubscribed`, `bounced`, `spam`).
- **Visual Automation Builder**: Flow editor supporting `list_subscribe`, `custom_field_update`, `link_clicked`, `date_anniversary`, and incoming `api_event` (`POST /api/v1/brands/{brand_id}/events`) triggers, delays, `Yes`/`No` branches, list actions, and path simulation.
- **Suppression Blocklist**: Email and domain blocking with CSV bulk import/export and automatic bounce/complaint ingestion.

### Transactional API, Deliverability & Observability
- **Transactional Email API (`/brands/:brandId/transactional`)**: High-priority `POST /api/v1/transactional/send` queue jumping ahead of bulk campaigns with saved `template_id` rendering, `{{var}}` substitution, `idempotency_key` deduplication, and delivery logs.
- **Built-in DKIM Signing & Custom CNAME Tracking**: Provision and rotate 2048-bit RSA DKIM keypairs per brand (`BrandSendingDomain`) for automatic RFC 6376 `DKIM-Signature` signing, custom CNAME tracking URLs, and SPF/DKIM/DMARC DNS checks.
- **Outbound HMAC Webhooks & Provider Ingestion**: Real-time `X-Inboxy-Signature` (`sha256=...`) webhook dispatch + delivery logs across subscriber/delivery events, plus Amazon SES (SNS), SendGrid, Mailgun, and Postmark bounce/complaint ingestion webhooks.
- **Health Probes & Metrics**: `GET /api/v1/health`, database-verified `GET /api/v1/health/ready`, and Prometheus text exposition at `GET /metrics`.

---

## Supported Databases

- **PostgreSQL** *(Default)* — Recommended for production deployments (configured by default in [compose.yaml](compose.yaml) via `postgresql+psycopg://...`).
- **MySQL / MariaDB** — Selectable during web installation (`mysql+pymysql://...`, optional `--profile mysql` in [compose.yaml](compose.yaml)).
- **SQLite** — Zero-config embedded database selectable during web installation (`sqlite:///...`) or local development.

---

## First-Run Web Installer (`/install`)

On first launch against an empty database, visiting the portal opens the guided 3-step Setup Wizard (`/install`) to configure:
1. **Application Identity**: Application Name, Application Logo (URL or upload), Organization, Support Email, and Timezone.
2. **Super Admin Account**: Full Name, Email, and Password.
3. **Database Engine**: **PostgreSQL (Default)**, **MySQL / MariaDB**, **SQLite**, or Custom SQLAlchemy URL, complete with live **"Test Database Connection"** verification.

*(Optional)* Set `AUTO_SEED_DEMO=true` in `.env` / environment variables to skip the installer and pre-populate demo brands, lists, and campaigns on startup.

---

## Quick Start

### Option A: Docker Compose (Recommended — PostgreSQL by default)

```bash
docker compose up --build -d
```

- **Database auto-detection**: `DATABASE_URL` is automatically injected into `backend` (and `worker`), and `/install` detects it via **"Use Docker / Environment Database Automatically"**.
- **Default Compose credentials**:
  - **PostgreSQL (default)**: Host `postgres`, Port `5432`, Database `inboxy`, Username `inboxy`, Password `inboxy_dev_pass`
  - **MySQL (`--profile mysql`)**: Host `mysql`, Port `3306`, Database `inboxy`, Username `inboxy`, Password `inboxy_dev_pass`

Optional Compose profiles:

```bash
# Enable standalone delivery & automation worker container (recommended with EMBEDDED_WORKER=false)
EMBEDDED_WORKER=false docker compose --profile worker up --build -d

# Include a local MySQL container alongside the stack
docker compose --profile mysql up --build -d
```

- Web UI / Setup Wizard: `http://localhost:3000`
- FastAPI Swagger UI: `http://localhost:8000/docs`
- Runtime config & persistent volumes live in `inboxy_db` and `postgres_data`.

Stop containers:

```bash
docker compose down
```

### Option B: Local Development

#### 1. Backend (FastAPI + Worker)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Run the standalone background delivery worker (optional when `EMBEDDED_WORKER=false`):

```bash
cd backend
.venv/bin/python -m app.worker
```

Run backend tests:

```bash
cd backend
.venv/bin/pytest -v
```

#### 2. Frontend (React + Vite + shadcn/ui)

```bash
cd frontend
pnpm install
pnpm lint
pnpm build
pnpm dev
```

- Local UI: `http://localhost:5173` (proxies `/api/*` to `http://127.0.0.1:8000`).
- Global AI Copilot shortcut: `Ctrl+K` (or `Cmd+K` on macOS).
