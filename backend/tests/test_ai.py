from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.ai.providers import resolve_provider_spec
from app.ai.tools import (
    bind_tool_context,
    find_people,
    get_candidate_rankings,
    get_department_details,
    get_organization_summary,
    get_rebalance_opportunities,
    reset_tool_context,
)
from app.config import Settings


def test_resolve_provider_specs() -> None:
    ollama_spec = resolve_provider_spec(
        Settings(llm_provider="ollama", ollama_base_url="http://127.0.0.1:11434", ollama_model="qwen2.5:3b")
    )
    assert ollama_spec.litellm_model == "ollama_chat/qwen2.5:3b"
    assert ollama_spec.configured is True

    or_missing = resolve_provider_spec(Settings(llm_provider="openrouter", openrouter_api_key=""))
    assert or_missing.configured is False
    assert "OPENROUTER_API_KEY" in or_missing.missing_fields

    or_ok = resolve_provider_spec(
        Settings(
            llm_provider="openrouter",
            openrouter_api_key="sk-test",
            openrouter_model="meta-llama/llama-3.3-70b-instruct:free",
        )
    )
    assert or_ok.litellm_model == "openrouter/meta-llama/llama-3.3-70b-instruct:free"
    assert or_ok.configured is True

    azure_ok = resolve_provider_spec(
        Settings(
            llm_provider="azure",
            azure_openai_api_key="az-key",
            azure_openai_endpoint="https://my-aoai.openai.azure.com/",
            azure_openai_deployment="gpt-4o-mini",
            azure_openai_api_version="2024-10-21",
        )
    )
    assert azure_ok.litellm_model == "azure/gpt-4o-mini"
    assert azure_ok.base_url == "https://my-aoai.openai.azure.com"
    assert azure_ok.configured is True

    compat_ok = resolve_provider_spec(
        Settings(
            llm_provider="openai_compatible",
            llm_base_url="http://localhost:8001/v1/",
            llm_model="Qwen/Qwen2.5-7B-Instruct",
        )
    )
    assert compat_ok.litellm_model == "openai/Qwen/Qwen2.5-7B-Instruct"
    assert compat_ok.configured is True


def test_adk_tools_against_postgres(db_session: Session) -> None:
    used: list[str] = []
    tokens = bind_tool_context(db_session, used)
    try:
        summary = get_organization_summary()
        assert summary["totalPeople"] == 56
        assert summary["totalDepartments"] == 5

        dept = get_department_details("Customer Success")
        assert dept["id"] == "dept-cs"
        assert len(dept["overloadedHolders"]) >= 1

        rankings = get_candidate_rankings("Lucas Silva", role="mentor")
        assert rankings["member"]["id"] == "e06"
        assert len(rankings["topCandidates"]) >= 1

        found = find_people("React")
        assert found["count"] >= 1

        rebalance = get_rebalance_opportunities("Customer Success", role="mentor")
        assert rebalance["department"] == "Customer Success"
        assert len(rebalance["overloadedHolders"]) >= 1

        assert set(used) == {
            "get_organization_summary",
            "get_department_details",
            "get_candidate_rankings",
            "find_people",
            "get_rebalance_opportunities",
        }
    finally:
        reset_tool_context(tokens)


def test_ai_status_endpoint(client: TestClient) -> None:
    res = client.get("/api/v1/ai/status")
    assert res.status_code == 200
    body = res.json()
    assert "provider" in body
    assert "model" in body
    assert "reachable" in body
    assert "detail" in body


def test_ai_advise_hybrid_and_fallback(client: TestClient) -> None:
    mock_payload = json.dumps(
        {
            "recommendedCandidateId": "e09",
            "headline": "Strong frontend & CI/CD match",
            "rationale": "Grace Liu shares React and TypeScript with Lucas and has open capacity.",
            "semanticInsights": [
                {
                    "candidateId": "e09",
                    "candidateName": "Grace Liu",
                    "adjacentSkills": ["GraphQL", "CI/CD"],
                    "note": "Bridges React frontend work into full-stack delivery.",
                }
            ],
            "tradeoffs": ["Americas timezone aligns well, though different tribe."],
        }
    )
    with patch("app.ai.agent._run_adk_agent", new=AsyncMock(return_value=f"```json\n{mock_payload}\n```")):
        res = client.post(
            "/api/v1/ai/advise/e06",
            json={"role": "mentor", "contextNote": "Focus on full-stack growth"},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] == "hybrid_adk"
    assert body["recommendedCandidateId"] == "e09"
    assert body["recommendedCandidateName"] == "Grace Liu"
    assert len(body["semanticInsights"]) == 1

    with patch("app.ai.agent._run_adk_agent", new=AsyncMock(side_effect=RuntimeError("Ollama down"))):
        fb = client.post("/api/v1/ai/advise/e06", json={"role": "mentor"})
    assert fb.status_code == 200
    fb_body = fb.json()
    assert fb_body["mode"] == "deterministic_fallback"
    assert fb_body["recommendedCandidateId"] is not None
    assert fb_body["rationale"]


def test_ai_copilot_plan_validation_and_fallback(client: TestClient) -> None:
    mock_reply = (
        "Here is a balanced proposal to cover Lucas Silva and test validation:\n\n"
        "```canopy-plan\n"
        + json.dumps(
            [
                {"personId": "e06", "role": "mentor", "targetId": "e09", "reason": "Strong React/TS match"},
                {"personId": "e06", "role": "mentor", "targetId": "fake-id-999", "reason": "Should be stripped"},
                {"personId": "e06", "role": "mentor", "targetId": "e06", "reason": "Self-assign stripped"},
            ]
        )
        + "\n```"
    )
    with patch("app.ai.agent._run_adk_agent", new=AsyncMock(return_value=mock_reply)):
        res = client.post("/api/v1/ai/copilot", json={"message": "Suggest a mentor for Lucas Silva"})
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] == "hybrid_adk"
    assert "canopy-plan" not in body["reply"]
    assert len(body["proposedAssignments"]) == 1
    assert body["proposedAssignments"][0]["personId"] == "e06"
    assert body["proposedAssignments"][0]["targetId"] == "e09"
    assert isinstance(body["proposedAssignments"][0]["score"], int)

    with patch("app.ai.agent._run_adk_agent", new=AsyncMock(side_effect=RuntimeError("Timeout"))):
        fb = client.post("/api/v1/ai/copilot", json={"message": "Summarize gaps"})
    assert fb.status_code == 200
    assert fb.json()["mode"] == "deterministic_fallback"
    assert "56 people" in fb.json()["reply"]
