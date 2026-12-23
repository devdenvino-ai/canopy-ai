from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.seed import seed_database
from app.db.session import get_db
from app.schemas.models import HealthResponse, SnapshotResponse
from app.services.repo import build_snapshot

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["system"])
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database unavailable: {exc}",
        ) from exc
    return HealthResponse(status="ok", database="connected")


@router.get("/organization/snapshot", response_model=SnapshotResponse, tags=["organization"])
def get_organization_snapshot(db: Session = Depends(get_db)) -> SnapshotResponse:
    return build_snapshot(db)


@router.post("/admin/reset-demo", response_model=SnapshotResponse, tags=["admin"])
def reset_demo_workspace(db: Session = Depends(get_db)) -> SnapshotResponse:
    seed_database(db, force_reset=True)
    return build_snapshot(db)
