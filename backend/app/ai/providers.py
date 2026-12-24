from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any

import httpx
from google.adk.models.lite_llm import LiteLlm

from app.config import Settings


@dataclass(frozen=True)
class ProviderSpec:
    provider: str
    litellm_model: str
    display_model: str
    base_url: str | None
    configured: bool
    missing_fields: list[str] = field(default_factory=list)
    kwargs: dict[str, Any] = field(default_factory=dict)


def resolve_provider_spec(cfg: Settings) -> ProviderSpec:
    provider = cfg.llm_provider

    if provider == "ollama":
        base_url = cfg.ollama_base_url.rstrip("/")
        model = cfg.ollama_model.strip() or "qwen2.5:3b"
        return ProviderSpec(
            provider="ollama",
            # MUST use ollama_chat/ so LiteLLM hits /api/chat and supports tool calling
            litellm_model=f"ollama_chat/{model}",
            display_model=model,
            base_url=base_url,
            configured=bool(base_url and model),
            missing_fields=[] if (base_url and model) else ["OLLAMA_BASE_URL", "OLLAMA_MODEL"],
            kwargs={"api_base": base_url},
        )

    if provider == "openrouter":
        model = cfg.openrouter_model.strip() or "meta-llama/llama-3.3-70b-instruct:free"
        base_url = cfg.openrouter_base_url.rstrip("/")
        api_key = (cfg.openrouter_api_key or "").strip()
        missing = [] if api_key else ["OPENROUTER_API_KEY"]
        return ProviderSpec(
            provider="openrouter",
            litellm_model=f"openrouter/{model}",
            display_model=model,
            base_url=base_url,
            configured=not missing,
            missing_fields=missing,
            kwargs={
                "api_key": api_key,
                "api_base": base_url,
                "extra_headers": {
                    "HTTP-Referer": "https://canopy-ai.local",
                    "X-Title": "Canopy Mentorship Operations",
                },
            },
        )

    if provider == "azure":
        api_key = (cfg.azure_openai_api_key or "").strip()
        endpoint = (cfg.azure_openai_endpoint or "").strip().rstrip("/")
        deployment = (cfg.azure_openai_deployment or "").strip()
        missing: list[str] = []
        if not api_key:
            missing.append("AZURE_OPENAI_API_KEY")
        if not endpoint:
            missing.append("AZURE_OPENAI_ENDPOINT")
        if not deployment:
            missing.append("AZURE_OPENAI_DEPLOYMENT")
        return ProviderSpec(
            provider="azure",
            litellm_model=f"azure/{deployment or 'unset'}",
            display_model=deployment or "unset",
            base_url=endpoint or None,
            configured=not missing,
            missing_fields=missing,
            kwargs={
                "api_key": api_key,
                "api_base": endpoint,
                "api_version": cfg.azure_openai_api_version,
            },
        )

    # openai_compatible (vLLM / LiteLLM Proxy / custom OpenAI-compatible gateway)
    base_url = (cfg.llm_base_url or "").strip().rstrip("/")
    model = (cfg.llm_model or "").strip() or "default"
    api_key = (cfg.llm_api_key or "not-needed").strip()
    missing = [] if base_url else ["LLM_BASE_URL"]
    return ProviderSpec(
        provider="openai_compatible",
        litellm_model=f"openai/{model}",
        display_model=model,
        base_url=base_url or None,
        configured=not missing,
        missing_fields=missing,
        kwargs={
            "api_base": base_url,
            "api_key": api_key,
        },
    )


def build_adk_model(cfg: Settings) -> LiteLlm:
    spec = resolve_provider_spec(cfg)
    if not spec.configured:
        missing = ", ".join(spec.missing_fields)
        raise RuntimeError(f"LLM provider '{spec.provider}' is missing required settings: {missing}")

    if spec.provider == "ollama" and spec.base_url:
        os.environ["OLLAMA_API_BASE"] = spec.base_url
    elif spec.provider == "openrouter" and spec.kwargs.get("api_key"):
        os.environ["OPENROUTER_API_KEY"] = str(spec.kwargs["api_key"])
    elif spec.provider == "azure":
        if spec.kwargs.get("api_key"):
            os.environ["AZURE_API_KEY"] = str(spec.kwargs["api_key"])
        if spec.base_url:
            os.environ["AZURE_API_BASE"] = spec.base_url
        if spec.kwargs.get("api_version"):
            os.environ["AZURE_API_VERSION"] = str(spec.kwargs["api_version"])

    return LiteLlm(model=spec.litellm_model, **spec.kwargs)


def _model_matches(target: str, available: list[str]) -> bool:
    norm_target = target.strip().lower()
    for name in available:
        norm = name.strip().lower()
        if norm == norm_target:
            return True
        if ":" not in norm_target and norm == f"{norm_target}:latest":
            return True
    return False


async def check_provider_status(cfg: Settings) -> dict[str, Any]:
    spec = resolve_provider_spec(cfg)
    if not cfg.llm_enabled:
        return {
            "enabled": False,
            "provider": spec.provider,
            "model": spec.display_model,
            "baseUrl": spec.base_url,
            "configured": spec.configured,
            "reachable": False,
            "modelReady": False,
            "availableModels": [],
            "missingFields": spec.missing_fields,
            "detail": "LLM features disabled via LLM_ENABLED=false. Running deterministic fallback mode.",
        }

    if spec.provider == "ollama" and spec.base_url:
        try:
            async with httpx.AsyncClient(timeout=2.0) as client:
                res = await client.get(f"{spec.base_url}/api/tags")
                res.raise_for_status()
                payload = res.json()
                models = [
                    str(m.get("name"))
                    for m in (payload.get("models") or [])
                    if isinstance(m, dict) and m.get("name")
                ]
                ready = _model_matches(spec.display_model, models)
                return {
                    "enabled": True,
                    "provider": "ollama",
                    "model": spec.display_model,
                    "baseUrl": spec.base_url,
                    "configured": True,
                    "reachable": True,
                    "modelReady": ready,
                    "availableModels": models,
                    "missingFields": [],
                    "detail": (
                        f"Ollama running · {spec.display_model} ready"
                        if ready
                        else f"Ollama reachable, but model missing. Pull with: ollama pull {spec.display_model}"
                    ),
                }
        except Exception as exc:
            return {
                "enabled": True,
                "provider": "ollama",
                "model": spec.display_model,
                "baseUrl": spec.base_url,
                "configured": True,
                "reachable": False,
                "modelReady": False,
                "availableModels": [],
                "missingFields": [],
                "detail": f"Ollama unreachable at {spec.base_url} ({type(exc).__name__}). Start Ollama or switch LLM_PROVIDER.",
            }

    if not spec.configured:
        missing = ", ".join(spec.missing_fields)
        return {
            "enabled": True,
            "provider": spec.provider,
            "model": spec.display_model,
            "baseUrl": spec.base_url,
            "configured": False,
            "reachable": False,
            "modelReady": False,
            "availableModels": [],
            "missingFields": spec.missing_fields,
            "detail": f"Missing required config: {missing}",
        }

    return {
        "enabled": True,
        "provider": spec.provider,
        "model": spec.display_model,
        "baseUrl": spec.base_url,
        "configured": True,
        "reachable": True,
        "modelReady": True,
        "availableModels": [spec.display_model],
        "missingFields": [],
        "detail": f"{spec.provider} configured · {spec.display_model}",
    }
