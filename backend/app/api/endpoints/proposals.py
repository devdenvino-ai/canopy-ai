from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.models import Person
from app.db.session import get_db
from app.schemas.models import (
    AutoMatchApplyRequest,
    AutoMatchApplyResponse,
    AutoMatchItemSchema,
    AutoMatchPreviewRequest,
    AutoMatchPreviewResponse,
    PersonSchema,
    ProposalResponse,
    Role,
    ScoredCandidateSchema,
    SimulateRequest,
)
from app.services.repo import load_org_context, log_activity, metric_to_columns, serialize_scored_candidate
from app.services.scoring import (
    RuleData,
    plan_auto_matches,
    propose_candidates,
    search_candidates,
)

router = APIRouter(prefix="/proposals", tags=["proposals"])


@router.get("/{person_id}", response_model=ProposalResponse)
def get_person_proposals(
    person_id: str,
    role: Role = Query(default="mentor"),
    q: str = Query(default=""),
    db: Session = Depends(get_db),
) -> ProposalResponse:
    departments, tribes, people, _, rules_data_by_dept = load_org_context(db)
    member = next((p for p in people if p.id == person_id), None)
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    proposal = propose_candidates(
        people=people,
        tribes=tribes,
        departments=departments,
        rules_by_dept=rules_data_by_dept,
        member=member,
        role=role,
    )
    search_results = None
    if q.strip():
        matches = search_candidates(
            people=people,
            tribes=tribes,
            departments=departments,
            rules_by_dept=rules_data_by_dept,
            member=member,
            role=role,
            query=q,
        )
        search_results = [ScoredCandidateSchema(**serialize_scored_candidate(m)) for m in matches]

    return ProposalResponse(
        person_id=proposal["person_id"],
        role=proposal["role"],
        department_id=proposal["department_id"],
        department_name=proposal["department_name"],
        rule_summary=proposal["rule_summary"],
        relaxed_all=proposal["relaxed_all"],
        top=[ScoredCandidateSchema(**serialize_scored_candidate(c)) for c in proposal["top"]],
        results=[ScoredCandidateSchema(**serialize_scored_candidate(c)) for c in proposal["results"]],
        search_results=search_results,
    )


@router.post("/simulate", response_model=ProposalResponse)
def simulate_proposals(payload: SimulateRequest, db: Session = Depends(get_db)) -> ProposalResponse:
    departments, tribes, people, _, rules_data_by_dept = load_org_context(db)
    member = next((p for p in people if p.id == payload.person_id), None)
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Person not found.")

    override_rules: list[RuleData] | None = None
    if payload.override_rules is not None:
        override_rules = []
        for idx, item in enumerate(payload.override_rules):
            rule_type, factor, int_value = metric_to_columns(item.metric)
            override_rules.append(
                RuleData(
                    id=item.id or f"sim-{idx}",
                    enabled=item.enabled,
                    rule_type=rule_type,
                    factor=factor,
                    int_value=int_value,
                )
            )

    proposal = propose_candidates(
        people=people,
        tribes=tribes,
        departments=departments,
        rules_by_dept=rules_data_by_dept,
        member=member,
        role=payload.role,
        override_rules=override_rules,
    )

    return ProposalResponse(
        person_id=proposal["person_id"],
        role=proposal["role"],
        department_id=proposal["department_id"],
        department_name=proposal["department_name"],
        rule_summary=proposal["rule_summary"],
        relaxed_all=proposal["relaxed_all"],
        top=[ScoredCandidateSchema(**serialize_scored_candidate(c)) for c in proposal["top"]],
        results=[ScoredCandidateSchema(**serialize_scored_candidate(c)) for c in proposal["results"]],
    )


@router.post("/auto-match/preview", response_model=AutoMatchPreviewResponse)
def preview_auto_match(
    payload: AutoMatchPreviewRequest,
    db: Session = Depends(get_db),
) -> AutoMatchPreviewResponse:
    departments, tribes, people, _, rules_data_by_dept = load_org_context(db)
    if payload.department_id is not None and not any(d.id == payload.department_id for d in departments):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")

    planned, unmatched = plan_auto_matches(
        people=people,
        tribes=tribes,
        departments=departments,
        rules_by_dept=rules_data_by_dept,
        department_id=payload.department_id,
        role_scope=payload.role,
    )

    return AutoMatchPreviewResponse(
        items=[
            AutoMatchItemSchema(
                person=PersonSchema.model_validate(item["person"]),
                role=item["role"],
                proposed=PersonSchema.model_validate(item["proposed"]),
                score=item["score"],
                reasons=item["reasons"],
                relaxed=item["relaxed"],
                current_load=item["current_load"],
                max_capacity=item["max_capacity"],
            )
            for item in planned
        ],
        unmatched_count=unmatched,
    )


@router.post("/auto-match/apply", response_model=AutoMatchApplyResponse)
def apply_auto_match(
    payload: AutoMatchApplyRequest,
    db: Session = Depends(get_db),
) -> AutoMatchApplyResponse:
    if not payload.assignments:
        return AutoMatchApplyResponse(applied_count=0)

    applied = 0
    for item in payload.assignments:
        person = db.get(Person, item.person_id)
        target = db.get(Person, item.target_id)
        if person is None or target is None:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="One or more members could not be found.")
        if person.id == target.id:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Cannot self-assign.")
        if item.role == "mentor":
            if not target.is_mentor:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"{target.name} is not active as a mentor.",
                )
            person.mentor_id = target.id
        else:
            if not target.is_reviewer:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"{target.name} is not active as a reviewer.",
                )
            person.reviewer_id = target.id
        applied += 1

    log_activity(
        db,
        f"Auto-matched {applied} open assignment{'s' if applied != 1 else ''}",
        tone="success",
        category="assignment",
        entity_type="system",
        entity_id=None,
    )
    db.commit()
    return AutoMatchApplyResponse(applied_count=applied)
