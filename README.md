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
- **Hybrid AI (Google ADK + LiteLLM)**: Opt-in **AI Advisor** inside each member's slide-over and **Canopy AI Copilot** drawer with read-only PostgreSQL tools, semantic skill insights, rebalancing plans, human-in-the-loop approval, and deterministic fallback.
- **Global Command Palette (`⌘K` / `Ctrl+K` / `/`)**: Instant navigation, person lookup, and quick actions.

## Hybrid AI Setup (Google ADK)

The backend uses `google-adk` + `litellm` and supports switching LLM providers via `.env` without changing code:

### Local Ollama (default, \$0, CPU-friendly)

```bash
docker compose --profile ollama up -d ollama
docker compose exec ollama ollama pull qwen2.5:3b
```

```env
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:3b
```

### OpenRouter (free `:free` or paid models)

```env
LLM_PROVIDER=openrouter
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=meta-llama/llama-3.3-70b-instruct:free
```

### Azure OpenAI

```env
LLM_PROVIDER=azure
AZURE_OPENAI_API_KEY=...
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com
AZURE_OPENAI_DEPLOYMENT=gpt-4o-mini
AZURE_OPENAI_API_VERSION=2024-10-21
```
