from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import ActivityLog
from app.db.session import get_db
from app.schemas.models import ActivityListResponse, ActivitySchema

router = APIRouter(prefix="/activity", tags=["activity"])


@router.get("", response_model=ActivityListResponse)
def list_activity(
    tone: str | None = Query(default=None),
    category: str | None = Query(default=None),
    q: str = Query(default=""),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ActivityListResponse:
    stmt = select(ActivityLog)
    count_stmt = select(func.count(ActivityLog.id))

    if tone and tone in {"success", "info", "warn"}:
        stmt = stmt.where(ActivityLog.tone == tone)
        count_stmt = count_stmt.where(ActivityLog.tone == tone)

    if category and category != "all":
        stmt = stmt.where(ActivityLog.category == category)
        count_stmt = count_stmt.where(ActivityLog.category == category)

    needle = q.strip()
    if needle:
        pattern = f"%{needle}%"
        stmt = stmt.where(ActivityLog.text.ilike(pattern))
        count_stmt = count_stmt.where(ActivityLog.text.ilike(pattern))

    total = db.scalar(count_stmt) or 0
    rows = list(
        db.scalars(
            stmt.order_by(ActivityLog.created_at.desc()).offset(offset).limit(limit)
        ).all()
    )
    return ActivityListResponse(
        items=[ActivitySchema.model_validate(r) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )
