from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.db.models import Department, DepartmentRule, Person, Tribe

RELAX_ORDER: tuple[str, ...] = (
    "min-shared-skills",
    "min-level-gap",
    "same-department",
    "max-assigns",
)

RELAX_LABELS: dict[str, str] = {
    "min-shared-skills": "skill floor waived",
    "min-level-gap": "level gap waived",
    "same-department": "same-dept waived",
    "max-assigns": "capacity cap waived",
}


@dataclass(frozen=True)
class RuleData:
    id: str
    enabled: bool
    rule_type: str
    factor: str | None = None
    int_value: int | None = None

    def to_metric_dict(self) -> dict[str, Any]:
        if self.rule_type == "score":
            return {"type": "score", "factor": self.factor, "weight": self.int_value or 0}
        if self.rule_type == "min-level-gap":
            return {"type": "min-level-gap", "gap": self.int_value or 0}
        if self.rule_type == "same-department":
            return {"type": "same-department"}
        if self.rule_type == "max-assigns":
            return {"type": "max-assigns", "max": self.int_value or 1}
        if self.rule_type == "min-shared-skills":
            return {"type": "min-shared-skills", "min": self.int_value or 1}
        raise ValueError(f"Unsupported rule_type: {self.rule_type}")


def orm_rule_to_data(rule: DepartmentRule) -> RuleData:
    return RuleData(
        id=rule.id,
        enabled=rule.enabled,
        rule_type=rule.rule_type,
        factor=rule.factor,
        int_value=rule.int_value,
    )


def person_needs_mentor(person: Person) -> bool:
    """Level 5 members are self-sufficient — a mentor is optional."""
    return person.level < 5


def person_issues(person: Person) -> list[str]:
    issues: list[str] = []
    if person_needs_mentor(person) and not person.mentor_id:
        issues.append("mentor")
    if not person.reviewer_id:
        issues.append("reviewer")
    return issues


def compute_coverage(
    people: list[Person],
    tribes: list[Tribe],
    role: str,
    dept_id: str | None = None,
) -> dict[str, int]:
    pool = people
    if dept_id is not None:
        tribe_ids = {t.id for t in tribes if t.department_id == dept_id}
        pool = [p for p in people if p.tribe_id in tribe_ids]

    eligible = 0
    covered = 0
    for p in pool:
        if role == "mentor":
            if not person_needs_mentor(p):
                continue
            eligible += 1
            if p.mentor_id:
                covered += 1
        else:
            eligible += 1
            if p.reviewer_id:
                covered += 1

    pct = 100 if eligible == 0 else round((covered / eligible) * 100)
    return {"pct": pct, "covered": covered, "eligible": eligible}


def active_rules(items: list[RuleData]) -> list[RuleData]:
    return [i for i in items if i.enabled]


def weight_of(items: list[RuleData], factor: str) -> int:
    return sum(
        (i.int_value or 0)
        for i in active_rules(items)
        if i.rule_type == "score" and i.factor == factor
    )


def min_gap_of(items: list[RuleData], role: str) -> int:
    gaps = [i.int_value or 0 for i in active_rules(items) if i.rule_type == "min-level-gap"]
    if gaps:
        return max(gaps)
    return 1 if role == "mentor" else 0


def same_dept_of(items: list[RuleData]) -> bool:
    return any(i.rule_type == "same-department" for i in active_rules(items))


def max_assigns_of(items: list[RuleData], role: str) -> int:
    caps = [i.int_value for i in active_rules(items) if i.rule_type == "max-assigns" and i.int_value is not None]
    if caps:
        return min(caps)
    return 4 if role == "mentor" else 8


def min_shared_of(items: list[RuleData]) -> int:
    mins = [i.int_value or 0 for i in active_rules(items) if i.rule_type == "min-shared-skills"]
    return max(mins) if mins else 0


def rule_summary(items: list[RuleData], role: str) -> str:
    on = active_rules(items)
    if not on:
        return "no rules active — everyone eligible scores equally"

    w_skill = weight_of(items, "skill")
    w_loc = weight_of(items, "location")
    w_lvl = weight_of(items, "level")
    w_cap = weight_of(items, "capacity")
    w_sum = w_skill + w_loc + w_lvl + w_cap

    def share(val: int) -> int:
        return round((val / w_sum) * 100) if w_sum > 0 else 0

    parts: list[str] = []
    if w_skill > 0:
        parts.append(f"skills {share(w_skill)}%")
    if w_loc > 0:
        parts.append(f"location {share(w_loc)}%")
    if w_lvl > 0:
        parts.append(f"level {share(w_lvl)}%")
    if w_cap > 0:
        parts.append(f"capacity {share(w_cap)}%")
    if same_dept_of(items):
        parts.append("same dept")
    if any(i.rule_type == "min-level-gap" for i in on):
        parts.append(f"gap +{min_gap_of(items, role)}")
    if any(i.rule_type == "max-assigns" for i in on):
        parts.append(f"cap {max_assigns_of(items, role)}")
    if any(i.rule_type == "min-shared-skills" for i in on):
        parts.append(f"≥{min_shared_of(items)} shared skill")
    return " · ".join(parts)


