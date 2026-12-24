from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Role = Literal["mentor", "reviewer"]
RuleFactor = Literal["skill", "location", "level", "capacity"]
ActivityTone = Literal["success", "info", "warn"]


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


# ─────────────────────── Rule metrics ───────────────────────


class ScoreMetric(CamelModel):
    type: Literal["score"] = "score"
    factor: RuleFactor
    weight: int = Field(ge=0, le=100)


class MinLevelGapMetric(CamelModel):
    type: Literal["min-level-gap"] = "min-level-gap"
    gap: int = Field(ge=0, le=4)


class SameDepartmentMetric(CamelModel):
    type: Literal["same-department"] = "same-department"


class MaxAssignsMetric(CamelModel):
    type: Literal["max-assigns"] = "max-assigns"
    max: int = Field(ge=1, le=20)


class MinSharedSkillsMetric(CamelModel):
    type: Literal["min-shared-skills"] = "min-shared-skills"
    min: int = Field(ge=1, le=10)


RuleMetric = Annotated[
    ScoreMetric | MinLevelGapMetric | SameDepartmentMetric | MaxAssignsMetric | MinSharedSkillsMetric,
    Field(discriminator="type"),
]


class RuleItemSchema(CamelModel):
    id: str
    role: Role
    position: int
    enabled: bool
    metric: RuleMetric


class DepartmentRulesSchema(CamelModel):
    mentor: list[RuleItemSchema]
    reviewer: list[RuleItemSchema]


class RuleCreate(CamelModel):
    role: Role
    enabled: bool = True
    metric: RuleMetric


class RuleUpdate(CamelModel):
    enabled: bool | None = None
    metric: RuleMetric | None = None


class RuleCopyRequest(CamelModel):
    from_dept_id: str
    role: Role


class RuleReorderRequest(CamelModel):
    role: Role
    rule_ids: list[str]


# ─────────────────────── Departments ───────────────────────


class DepartmentBase(CamelModel):
    name: str = Field(min_length=1, max_length=120)
    color: str = Field(default="#2563EB", pattern=r"^#[0-9a-fA-F]{6}$")
    lead_id: str | None = None


class DepartmentCreate(DepartmentBase):
    pass


class DepartmentUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    lead_id: str | None = None


class DepartmentSchema(CamelModel):
    id: str
    name: str
    color: str
    lead_id: str | None
    rules: DepartmentRulesSchema
    created_at: datetime
    updated_at: datetime


# ─────────────────────── Tribes ───────────────────────


class TribeCreate(CamelModel):
    name: str = Field(min_length=1, max_length=120)
    department_id: str
    lead_id: str | None = None


class TribeUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    department_id: str | None = None
    lead_id: str | None = None


class TribeSchema(CamelModel):
    id: str
    name: str
    department_id: str
    lead_id: str | None
    created_at: datetime
    updated_at: datetime


# ─────────────────────── People ───────────────────────


class PersonCreate(CamelModel):
    name: str = Field(min_length=1, max_length=160)
    email: str | None = Field(default=None, max_length=200)
    title: str | None = Field(default=None, max_length=120)
    tribe_id: str
    level: int = Field(ge=1, le=5)
    location: str = Field(min_length=1, max_length=120)
    skills: list[str] = Field(default_factory=list)
    is_mentor: bool = False
    is_reviewer: bool = False


class PersonUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    email: str | None = Field(default=None, max_length=200)
    title: str | None = Field(default=None, max_length=120)
    tribe_id: str | None = None
    level: int | None = Field(default=None, ge=1, le=5)
    location: str | None = Field(default=None, min_length=1, max_length=120)
    skills: list[str] | None = None
    is_mentor: bool | None = None
    is_reviewer: bool | None = None


class PersonSchema(CamelModel):
    id: str
    name: str
    email: str | None
    title: str | None
    tribe_id: str
    level: int
    location: str
    skills: list[str]
    is_mentor: bool
    is_reviewer: bool
    mentor_id: str | None
    reviewer_id: str | None
    created_at: datetime
    updated_at: datetime


class AssignmentRequest(CamelModel):
    role: Role
    target_id: str | None = None


class AssignmentResponse(CamelModel):
    person: PersonSchema
    role: Role
    target_id: str | None
    score: int | None = None


class ToggleRoleRequest(CamelModel):
    role: Role


# ─────────────────────── Activity ───────────────────────


class ActivitySchema(CamelModel):
    id: str
    tone: ActivityTone
    category: str
    text: str
    entity_type: str | None
    entity_id: str | None
    created_at: datetime


