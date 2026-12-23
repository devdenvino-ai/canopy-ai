# Canopy · Enterprise Mentorship Operations

Full-stack department, tribe, mentorship, and review operations platform with a dynamic per-department policy engine, real-time candidate scoring, automatic constraint relaxation, batch auto-matching, and full audit logging.

## Architecture

- **Frontend (`frontend/`)**: React 18, TypeScript, Vite 6, Tailwind CSS v4, shadcn/ui (Radix primitives), TanStack Router, TanStack Query, TanStack Table, Recharts, cmdk, Sonner.
- **Backend (`backend/`)**: FastAPI, SQLAlchemy 2.0, Pydantic v2, Alembic, psycopg 3.
- **Database**: PostgreSQL 16 (`departments`, `tribes`, `people`, `department_rules`, `activity_logs`).

## Quick Start (Docker Compose)

```bash
cp .env.example .env
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000/api/v1`
- Interactive OpenAPI Docs: `http://localhost:8000/docs`

## Local Development

### 1. Database & Backend

```bash
docker compose up -d db
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
python -m app.db.seed
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev -- --host 0.0.0.0 --port 3000
```

## Verification & Tests

```bash
# Backend integration & scoring tests (requires PostgreSQL)
cd backend && .venv/bin/pytest -v

# Alembic migration roundtrip
cd backend && .venv/bin/alembic upgrade head && .venv/bin/alembic downgrade base && .venv/bin/alembic upgrade head

# Frontend typecheck & production build
cd frontend && npm run typecheck && npm run build
```

## Key Capabilities

- **Organization Command Center (`/`)**: Collapsible `Department → Tribe → Member` hierarchy, KPI metrics, triage queue, and live audit stream.
- **Members Directory & Org Graph (`/members`)**: Sortable, filterable, paginated `@tanstack/react-table` directory plus zoomable light/dark-aware hierarchy graph.
- **Relationships (`/relationships`)**: Manage mentor→mentee and reviewer→member links via cards or bipartite SVG graph.
- **Mentors & Reviewers Pool (`/mentors`)**: Role capacity monitoring, department utilization chart, recommended activations, and deactivation guardrails (`409 Conflict` when active load > 0).
- **Proposal Rules Studio (`/rules`)**: Per-department policy stacks (scoring weights + hard gates) with drag-free reorder, copy-from-department, visual weight bar, and live server-backed proposal simulation.
- **Audit Activity Log (`/activity`)**: Searchable, tone- and category-filterable mutation history persisted in PostgreSQL.
- **Auto-Match Engine**: Batch preview & atomic apply that tracks simulated mentor/reviewer capacity across open assignments.
- **Global Command Palette (`⌘K` / `Ctrl+K` / `/`)**: Instant navigation, person lookup, and quick actions.