def shared_skills_count(member: Person, candidate: Person) -> int:
    cand_set = set(candidate.skills or [])
    return sum(1 for skill in (member.skills or []) if skill in cand_set)


def build_load_map(people: list[Person], role: str) -> dict[str, int]:
    loads: dict[str, int] = {}
    for p in people:
        holder_id = p.mentor_id if role == "mentor" else p.reviewer_id
        if holder_id:
            loads[holder_id] = loads.get(holder_id, 0) + 1
    return loads


def score_candidate(
    member: Person,
    candidate: Person,
    role: str,
    items: list[RuleData],
    load: int,
) -> dict[str, Any]:
    w_skill = weight_of(items, "skill")
    w_loc = weight_of(items, "location")
    w_lvl = weight_of(items, "level")
    w_cap = weight_of(items, "capacity")
    w_sum = w_skill + w_loc + w_lvl + w_cap

    min_gap = min_gap_of(items, role)
    max_a = max_assigns_of(items, role)

    member_skills = member.skills or []
    shared = shared_skills_count(member, candidate)
    f_skill = (shared / len(member_skills)) if member_skills else 0.0
    f_loc = 1.0 if member.location == candidate.location else 0.0
    gap = candidate.level - member.level
    if gap < 0:
        f_lvl = 0.0
    elif gap == min_gap:
        f_lvl = 1.0
    else:
        f_lvl = max(0.55, 1.0 - (gap - min_gap) * 0.18)
    f_cap = max(0.0, 1.0 - load / max_a)

    raw = (f_skill * w_skill + f_loc * w_loc + f_lvl * w_lvl + f_cap * w_cap) / (w_sum or 1)

    reasons: list[str] = [
        f"{shared}/{len(member_skills)} shared skills" if shared > 0 else "no shared skills",
        "same city" if f_loc == 1.0 else candidate.location,
        f"+{gap} level{'s' if gap > 1 else ''}" if gap > 0 else "peer level",
        f"{load}/{max_a} load",
    ]

    return {
        "score": round(raw * 100),
        "parts": {
            "skill": round(f_skill, 4),
            "location": round(f_loc, 4),
            "level": round(f_lvl, 4),
            "capacity": round(f_cap, 4),
        },
        "reasons": reasons,
        "load": load,
        "max": max_a,
    }


def propose_candidates(
    people: list[Person],
    tribes: list[Tribe],
    departments: list[Department],
    rules_by_dept: dict[str, dict[str, list[RuleData]]],
    member: Person,
    role: str,
    override_rules: list[RuleData] | None = None,
    load_override: dict[str, int] | None = None,
) -> dict[str, Any]:
    tribe_map = {t.id: t for t in tribes}
    dept_map = {d.id: d for d in departments}

    member_tribe = tribe_map[member.tribe_id]
    member_dept = dept_map[member_tribe.department_id]
    items = override_rules if override_rules is not None else rules_by_dept.get(member_dept.id, {}).get(role, [])
    on = active_rules(items)

    same_dept = same_dept_of(items)
    min_gap = min_gap_of(items, role)
    max_a = max_assigns_of(items, role)
    min_shared = min_shared_of(items)

    gates: list[str] = []
    if any(i.rule_type == "min-shared-skills" for i in on):
        gates.append("min-shared-skills")
    if any(i.rule_type == "min-level-gap" for i in on):
        gates.append("min-level-gap")
    if same_dept:
        gates.append("same-department")
    if any(i.rule_type == "max-assigns" for i in on):
        gates.append("max-assigns")

    loads = load_override if load_override is not None else build_load_map(people, role)
    pool = [
        c
        for c in people
        if c.id != member.id and (c.is_mentor if role == "mentor" else c.is_reviewer)
    ]

    relaxed: set[str] = set()

    def rank() -> list[dict[str, Any]]:
        ranked: list[dict[str, Any]] = []
        for c in pool:
            c_dept_id = tribe_map[c.tribe_id].department_id
            c_load = loads.get(c.id, 0)
            if "same-department" not in relaxed and same_dept and c_dept_id != member_dept.id:
                continue
            if "min-level-gap" not in relaxed and c.level < member.level + min_gap:
                continue
            if "max-assigns" not in relaxed and c_load >= max_a:
                continue
            if "min-shared-skills" not in relaxed and shared_skills_count(member, c) < min_shared:
                continue
            scored = score_candidate(member, c, role, items, c_load)
            ranked.append(
                {
                    "person": c,
                    "score": scored["score"],
                    "parts": scored["parts"],
                    "reasons": scored["reasons"],
                    "relaxed": [RELAX_LABELS[k] for k in RELAX_ORDER if k in relaxed],
                    "load": c_load,
                    "max": max_a,
                }
            )
        ranked.sort(key=lambda r: (-r["score"], r["load"], r["person"].name))
        return ranked

    results = rank()
    was_empty_at_start = len(results) == 0
    for key in RELAX_ORDER:
        if results:
            break
        if key not in gates:
            continue
        relaxed.add(key)
        results = rank()

    return {
        "person_id": member.id,
        "role": role,
        "department_id": member_dept.id,
        "department_name": member_dept.name,
        "rule_summary": rule_summary(items, role),
        "relaxed_all": was_empty_at_start and len(relaxed) > 0,
        "top": results[:6],
        "results": results,
    }


