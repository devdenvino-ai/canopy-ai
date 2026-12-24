from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.ai.agent import advise_for_person, run_copilot
from app.ai.providers import check_provider_status
from app.config import settings
from app.db.session import get_db
from app.schemas.models import (
    AIAdviceRequest,
    AIAdviceResponse,
    AICopilotRequest,
    AICopilotResponse,
    AIStatusResponse,
)

router = APIRouter(prefix="/ai", tags=["ai"])


@router.get("/status", response_model=AIStatusResponse)
async def ai_status() -> AIStatusResponse:
    status_info = await check_provider_status(settings)
    return AIStatusResponse(**status_info)


@router.post("/advise/{person_id}", response_model=AIAdviceResponse)
async def ai_advise_person(
    person_id: str,
    payload: AIAdviceRequest,
    db: Session = Depends(get_db),
) -> AIAdviceResponse:
    try:
        result = await advise_for_person(
            db=db,
            person_id=person_id,
            role=payload.role,
            context_note=payload.context_note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return AIAdviceResponse(**result)


@router.post("/copilot", response_model=AICopilotResponse)
async def ai_copilot(
    payload: AICopilotRequest,
    db: Session = Depends(get_db),
) -> AICopilotResponse:
    history = [{"role": m.role, "content": m.content} for m in payload.history]
    result = await run_copilot(
        db=db,
        message=payload.message,
        history=history,
        department_id=payload.department_id,
    )
    return AICopilotResponse(**result)
