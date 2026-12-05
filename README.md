# Inboxy Admin Portal

Full-stack admin portal built with **FastAPI** (Python, SQLAlchemy, SQLite) on the backend and **React + TypeScript + Vite + Tailwind CSS + shadcn/ui** on the frontend.

## Project Structure

```text
inboxy/
├── backend/                # FastAPI REST API + SQLite persistence
│   ├── app/
│   │   ├── api/v1/         # Health, dashboard, users, activity, settings routes
│   │   ├── core/           # Pydantic Settings configuration
│   │   ├── db/             # SQLAlchemy engine, session, and demo seed data
│   │   ├── models/         # ORM models
│   │   └── schemas/        # Pydantic v2 request/response schemas
│   ├── tests/              # Pytest API test suite
│   ├── pyproject.toml
│   └── requirements.txt
└── frontend/               # React + Vite + shadcn/ui admin dashboard
    ├── src/
    │   ├── components/     # shadcn/ui primitives & admin shell components
    │   ├── pages/          # Overview, Users, Activity Logs, Settings
    │   └── lib/            # API client, theme helper, utilities
    └── vite.config.ts      # Dev proxy for /api -> http://127.0.0.1:8000
```

## Quick Start

### Option A: Docker Compose (Recommended)

```bash
docker compose up --build -d
```

- Admin Portal UI: `http://localhost:3000` (Nginx serves the production bundle and proxies `/api/*` to FastAPI)
- FastAPI Swagger UI: `http://localhost:8000/docs`
- SQLite data persists in the `inboxy_db` Docker volume.

Override host ports if needed (see `.env.example`):

```bash
FRONTEND_PORT=8080 BACKEND_PORT=8001 docker compose up --build -d
```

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

- Interactive Swagger UI: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/api/v1/health`

Run backend tests:

```bash
cd backend
.venv/bin/pytest -v
```

#### 2. Frontend (React + shadcn/ui)

```bash
cd frontend
pnpm install
pnpm dev
```

- Admin Portal URL: `http://localhost:5173`
- API requests to `/api/*` are proxied to `http://127.0.0.1:8000` by Vite in development.