def search_candidates(
    people: list[Person],
    tribes: list[Tribe],
    departments: list[Department],
    rules_by_dept: dict[str, dict[str, list[RuleData]]],
    member: Person,
    role: str,
    query: str,
) -> list[dict[str, Any]]:
    needle = query.strip().lower()
    if not needle:
        return []

    tribe_map = {t.id: t for t in tribes}
    dept_map = {d.id: d for d in departments}
    member_dept_id = tribe_map[member.tribe_id].department_id
    items = rules_by_dept.get(member_dept_id, {}).get(role, [])
    loads = build_load_map(people, role)

    matches: list[dict[str, Any]] = []
    for c in people:
        if c.id == member.id:
            continue
        if role == "mentor" and not c.is_mentor:
            continue
        if role == "reviewer" and not c.is_reviewer:
            continue
        c_tribe = tribe_map[c.tribe_id]
        c_dept = dept_map[c_tribe.department_id]
        haystack = [c.name, c.location, c_dept.name, c_tribe.name, *(c.skills or [])]
        if not any(needle in s.lower() for s in haystack):
            continue
        c_load = loads.get(c.id, 0)
        scored = score_candidate(member, c, role, items, c_load)
        matches.append(
            {
                "person": c,
                "score": scored["score"],
                "parts": scored["parts"],
                "reasons": scored["reasons"],
                "relaxed": [],
                "load": c_load,
                "max": scored["max"],
            }
        )

    matches.sort(key=lambda r: (-r["score"], r["load"], r["person"].name))
    return matches[:12]


def plan_auto_matches(
    people: list[Person],
    tribes: list[Tribe],
    departments: list[Department],
    rules_by_dept: dict[str, dict[str, list[RuleData]]],
    department_id: str | None = None,
    role_scope: str = "both",
) -> tuple[list[dict[str, Any]], int]:
    """Compute a capacity-aware batch match plan for open mentor/reviewer gaps."""
    tribe_map = {t.id: t for t in tribes}
    roles_to_fill = ["mentor", "reviewer"] if role_scope == "both" else [role_scope]

    loads: dict[str, dict[str, int]] = {
        "mentor": build_load_map(people, "mentor"),
        "reviewer": build_load_map(people, "reviewer"),
    }

    open_people = [
        p
        for p in people
        if (department_id is None or tribe_map[p.tribe_id].department_id == department_id)
        and any(r in roles_to_fill for r in person_issues(p))
    ]
    open_people.sort(key=lambda p: (-len(person_issues(p)), p.level, p.name))

    planned: list[dict[str, Any]] = []
    unmatched = 0

    for member in open_people:
        issues = [r for r in person_issues(member) if r in roles_to_fill]
        for role in issues:
            proposal = propose_candidates(
                people=people,
                tribes=tribes,
                departments=departments,
                rules_by_dept=rules_by_dept,
                member=member,
                role=role,
                load_override=loads[role],
            )
            if not proposal["results"]:
                unmatched += 1
                continue
            winner = proposal["results"][0]
            holder: Person = winner["person"]
            current_load = loads[role].get(holder.id, 0)
            loads[role][holder.id] = current_load + 1
            planned.append(
                {
                    "person": member,
                    "role": role,
                    "proposed": holder,
                    "score": winner["score"],
                    "reasons": winner["reasons"],
                    "relaxed": winner["relaxed"],
                    "current_load": current_load,
                    "max_capacity": winner["max"],
                }
            )

    return planned, unmatched
