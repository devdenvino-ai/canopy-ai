from __future__ import annotations

import contextvars
from typing import Any

from sqlalchemy.orm import Session

from app.services.repo import load_org_context
from app.services.scoring import (
    build_load_map,
    compute_coverage,
    max_assigns_of,
    person_issues,
    propose_candidates,
    rule_summary,
)

_current_db: contextvars.ContextVar[Session | None] = contextvars.ContextVar("canopy_ai_db", default=None)
_used_tools: contextvars.ContextVar[list[str] | None] = contextvars.ContextVar("canopy_ai_used_tools", default=None)


def bind_tool_context(db: Session, used_tools: list[str]) -> tuple[contextvars.Token[Session | None], contextvars.Token[list[str] | None]]:
    return _current_db.set(db), _used_tools.set(used_tools)


def reset_tool_context(tokens: tuple[contextvars.Token[Session | None], contextvars.Token[list[str] | None]]) -> None:
    db_token, tools_token = tokens
    _current_db.reset(db_token)
    _used_tools.reset(tools_token)


def _record_tool(name: str) -> Session:
    used = _used_tools.get()
    if used is not None and name not in used:
        used.append(name)
    db = _current_db.get()
    if db is None:
        raise RuntimeError("No active database session bound for AI tool execution.")
    return db


def _find_department(departments: list[Any], query: str) -> Any | None:
    needle = query.strip().lower()
    if not needle:
        return None
    for d in departments:
        if d.id.lower() == needle or d.name.lower() == needle:
            return d
    for d in departments:
        if needle in d.name.lower() or needle in d.id.lower():
            return d
    return None


def _find_person(people: list[Any], query: str) -> Any | None:
    needle = query.strip().lower()
    if not needle:
        return None
    for p in people:
        if p.id.lower() == needle or p.name.lower() == needle:
            return p
    for p in people:
        if needle in p.name.lower():
            return p
    return None


def get_organization_summary() -> dict[str, Any]:
    """Return organization totals, coverage metrics, open gaps, and department breakdown."""
    db = _record_tool("get_organization_summary")
    departments, tribes, people, _, _ = load_org_context(db)

    cov_m = compute_coverage(people, tribes, "mentor")
    cov_r = compute_coverage(people, tribes, "reviewer")
    dept_breakdown: list[dict[str, Any]] = []
    for d in departments:
        t_ids = {t.id for t in tribes if t.department_id == d.id}
        d_people = [p for p in people if p.tribe_id in t_ids]
        d_cov_m = compute_coverage(people, tribes, "mentor", d.id)
        d_cov_r = compute_coverage(people, tribes, "reviewer", d.id)
        open_gaps = sum(1 for p in d_people if person_issues(p))
        dept_breakdown.append(
            {
                "id": d.id,
                "name": d.name,
                "peopleCount": len(d_people),
                "mentorCoveragePct": d_cov_m["pct"],
                "reviewerCoveragePct": d_cov_r["pct"],
                "openGaps": open_gaps,
                "mentorGaps": sum(1 for p in d_people if "mentor" in person_issues(p)),
                "reviewerGaps": sum(1 for p in d_people if "reviewer" in person_issues(p)),
            }
        )

    dept_breakdown.sort(key=lambda x: (-x["openGaps"], x["mentorCoveragePct"]))
    return {
        "totalPeople": len(people),
        "totalDepartments": len(departments),
        "totalTribes": len(tribes),
        "activeMentors": sum(1 for p in people if p.is_mentor),
        "activeReviewers": sum(1 for p in people if p.is_reviewer),
        "mentorCoveragePct": cov_m["pct"],
        "reviewerCoveragePct": cov_r["pct"],
        "openAssignments": sum(1 for p in people if person_issues(p)),
        "departments": dept_breakdown,
    }


