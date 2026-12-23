from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import Department, DepartmentRule
from app.db.session import get_db
from app.schemas.models import (
    DepartmentRulesSchema,
    Role,
    RuleCopyRequest,
    RuleCreate,
    RuleItemSchema,
    RuleReorderRequest,
    RuleUpdate,
)
from app.services.repo import log_activity, metric_to_columns, new_id, orm_rule_to_schema

router = APIRouter(prefix="/departments/{dept_id}/rules", tags=["rules"])


def _dept_rules_schema(db: Session, dept_id: str) -> DepartmentRulesSchema:
    rules = list(
        db.scalars(
            select(DepartmentRule)
            .where(DepartmentRule.department_id == dept_id)
            .order_by(DepartmentRule.position, DepartmentRule.created_at)
        ).all()
    )
    return DepartmentRulesSchema(
        mentor=[orm_rule_to_schema(r) for r in rules if r.role == "mentor"],
        reviewer=[orm_rule_to_schema(r) for r in rules if r.role == "reviewer"],
    )


@router.get("", response_model=DepartmentRulesSchema)
def get_department_rules(dept_id: str, db: Session = Depends(get_db)) -> DepartmentRulesSchema:
    if db.get(Department, dept_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")
    return _dept_rules_schema(db, dept_id)


@router.post("", response_model=RuleItemSchema, status_code=status.HTTP_201_CREATED)
def add_rule(dept_id: str, payload: RuleCreate, db: Session = Depends(get_db)) -> RuleItemSchema:
    dept = db.get(Department, dept_id)
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")

    max_pos = db.scalar(
        select(func.max(DepartmentRule.position)).where(
            DepartmentRule.department_id == dept_id,
            DepartmentRule.role == payload.role,
        )
    )
    next_pos = 0 if max_pos is None else max_pos + 1
    rule_type, factor, int_value = metric_to_columns(payload.metric)

    rule = DepartmentRule(
        id=new_id("rule"),
        department_id=dept_id,
        role=payload.role,
        position=next_pos,
        enabled=payload.enabled,
        rule_type=rule_type,
        factor=factor,
        int_value=int_value,
    )
    db.add(rule)
    log_activity(
        db,
        f"{dept.name} added a {payload.role} rule ({rule_type})",
        tone="info",
        category="rule",
        entity_type="department",
        entity_id=dept.id,
    )
    db.commit()
    db.refresh(rule)
    return orm_rule_to_schema(rule)


@router.patch("/{rule_id}", response_model=RuleItemSchema)
def update_rule(
    dept_id: str,
    rule_id: str,
    payload: RuleUpdate,
    db: Session = Depends(get_db),
) -> RuleItemSchema:
    rule = db.get(DepartmentRule, rule_id)
    if rule is None or rule.department_id != dept_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found.")

    data = payload.model_dump(exclude_unset=True)
    if "enabled" in data and data["enabled"] is not None:
        rule.enabled = data["enabled"]
    if "metric" in data and data["metric"] is not None:
        rule_type, factor, int_value = metric_to_columns(payload.metric)  # type: ignore[arg-type]
        rule.rule_type = rule_type
        rule.factor = factor
        rule.int_value = int_value

    db.commit()
    db.refresh(rule)
    return orm_rule_to_schema(rule)


@router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rule(dept_id: str, rule_id: str, db: Session = Depends(get_db)) -> None:
    dept = db.get(Department, dept_id)
    if dept is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")
    rule = db.get(DepartmentRule, rule_id)
    if rule is None or rule.department_id != dept_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found.")

    role = rule.role
    db.delete(rule)
    log_activity(
        db,
        f"{dept.name} removed a {role} rule",
        tone="warn",
        category="rule",
        entity_type="department",
        entity_id=dept.id,
    )
    db.commit()


@router.post("/copy", response_model=DepartmentRulesSchema)
def copy_rules(dept_id: str, payload: RuleCopyRequest, db: Session = Depends(get_db)) -> DepartmentRulesSchema:
    target = db.get(Department, dept_id)
    source = db.get(Department, payload.from_dept_id)
    if target is None or source is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")
    if target.id == source.id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Source and target departments must differ.")

    source_rules = list(
        db.scalars(
            select(DepartmentRule)
            .where(
                DepartmentRule.department_id == source.id,
                DepartmentRule.role == payload.role,
            )
            .order_by(DepartmentRule.position)
        ).all()
    )

    db.query(DepartmentRule).filter(
        DepartmentRule.department_id == target.id,
        DepartmentRule.role == payload.role,
    ).delete(synchronize_session=False)
    db.flush()

    for idx, src in enumerate(source_rules):
        db.add(
            DepartmentRule(
                id=new_id("rule"),
                department_id=target.id,
                role=payload.role,
                position=idx,
                enabled=src.enabled,
                rule_type=src.rule_type,
                factor=src.factor,
                int_value=src.int_value,
            )
        )

    log_activity(
        db,
        f"{target.name} copied {payload.role} rules from {source.name}",
        tone="info",
        category="rule",
        entity_type="department",
        entity_id=target.id,
    )
    db.commit()
    return _dept_rules_schema(db, dept_id)


@router.put("/reorder", response_model=DepartmentRulesSchema)
def reorder_rules(dept_id: str, payload: RuleReorderRequest, db: Session = Depends(get_db)) -> DepartmentRulesSchema:
    if db.get(Department, dept_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Department not found.")

    existing = list(
        db.scalars(
            select(DepartmentRule).where(
                DepartmentRule.department_id == dept_id,
                DepartmentRule.role == payload.role,
            )
        ).all()
    )
    by_id = {r.id: r for r in existing}
    if set(payload.rule_ids) != set(by_id.keys()):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="ruleIds must match the exact set of existing rules for this department and role.",
        )

    for pos, rule_id in enumerate(payload.rule_ids):
        by_id[rule_id].position = pos

    db.commit()
    return _dept_rules_schema(db, dept_id)
