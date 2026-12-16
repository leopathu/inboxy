# Contributing to Inboxy

Thank you for helping improve Inboxy — an open-source multi-brand email marketing and visual automation platform.

## Project Structure

- `backend/`: FastAPI + SQLAlchemy + Alembic REST API, background SMTP delivery worker, tracking endpoints, and webhook ingestors.
- `frontend/`: Vite + React + TypeScript + Tailwind CSS + shadcn/ui admin dashboard and hosted subscribe pages.
- `compose.yaml`: Containerized runtime supporting SQLite (default) and PostgreSQL (`--profile postgres`).
- `docs/API.md`: Reference for public forms, webhooks, and authenticated REST endpoints.

## Local Development Setup

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest -v
uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
pnpm install
pnpm lint
pnpm build
pnpm dev
```

## Database Migrations

Schema changes are tracked in two compatible layers:
1. `backend/app/db/migrations.py` (`run_migrations`) runs idempotently on startup for both SQLite and PostgreSQL.
2. `backend/alembic/versions/` provides standard Alembic revisions for production deployments (`alembic upgrade head`).

Please ensure new columns or tables update both ORM definitions in `backend/app/models/admin.py` and a corresponding migration revision.

## Pull Request Checklist

1. Add or update backend `pytest` coverage in `backend/tests/` for every new endpoint or delivery rule.
2. Verify `cd backend && pytest -v` passes with zero failures.
3. Verify `cd frontend && pnpm lint && pnpm build` passes cleanly with zero TypeScript or lint errors.
4. Keep documentation in `docs/API.md` and `ROADMAP.md` in sync with API or user-facing changes.
