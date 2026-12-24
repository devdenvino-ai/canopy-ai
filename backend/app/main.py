from __future__ import annotations

import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.endpoints import activity, ai, org, people, proposals, rules, system
from app.config import settings

# Provide sensible defaults for fastapi_otel_common before importing it
os.environ.setdefault("APP_TITLE", "Canopy Mentorship Operations")
os.environ.setdefault("APP_VERSION", "1.0.0")
os.environ.setdefault("SERVICE_NAME", "canopy-api")
os.environ.setdefault("SERVICE_VERSION", "1.0.0")
os.environ.setdefault("ALLOWED_ORIGINS", ",".join(settings.cors_origins))
os.environ.setdefault("DB_TYPE", "postgresql")
os.environ.setdefault("ENABLE_OTEL_INSTRUMENTATION", "False")
os.environ.setdefault("ENABLE_OTEL_METRICS", "False")

from fastapi_otel_common import create_app  # noqa: E402
from fastapi_otel_common.core.config import (  # noqa: E402
    ENABLE_OTEL_INSTRUMENTATION,
    ENABLE_OTEL_METRICS,
)
from fastapi_otel_common.logging.logger import get_logger, shutdown_logger  # noqa: E402
from fastapi_otel_common.routes import health  # noqa: E402

from app.db.seed import seed_database  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    logger.info("Canopy API startup initiated")
    if settings.auto_seed:
        try:
            with SessionLocal() as db:
                seeded = seed_database(db, force_reset=False)
                if seeded:
                    logger.info("Auto-seeded Canopy baseline dataset")
        except Exception as exc:
            logger.warning(f"Skipping auto-seed during startup: {exc}")

    health.mark_startup_complete()
    logger.info("Canopy API startup complete")
    try:
        yield
    finally:
        logger.info("Canopy API shutdown initiated")
        if ENABLE_OTEL_METRICS:
            from fastapi_otel_common.telemetry.tracing import shutdown_metrics

            shutdown_metrics(timeout_millis=int(os.getenv("OTEL_SHUTDOWN_TIMEOUT", "3000")))
        if ENABLE_OTEL_INSTRUMENTATION:
            from fastapi_otel_common.telemetry.tracing import shutdown_tracer

            shutdown_tracer(timeout_millis=int(os.getenv("OTEL_SHUTDOWN_TIMEOUT", "3000")))
        shutdown_logger()


app = create_app(
    title=settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

prefix = settings.api_v1_prefix
app.include_router(system.router, prefix=prefix)
app.include_router(org.router, prefix=prefix)
app.include_router(people.router, prefix=prefix)
app.include_router(rules.router, prefix=prefix)
app.include_router(proposals.router, prefix=prefix)
app.include_router(activity.router, prefix=prefix)
app.include_router(ai.router, prefix=prefix)
