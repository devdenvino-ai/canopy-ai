from __future__ import annotations

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.endpoints import activity, org, people, proposals, rules, system
from app.config import settings
from app.db.seed import seed_database
from app.db.session import SessionLocal


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    if settings.auto_seed:
        try:
            with SessionLocal() as db:
                seed_database(db, force_reset=False)
        except Exception:
            # Skip silently during initial migration/bootstrap before tables exist
            pass
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

prefix = settings.api_v1_prefix
app.include_router(system.router, prefix=prefix)
app.include_router(org.router, prefix=prefix)
app.include_router(people.router, prefix=prefix)
app.include_router(rules.router, prefix=prefix)
app.include_router(proposals.router, prefix=prefix)
app.include_router(activity.router, prefix=prefix)
