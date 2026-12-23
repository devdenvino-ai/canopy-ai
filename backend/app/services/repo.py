from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ActivityLog, Department, DepartmentRule, Person, Tribe
from app.schemas.models import (
    ActivitySchema,
    CoverageSchema,
    DepartmentRulesSchema,
    DepartmentSchema,
    PersonSchema,
    RuleItemSchema,
    RuleMetric,
    SnapshotResponse,
    SummarySchema,
    TribeSchema,
)
from app.services.scoring import (
    RuleData,
    compute_coverage,
    orm_rule_to_data,
    person_issues,
)


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def log_activity(
    db: Session,
    text: str,
    tone: str = "info",
    category: str = "general",
    entity_type: str | None = None,
    entity_id: str | None = None,
) -> ActivityLog:
    entry = ActivityLog(
        id=new_id("act"),
        tone=tone,
        category=category,
        text=text,
        entity_type=entity_type,
        entity_id=entity_id,
    )
    db.add(entry)
    return entry


def metric_to_columns(metric: RuleMetric) -> tuple[str, str | None, int | None]:
    if metric.type == "score":
        return "score", metric.factor, metric.weight
    if metric.type == "min-level-gap":
        return "min-level-gap", None, metric.gap
    if metric.type == "same-department":
        return "same-department", None, None
    if metric.type == "max-assigns":
        return "max-assigns", None, metric.max
    if metric.type == "min-shared-skills":
        return "min-shared-skills", None, metric.min
    raise ValueError(f"Unsupported metric type: {metric}")


def orm_rule_to_schema(rule: DepartmentRule) -> RuleItemSchema:
    metric_dict = orm_rule_to_data(rule).to_metric_dict()
    return RuleItemSchema(
        id=rule.id,
        role=rule.role,  # type: ignore[arg-type]
        position=rule.position,
        enabled=rule.enabled,
        metric=metric_dict,  # type: ignore[arg-type]
    )


def orm_dept_to_schema(dept: Department, rules: list[DepartmentRule]) -> DepartmentSchema:
    sorted_rules = sorted(rules, key=lambda r: (r.position, r.created_at))
    mentor_rules = [orm_rule_to_schema(r) for r in sorted_rules if r.role == "mentor"]
    reviewer_rules = [orm_rule_to_schema(r) for r in sorted_rules if r.role == "reviewer"]
    return DepartmentSchema(
        id=dept.id,
        name=dept.name,
        color=dept.color,
        lead_id=dept.lead_id,
        rules=DepartmentRulesSchema(mentor=mentor_rules, reviewer=reviewer_rules),
        created_at=dept.created_at,
        updated_at=dept.updated_at,
    )


def load_org_context(
    db: Session,
) -> tuple[list[Department], list[Tribe], list[Person], dict[str, list[DepartmentRule]], dict[str, dict[str, list[RuleData]]]]:
    departments = list(db.scalars(select(Department).order_by(Department.name)).all())
    tribes = list(db.scalars(select(Tribe).order_by(Tribe.name)).all())
    people = list(db.scalars(select(Person).order_by(Person.name)).all())
    all_rules = list(
        db.scalars(
            select(DepartmentRule).order_by(DepartmentRule.department_id, DepartmentRule.role, DepartmentRule.position)
        ).all()
    )

    rules_orm_by_dept: dict[str, list[DepartmentRule]] = {d.id: [] for d in departments}
    rules_data_by_dept: dict[str, dict[str, list[RuleData]]] = {
        d.id: {"mentor": [], "reviewer": []} for d in departments
    }
    for rule in all_rules:
        rules_orm_by_dept.setdefault(rule.department_id, []).append(rule)
        rules_data_by_dept.setdefault(rule.department_id, {"mentor": [], "reviewer": []})[rule.role].append(
            orm_rule_to_data(rule)
        )

    return departments, tribes, people, rules_orm_by_dept, rules_data_by_dept


def build_snapshot(db: Session) -> SnapshotResponse:
    departments, tribes, people, rules_orm_by_dept, _ = load_org_context(db)
    activity = list(db.scalars(select(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(25)).all())

    cov_m = compute_coverage(people, tribes, "mentor")
    cov_r = compute_coverage(people, tribes, "reviewer")
    active_mentors = sum(1 for p in people if p.is_mentor)
    active_reviewers = sum(1 for p in people if p.is_reviewer)
    assigned_mentees = sum(1 for p in people if p.mentor_id is not None)
    avg_mentor_load = round(assigned_mentees / active_mentors, 1) if active_mentors else 0.0

    open_people = [person_issues(p) for p in people]
    open_assignments = sum(1 for issues in open_people if issues)
    mentor_gaps = sum(1 for issues in open_people if "mentor" in issues)
    reviewer_gaps = sum(1 for issues in open_people if "reviewer" in issues)

    return SnapshotResponse(
        departments=[orm_dept_to_schema(d, rules_orm_by_dept.get(d.id, [])) for d in departments],
        tribes=[TribeSchema.model_validate(t) for t in tribes],
        people=[PersonSchema.model_validate(p) for p in people],
        activity=[ActivitySchema.model_validate(a) for a in activity],
        summary=SummarySchema(
            total_people=len(people),
            total_departments=len(departments),
            total_tribes=len(tribes),
            active_mentors=active_mentors,
            active_reviewers=active_reviewers,
            mentor_coverage=CoverageSchema(**cov_m),
            reviewer_coverage=CoverageSchema(**cov_r),
            open_assignments=open_assignments,
            mentor_gaps=mentor_gaps,
            reviewer_gaps=reviewer_gaps,
            avg_mentor_load=avg_mentor_load,
        ),
    )


def active_load(db: Session, person_id: str, role: str) -> int:
    col = Person.mentor_id if role == "mentor" else Person.reviewer_id
    return len(list(db.scalars(select(Person.id).where(col == person_id)).all()))


def serialize_scored_candidate(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "person": PersonSchema.model_validate(item["person"]),
        "score": item["score"],
        "parts": item["parts"],
        "reasons": item["reasons"],
        "relaxed": item["relaxed"],
        "load": item["load"],
        "max": item["max"],
    }