def get_department_details(department_query: str) -> dict[str, Any]:
    """Inspect a department's tribes, policy rule summaries, overloaded holders, and open-gap members."""
    db = _record_tool("get_department_details")
    departments, tribes, people, _, rules_by_dept = load_org_context(db)
    dept = _find_department(departments, department_query)
    if dept is None:
        return {"error": f"Department '{department_query}' not found.", "available": [d.name for d in departments]}

    dept_tribes = [t for t in tribes if t.department_id == dept.id]
    tribe_ids = {t.id for t in dept_tribes}
    dept_people = [p for p in people if p.tribe_id in tribe_ids]
    mentor_loads = build_load_map(people, "mentor")
    reviewer_loads = build_load_map(people, "reviewer")
    m_cap = max_assigns_of(rules_by_dept[dept.id]["mentor"], "mentor")
    r_cap = max_assigns_of(rules_by_dept[dept.id]["reviewer"], "reviewer")

    overloaded = []
    for p in dept_people:
        if p.is_mentor and mentor_loads.get(p.id, 0) >= m_cap:
            overloaded.append({"id": p.id, "name": p.name, "role": "mentor", "load": mentor_loads[p.id], "cap": m_cap})
        if p.is_reviewer and reviewer_loads.get(p.id, 0) >= r_cap:
            overloaded.append({"id": p.id, "name": p.name, "role": "reviewer", "load": reviewer_loads[p.id], "cap": r_cap})

    open_members = [
        {
            "id": p.id,
            "name": p.name,
            "level": p.level,
            "location": p.location,
            "skills": list(p.skills or []),
            "needs": person_issues(p),
        }
        for p in dept_people
        if person_issues(p)
    ]

    return {
        "id": dept.id,
        "name": dept.name,
        "tribes": [{"id": t.id, "name": t.name} for t in dept_tribes],
        "mentorRuleSummary": rule_summary(rules_by_dept[dept.id]["mentor"], "mentor"),
        "reviewerRuleSummary": rule_summary(rules_by_dept[dept.id]["reviewer"], "reviewer"),
        "overloadedHolders": overloaded,
        "openGapMembers": open_members,
    }


def get_candidate_rankings(person_query: str, role: str = "mentor") -> dict[str, Any]:
    """Run deterministic policy scoring to rank mentor or reviewer candidates for a specific member."""
    db = _record_tool("get_candidate_rankings")
    norm_role = "reviewer" if role.strip().lower() == "reviewer" else "mentor"
    departments, tribes, people, _, rules_by_dept = load_org_context(db)
    member = _find_person(people, person_query)
    if member is None:
        return {"error": f"Member '{person_query}' not found."}

    tribe_map = {t.id: t for t in tribes}
    dept_map = {d.id: d for d in departments}
    proposal = propose_candidates(people, tribes, departments, rules_by_dept, member, norm_role)

    return {
        "member": {
            "id": member.id,
            "name": member.name,
            "level": member.level,
            "location": member.location,
            "skills": list(member.skills or []),
            "department": dept_map[tribe_map[member.tribe_id].department_id].name,
            "tribe": tribe_map[member.tribe_id].name,
            "currentMentorId": member.mentor_id,
            "currentReviewerId": member.reviewer_id,
        },
        "role": norm_role,
        "ruleSummary": proposal["rule_summary"],
        "relaxedAll": proposal["relaxed_all"],
        "topCandidates": [
            {
                "id": c["person"].id,
                "name": c["person"].name,
                "level": c["person"].level,
                "location": c["person"].location,
                "department": dept_map[tribe_map[c["person"].tribe_id].department_id].name,
                "skills": list(c["person"].skills or []),
                "score": c["score"],
                "parts": c["parts"],
                "reasons": c["reasons"],
                "relaxed": c["relaxed"],
                "load": c["load"],
                "max": c["max"],
            }
            for c in proposal["top"]
        ],
    }