class ActivityListResponse(CamelModel):
    items: list[ActivitySchema]
    total: int
    limit: int
    offset: int


# ─────────────────────── Proposals & Scoring ───────────────────────


class ScorePartsSchema(CamelModel):
    skill: float
    location: float
    level: float
    capacity: float


class ScoredCandidateSchema(CamelModel):
    person: PersonSchema
    score: int
    parts: ScorePartsSchema
    reasons: list[str]
    relaxed: list[str]
    load: int
    max: int


class ProposalResponse(CamelModel):
    person_id: str
    role: Role
    department_id: str
    department_name: str
    rule_summary: str
    relaxed_all: bool
    top: list[ScoredCandidateSchema]
    results: list[ScoredCandidateSchema]
    search_results: list[ScoredCandidateSchema] | None = None


class SimulateRuleItem(CamelModel):
    id: str | None = None
    enabled: bool = True
    metric: RuleMetric


class SimulateRequest(CamelModel):
    person_id: str
    role: Role
    override_rules: list[SimulateRuleItem] | None = None


class AutoMatchPreviewRequest(CamelModel):
    department_id: str | None = None
    role: Literal["mentor", "reviewer", "both"] = "both"


class AutoMatchItemSchema(CamelModel):
    person: PersonSchema
    role: Role
    proposed: PersonSchema
    score: int
    reasons: list[str]
    relaxed: list[str]
    current_load: int
    max_capacity: int


class AutoMatchPreviewResponse(CamelModel):
    items: list[AutoMatchItemSchema]
    unmatched_count: int


class AutoMatchAssignment(CamelModel):
    person_id: str
    role: Role
    target_id: str


class AutoMatchApplyRequest(CamelModel):
    assignments: list[AutoMatchAssignment]


class AutoMatchApplyResponse(CamelModel):
    applied_count: int


# ─────────────────────── Snapshot & Health ───────────────────────


class CoverageSchema(CamelModel):
    pct: int
    covered: int
    eligible: int


class SummarySchema(CamelModel):
    total_people: int
    total_departments: int
    total_tribes: int
    active_mentors: int
    active_reviewers: int
    mentor_coverage: CoverageSchema
    reviewer_coverage: CoverageSchema
    open_assignments: int
    mentor_gaps: int
    reviewer_gaps: int
    avg_mentor_load: float


class SnapshotResponse(CamelModel):
    departments: list[DepartmentSchema]
    tribes: list[TribeSchema]
    people: list[PersonSchema]
    activity: list[ActivitySchema]
    summary: SummarySchema


class HealthResponse(CamelModel):
    status: str
    database: str


# ─────────────────────── Hybrid AI (Google ADK) ───────────────────────


class AIStatusResponse(CamelModel):
    enabled: bool
    provider: str
    model: str
    base_url: str | None = None
    configured: bool
    reachable: bool
    model_ready: bool
    available_models: list[str] = Field(default_factory=list)
    missing_fields: list[str] = Field(default_factory=list)
    detail: str


class AIAdviceRequest(CamelModel):
    role: Role = "mentor"
    context_note: str | None = Field(default=None, max_length=500)


class SemanticInsightSchema(CamelModel):
    candidate_id: str
    candidate_name: str
    adjacent_skills: list[str] = Field(default_factory=list)
    note: str


class AIAdviceResponse(CamelModel):
    person_id: str
    role: Role
    mode: Literal["hybrid_adk", "deterministic_fallback"]
    provider: str
    model: str
    latency_ms: int
    recommended_candidate_id: str | None = None
    recommended_candidate_name: str | None = None
    headline: str
    rationale: str
    semantic_insights: list[SemanticInsightSchema] = Field(default_factory=list)
    tradeoffs: list[str] = Field(default_factory=list)
    rule_summary: str
    relaxed_all: bool


class CopilotMessageSchema(CamelModel):
    role: Literal["user", "assistant"]
    content: str


class AICopilotRequest(CamelModel):
    message: str = Field(min_length=1, max_length=1200)
    history: list[CopilotMessageSchema] = Field(default_factory=list)
    department_id: str | None = None


class ProposedAssignmentSchema(CamelModel):
    person_id: str
    person_name: str
    role: Role
    target_id: str
    target_name: str
    current_holder_name: str | None = None
    score: int
    reason: str


class AICopilotResponse(CamelModel):
    mode: Literal["hybrid_adk", "deterministic_fallback"]
    provider: str
    model: str
    latency_ms: int
    reply: str
    tools_used: list[str] = Field(default_factory=list)
    proposed_assignments: list[ProposedAssignmentSchema] = Field(default_factory=list)

