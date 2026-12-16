<p align="center">
  <img src="frontend/public/inboxy-logo.png" alt="Inboxy Logo" height="84" />
</p>

# Inboxy Email Marketing & Automation Platform (`v1.0.0`)

Open-source, self-hosted multi-brand email marketing, list management, and visual automation platform built with **FastAPI** (Python, SQLAlchemy, Alembic) and **React + TypeScript + Vite + Tailwind CSS + shadcn/ui**.

> **Release `v1.0.0`** — See [CHANGELOG.md](CHANGELOG.md) for the full release notes and [ROADMAP.md](ROADMAP.md) for implemented architecture details.

## Supported Databases

- **PostgreSQL** *(Default)* — Recommended for production deployments (enabled by default in `compose.yaml` via `postgresql+psycopg://...`).
- **MySQL / MariaDB** — Selectable during web installation (`mysql+pymysql://...`, optional `--profile mysql` in `compose.yaml`).
- **SQLite** — Zero-config embedded database selectable during web installation (`sqlite:///...`) or local development.

## First-Run Web Installer (`/install`)

On first launch against an empty database, visiting the portal opens the guided Setup Wizard (`/install`) to configure:
1. **Application Identity**: Application Name, Application Logo (URL or image upload), Organization, Support Email, and Timezone.
2. **Super Admin Account**: Full Name, Email, and Password.
3. **Database Engine**: **PostgreSQL (Default)**, **MySQL / MariaDB**, **SQLite**, or Custom SQLAlchemy URL, complete with live **"Test Database Connection"** verification.

*(Optional)* Set `AUTO_SEED_DEMO=true` in `.env` / environment variables to skip the installer and pre-populate demo brands, lists, and campaigns on startup.

## Quick Start

### Option A: Docker Compose (Recommended — PostgreSQL by default)

```bash
docker compose up --build -d
```

- When running via Docker Compose, `DATABASE_URL` is automatically injected into the backend container, and the Setup Wizard (`/install`) auto-detects it via **"Use Docker / Environment Database Automatically"**.
- If entering credentials manually (or connecting external tools), the default Compose values from `compose.yaml` / `.env.example` are:
  - **PostgreSQL (default)**: Host `postgres`, Port `5432`, Database `inboxy`, Username `inboxy`, Password `inboxy_dev_pass`
  - **MySQL (`--profile mysql`)**: Host `mysql`, Port `3306`, Database `inboxy`, Username `inboxy`, Password `inboxy_dev_pass`

To spin up an optional **MySQL** container alongside the stack:

```bash
docker compose --profile mysql up --build -d
```

- Web UI / Setup Wizard: `http://localhost:3000`
- FastAPI Swagger UI: `http://localhost:8000/docs`
- Runtime config & persistent volume live in `inboxy_db` and `postgres_data`.

Stop containers:

```bash
docker compose down
```

### Option B: Local Development

#### 1. Backend (FastAPI)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Run backend tests:

```bash
cd backend
.venv/bin/pytest -v
```

#### 2. Frontend (React + shadcn/ui)

```bash
cd frontend
pnpm install
pnpm lint
pnpm build
pnpm dev
```

- Local UI: `http://localhost:5173` (proxies `/api/*` to `http://127.0.0.1:8000`).
