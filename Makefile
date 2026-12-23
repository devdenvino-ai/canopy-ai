.PHONY: db-up db-down migrate seed dev-backend dev-frontend test-backend check-frontend build

db-up:
	docker compose up -d db

db-down:
	docker compose down

migrate:
	cd backend && .venv/bin/alembic upgrade head

seed:
	cd backend && .venv/bin/python -m app.db.seed

dev-backend:
	cd backend && .venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

dev-frontend:
	cd frontend && npm run dev -- --host 0.0.0.0 --port 3000

test-backend:
	cd backend && .venv/bin/pytest -v

check-frontend:
	cd frontend && npm run typecheck

build:
	cd frontend && npm run build