def find_people(query: str) -> dict[str, Any]:
    """Search organization members by name, skill, city, tribe, or department (returns up to 10 results)."""
    db = _record_tool("find_people")
    needle = query.strip().lower()
    departments, tribes, people, _, _ = load_org_context(db)
    tribe_map = {t.id: t for t in tribes}
    dept_map = {d.id: d for d in departments}
    mentor_loads = build_load_map(people, "mentor")
    reviewer_loads = build_load_map(people, "reviewer")

    matches = []
    for p in people:
        t = tribe_map[p.tribe_id]
        d = dept_map[t.department_id]
        hay = [p.name, p.location, t.name, d.name, *(p.skills or [])]
        if needle and not any(needle in s.lower() for s in hay):
            continue
        matches.append(
            {
                "id": p.id,
                "name": p.name,
                "level": p.level,
                "location": p.location,
                "tribe": t.name,
                "department": d.name,
                "skills": list(p.skills or []),
                "isMentor": p.is_mentor,
                "isReviewer": p.is_reviewer,
                "mentorId": p.mentor_id,
                "reviewerId": p.reviewer_id,
                "mentorLoad": mentor_loads.get(p.id, 0),
                "reviewerLoad": reviewer_loads.get(p.id, 0),
            }
        )
        if len(matches) >= 10:
            break

    return {"count": len(matches), "people": matches}


def get_rebalance_opportunities(department_query: str = "", role: str = "mentor") -> dict[str, Any]:
    """Find overloaded role holders, their assigned members, open gaps, and under-capacity holders."""
    db = _record_tool("get_rebalance_opportunities")
    norm_role = "reviewer" if role.strip().lower() == "reviewer" else "mentor"
    departments, tribes, people, _, rules_by_dept = load_org_context(db)
    tribe_map = {t.id: t for t in tribes}
    dept_map = {d.id: d for d in departments}

    target_dept = _find_department(departments, department_query) if department_query.strip() else None
    if department_query.strip() and target_dept is None:
        return {"error": f"Department '{department_query}' not found.", "available": [d.name for d in departments]}

    loads = build_load_map(people, norm_role)
    scoped_people = (
        [p for p in people if tribe_map[p.tribe_id].department_id == target_dept.id]
        if target_dept
        else people
    )

    overloaded = []
    under_capacity = []
    for p in scoped_people:
        is_holder = p.is_mentor if norm_role == "mentor" else p.is_reviewer
        if not is_holder:
            continue
        dept_id = tribe_map[p.tribe_id].department_id
        cap = max_assigns_of(rules_by_dept[dept_id][norm_role], norm_role)
        load = loads.get(p.id, 0)
        entry = {
            "id": p.id,
            "name": p.name,
            "department": dept_map[dept_id].name,
            "level": p.level,
            "location": p.location,
            "skills": list(p.skills or []),
            "load": load,
            "cap": cap,
        }
        if load >= cap:
            assigned = [
                {"id": m.id, "name": m.name, "level": m.level, "skills": list(m.skills or [])}
                for m in people
                if (m.mentor_id if norm_role == "mentor" else m.reviewer_id) == p.id
            ]
            entry["assignedMembers"] = assigned
            overloaded.append(entry)
        else:
            under_capacity.append(entry)

    open_gaps = [
        {
            "id": p.id,
            "name": p.name,
            "department": dept_map[tribe_map[p.tribe_id].department_id].name,
            "level": p.level,
            "location": p.location,
            "skills": list(p.skills or []),
        }
        for p in scoped_people
        if norm_role in person_issues(p)
    ]

    under_capacity.sort(key=lambda x: (x["load"], -x["level"]))
    overloaded.sort(key=lambda x: -(x["load"] - x["cap"]))
    return {
        "department": target_dept.name if target_dept else "All departments",
        "role": norm_role,
        "overloadedHolders": overloaded,
        "underCapacityHolders": under_capacity[:10],
        "openGaps": open_gaps[:12],
    }
