from __future__ import annotations

import asyncio
import json
import re
import time
import uuid
from typing import Any

from fastapi_otel_common.logging.logger import get_logger
from google.adk.agents import LlmAgent
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types
from sqlalchemy.orm import Session

from app.ai.providers import build_adk_model, resolve_provider_spec
from app.ai.tools import (
    bind_tool_context,
    find_people,
    get_candidate_rankings,
    get_department_details,
    get_organization_summary,
    get_rebalance_opportunities,
    reset_tool_context,
)
from app.config import settings
from app.services.repo import load_org_context
from app.services.scoring import (
    build_load_map,
    compute_coverage,
    person_issues,
    propose_candidates,
    score_candidate,
)

logger = get_logger(__name__)

_APP_NAME = "canopy_ai"


def _extract_json_object(raw_text: str) -> dict[str, Any] | None:
    text = raw_text.strip()
    if not text:
        return None
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL | re.IGNORECASE)
    if fenced:
        try:
            parsed = json.loads(fenced.group(1))
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(text[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    return None


def _extract_plan_block(raw_text: str) -> tuple[str, list[dict[str, Any]]]:
    pattern = re.compile(r"```canopy-plan\s*(\[.*?\])\s*```", flags=re.DOTALL | re.IGNORECASE)
    match = pattern.search(raw_text)
    if not match:
        return raw_text.strip(), []
    plan_items: list[dict[str, Any]] = []
    try:
        parsed = json.loads(match.group(1))
        if isinstance(parsed, list):
            plan_items = [item for item in parsed if isinstance(item, dict)]
    except json.JSONDecodeError:
        plan_items = []
    clean_text = pattern.sub("", raw_text).strip()
    return clean_text, plan_items


async def _run_adk_agent(agent: LlmAgent, prompt: str, session_id: str, timeout_seconds: int) -> str:
    session_service = InMemorySessionService()
    await session_service.create_session(
        app_name=_APP_NAME,
        user_id="canopy-lead",
        session_id=session_id,
    )
    runner = Runner(
        agent=agent,
        app_name=_APP_NAME,
        session_service=session_service,
    )
    user_message = types.Content(role="user", parts=[types.Part.from_text(text=prompt)])

    final_chunks: list[str] = []

    async def _collect() -> str:
        async for event in runner.run_async(
            user_id="canopy-lead",
            session_id=session_id,
            new_message=user_message,
        ):
            if event.content and event.content.parts:
                text_parts = [p.text for p in event.content.parts if getattr(p, "text", None)]
                if text_parts:
                    combined = "".join(text_parts).strip()
                    if event.is_final_response() and combined:
                        return combined
                    if combined:
                        final_chunks.append(combined)
        return final_chunks[-1] if final_chunks else ""

    return await asyncio.wait_for(_collect(), timeout=timeout_seconds)


def _deterministic_advice_fallback(
    member: Any,
    role: str,
    proposal: dict[str, Any],
    provider: str,
    model: str,
    latency_ms: int,
    fallback_reason: str | None = None,
) -> dict[str, Any]:
    top = proposal["top"]
    if not top:
        return {
            "personId": member.id,
            "role": role,
            "mode": "deterministic_fallback",
            "provider": provider,
            "model": model,
            "latencyMs": latency_ms,
            "recommendedCandidateId": None,
            "recommendedCandidateName": None,
            "headline": f"No active {role} candidates available",
            "rationale": (
                f"Activate senior {role}s in Mentors & Reviewers to generate policy-backed recommendations "
                f"for {member.name}."
            ),
            "semanticInsights": [],
            "tradeoffs": [fallback_reason] if fallback_reason else [],
            "ruleSummary": proposal["rule_summary"],
            "relaxedAll": proposal["relaxed_all"],
        }

    winner = top[0]
    w_person = winner["person"]
    tradeoffs: list[str] = []
    if winner["relaxed"]:
        tradeoffs.append(f"Constraints relaxed: {', '.join(winner['relaxed'])}.")
    if w_person.location != member.location:
        tradeoffs.append(f"Cross-city pairing ({member.location} ↔ {w_person.location}).")
    if fallback_reason:
        tradeoffs.append(f"Deterministic mode ({fallback_reason}).")

    insights = [
        {
            "candidateId": c["person"].id,
            "candidateName": c["person"].name,
            "adjacentSkills": [s for s in (c["person"].skills or []) if s not in (member.skills or [])][:3],
            "note": f"Score {c['score']} · {', '.join(c['reasons'][:3])}.",
        }
        for c in top[:3]
    ]

    return {
        "personId": member.id,
        "role": role,
        "mode": "deterministic_fallback",
        "provider": provider,
        "model": model,
        "latencyMs": latency_ms,
        "recommendedCandidateId": w_person.id,
        "recommendedCandidateName": w_person.name,
        "headline": f"Top policy match: {w_person.name} (score {winner['score']})",
        "rationale": (
            f"Under {proposal['department_name']} rules ({proposal['rule_summary']}), "
            f"{w_person.name} ranks #1 with {', '.join(winner['reasons'])}."
        ),
        "semanticInsights": insights,
        "tradeoffs": tradeoffs,
        "ruleSummary": proposal["rule_summary"],
        "relaxedAll": proposal["relaxed_all"],
    }


async def advise_for_person(
    db: Session,
    person_id: str,
    role: str,
    context_note: str | None = None,
) -> dict[str, Any]:
    start = time.perf_counter()
    spec = resolve_provider_spec(settings)
    departments, tribes, people, _, rules_by_dept = load_org_context(db)
    member = next((p for p in people if p.id == person_id), None)
    if member is None:
        raise ValueError(f"Person '{person_id}' not found.")

    proposal = propose_candidates(people, tribes, departments, rules_by_dept, member, role)
    top = proposal["top"]

    if not settings.llm_enabled or not spec.configured or not top:
        reason = (
            "LLM disabled"
            if not settings.llm_enabled
            else f"Missing config: {', '.join(spec.missing_fields)}"
            if not spec.configured
            else None
        )
        return _deterministic_advice_fallback(
            member, role, proposal, spec.provider, spec.display_model, int((time.perf_counter() - start) * 1000), reason
        )

    tribe_map = {t.id: t for t in tribes}
    dept_map = {d.id: d for d in departments}
    member_tribe = tribe_map[member.tribe_id]
    member_dept = dept_map[member_tribe.department_id]

    candidate_lines = []
    valid_ids: dict[str, str] = {}
    for c in top:
        cp = c["person"]
        valid_ids[cp.id] = cp.name
        c_dept = dept_map[tribe_map[cp.tribe_id].department_id].name
        candidate_lines.append(
            f"- id={cp.id} | name={cp.name} | L{cp.level} | {c_dept} | city={cp.location} "
            f"| skills={', '.join(cp.skills or [])} | score={c['score']} | load={c['load']}/{c['max']} "
            f"| reasons={', '.join(c['reasons'])} | relaxed={', '.join(c['relaxed']) or 'none'}"
        )

    prompt = (
        f"Member needing a {role}:\n"
        f"- id={member.id} | name={member.name} | L{member.level} | {member_dept.name} / {member_tribe.name} "
        f"| city={member.location} | skills={', '.join(member.skills or [])}\n"
        f"Policy: {proposal['rule_summary']}\n"
        f"Constraints relaxed all: {proposal['relaxed_all']}\n"
        f"Lead context note: {context_note.strip() if context_note and context_note.strip() else 'None'}\n\n"
        f"Deterministic ranked candidates:\n" + "\n".join(candidate_lines) + "\n\n"
        "Respond ONLY with a valid JSON object using this exact schema:\n"
        "{\n"
        '  "recommendedCandidateId": "<one of the candidate ids above>",\n'
        '  "headline": "<concise recommendation title, max 12 words>",\n'
        '  "rationale": "<2-3 crisp sentences explaining semantic skill fit, timezone/location, seniority, and load>",\n'
        '  "semanticInsights": [\n'
        '    {"candidateId": "<id>", "candidateName": "<name>", "adjacentSkills": ["<skill>"], "note": "<1 short sentence>"}\n'
        "  ],\n"
        '  "tradeoffs": ["<concise tradeoff or risk>"]\n'
        "}"
    )

    try:
        model = build_adk_model(settings)
        agent = LlmAgent(
            name="canopy_match_advisor",
            model=model,
            instruction=(
                "You are Canopy's enterprise mentorship advisor. Always stay grounded in the provided candidate list. "
                "Never invent candidate IDs, skills, or loads. Highlight adjacent/transferable skills, timezone affinity "
                "(e.g. EU vs Americas vs APAC), and workload tradeoffs. Return strictly valid JSON with no extra prose."
            ),
        )
        raw = await _run_adk_agent(
            agent=agent,
            prompt=prompt,
            session_id=f"advise-{uuid.uuid4().hex[:10]}",
            timeout_seconds=settings.llm_timeout_seconds,
        )
        parsed = _extract_json_object(raw)
        if not parsed:
            raise ValueError("Model response did not contain valid JSON.")

        rec_id = str(parsed.get("recommendedCandidateId") or "").strip()
        if rec_id not in valid_ids:
            rec_id = top[0]["person"].id
        rec_name = valid_ids[rec_id]

        raw_insights = parsed.get("semanticInsights") or []
        insights = []
        for item in raw_insights[:4]:
            if not isinstance(item, dict):
                continue
            cid = str(item.get("candidateId") or "").strip()
            if cid not in valid_ids:
                continue
            adj = [str(s).strip() for s in (item.get("adjacentSkills") or []) if str(s).strip()][:5]
            insights.append(
                {
                    "candidateId": cid,
                    "candidateName": valid_ids[cid],
                    "adjacentSkills": adj,
                    "note": str(item.get("note") or "").strip(),
                }
            )

        tradeoffs = [str(t).strip() for t in (parsed.get("tradeoffs") or []) if str(t).strip()][:4]
        return {
            "personId": member.id,
            "role": role,
            "mode": "hybrid_adk",
            "provider": spec.provider,
            "model": spec.display_model,
            "latencyMs": int((time.perf_counter() - start) * 1000),
            "recommendedCandidateId": rec_id,
            "recommendedCandidateName": rec_name,
            "headline": str(parsed.get("headline") or f"Recommended {role}: {rec_name}").strip(),
            "rationale": str(parsed.get("rationale") or "").strip() or f"{rec_name} is the strongest overall match.",
            "semanticInsights": insights,
            "tradeoffs": tradeoffs,
            "ruleSummary": proposal["rule_summary"],
            "relaxedAll": proposal["relaxed_all"],
        }
    except Exception as exc:
        logger.warning(f"Hybrid ADK advisor falling back to deterministic mode: {exc}")
        return _deterministic_advice_fallback(
            member,
            role,
            proposal,
            spec.provider,
            spec.display_model,
            int((time.perf_counter() - start) * 1000),
            f"LLM unavailable: {type(exc).__name__}",
        )


def _validate_and_enrich_plan(
    db: Session,
    raw_items: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    if not raw_items:
        return []

    departments, tribes, people, _, rules_by_dept = load_org_context(db)
    people_map = {p.id: p for p in people}
    tribe_map = {t.id: t for t in tribes}
    mentor_loads = build_load_map(people, "mentor")
    reviewer_loads = build_load_map(people, "reviewer")

    validated: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for item in raw_items:
        person_id = str(item.get("personId") or "").strip()
        target_id = str(item.get("targetId") or "").strip()
        role = str(item.get("role") or "mentor").strip().lower()
        reason = str(item.get("reason") or "Proposed by Canopy AI Copilot").strip()

        if role not in {"mentor", "reviewer"}:
            continue
        if not person_id or not target_id or person_id == target_id:
            continue
        if (person_id, role) in seen:
            continue

        person = people_map.get(person_id)
        target = people_map.get(target_id)
        if person is None or target is None:
            continue
        if role == "mentor" and not target.is_mentor:
            continue
        if role == "reviewer" and not target.is_reviewer:
            continue

        dept_id = tribe_map[person.tribe_id].department_id
        rules = rules_by_dept.get(dept_id, {}).get(role, [])
        loads = mentor_loads if role == "mentor" else reviewer_loads
        scored = score_candidate(person, target, role, rules, loads.get(target.id, 0))
        current_id = person.mentor_id if role == "mentor" else person.reviewer_id
        current_holder = people_map.get(current_id) if current_id else None

        seen.add((person_id, role))
        validated.append(
            {
                "personId": person.id,
                "personName": person.name,
                "role": role,
                "targetId": target.id,
                "targetName": target.name,
                "currentHolderName": current_holder.name if current_holder else None,
                "score": scored["score"],
                "reason": reason,
            }
        )

    return validated


def _deterministic_copilot_fallback(
    db: Session,
    spec: Any,
    latency_ms: int,
    fallback_reason: str,
) -> dict[str, Any]:
    departments, tribes, people, _, _ = load_org_context(db)
    cov_m = compute_coverage(people, tribes, "mentor")
    open_count = sum(1 for p in people if person_issues(p))
    dept_stats = []
    for d in departments:
        t_ids = {t.id for t in tribes if t.department_id == d.id}
        d_people = [p for p in people if p.tribe_id in t_ids]
        gaps = sum(1 for p in d_people if person_issues(p))
        d_cov = compute_coverage(people, tribes, "mentor", d.id)
        dept_stats.append((gaps, d.name, d_cov["pct"]))
    dept_stats.sort(key=lambda x: (-x[0], x[2]))
    top_lines = "\n".join(f"- **{name}**: {gaps} open assignments ({pct}% mentor coverage)" for gaps, name, pct in dept_stats[:5])

    return {
        "mode": "deterministic_fallback",
        "provider": spec.provider,
        "model": spec.display_model,
        "latencyMs": latency_ms,
        "reply": (
            f"I'm running in deterministic fallback mode ({fallback_reason}). "
            f"Here is your live PostgreSQL organization snapshot (**{len(people)} people**, "
            f"**{cov_m['pct']}% mentor coverage**, **{open_count} open assignments**):\n\n"
            f"{top_lines}\n\n"
            "Start local Ollama (`ollama serve && ollama pull qwen2.5:3b`) or configure OpenRouter / Azure OpenAI "
            "in `.env` to enable full Google ADK tool-calling conversations."
        ),
        "toolsUsed": ["get_organization_summary"],
        "proposedAssignments": [],
    }


async def run_copilot(
    db: Session,
    message: str,
    history: list[dict[str, str]] | None = None,
    department_id: str | None = None,
) -> dict[str, Any]:
    start = time.perf_counter()
    spec = resolve_provider_spec(settings)

    if not settings.llm_enabled or not spec.configured:
        reason = (
            "LLM disabled"
            if not settings.llm_enabled
            else f"Missing config: {', '.join(spec.missing_fields)}"
        )
        return _deterministic_copilot_fallback(db, spec, int((time.perf_counter() - start) * 1000), reason)

    used_tools: list[str] = []
    tokens = bind_tool_context(db, used_tools)

    history_text = ""
    if history:
        recent = history[-6:]
        history_text = "\n".join(f"{h.get('role', 'user').upper()}: {h.get('content', '')}" for h in recent)
        history_text = f"Recent conversation:\n{history_text}\n\n"

    dept_hint = f"Active department filter id: {department_id}\n" if department_id else ""
    prompt = f"{history_text}{dept_hint}User question: {message.strip()}"

    try:
        model = build_adk_model(settings)
        agent = LlmAgent(
            name="canopy_org_copilot",
            model=model,
            tools=[
                get_organization_summary,
                get_department_details,
                get_candidate_rankings,
                find_people,
                get_rebalance_opportunities,
            ],
            instruction=(
                "You are Canopy AI Copilot, an enterprise mentorship & review operations assistant backed by live PostgreSQL tools. "
                "Always call the appropriate tool(s) to inspect real data before answering. Never guess names, IDs, counts, or scores. "
                "Keep answers concise, crisp, and executive-ready (bullet points preferred). "
                "Whenever you recommend concrete mentor or reviewer assignments or rebalancing swaps, append a fenced block strictly formatted as:\n"
                "```canopy-plan\n"
                '[{"personId": "<id>", "role": "mentor", "targetId": "<active_holder_id>", "reason": "<short reason>"}]\n'
                "```\n"
                "Only include real IDs returned by tools. If you are only answering an informational question, omit the canopy-plan block."
            ),
        )
        raw_reply = await _run_adk_agent(
            agent=agent,
            prompt=prompt,
            session_id=f"copilot-{uuid.uuid4().hex[:10]}",
            timeout_seconds=settings.llm_timeout_seconds,
        )
        clean_reply, raw_plan = _extract_plan_block(raw_reply)
        proposed = _validate_and_enrich_plan(db, raw_plan)

        return {
            "mode": "hybrid_adk",
            "provider": spec.provider,
            "model": spec.display_model,
            "latencyMs": int((time.perf_counter() - start) * 1000),
            "reply": clean_reply or "Done reviewing live organization data.",
            "toolsUsed": used_tools,
            "proposedAssignments": proposed,
        }
    except Exception as exc:
        logger.warning(f"Hybrid ADK copilot falling back to deterministic mode: {exc}")
        return _deterministic_copilot_fallback(
            db,
            spec,
            int((time.perf_counter() - start) * 1000),
            f"LLM unavailable: {type(exc).__name__}",
        )
    finally:
        reset_tool_context(tokens)
