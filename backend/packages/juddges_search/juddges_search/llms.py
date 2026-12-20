"""Central LLM factory for juddges_search chains.

Every chain (chat, query enhancement, schema generation, …) should get its
ChatOpenAI instance through this module so that timeouts, retries, and
reasoning-mode defaults are applied uniformly.

Defaults (override via kwargs):
- request_timeout = 30s — longer than median reasoning-mode latency (~3s)
  with headroom for p99; prevents a hung OpenAI call from pinning a worker
  for the full 120s gunicorn budget.
- max_retries = 2 — retry transient 429/5xx with SDK's built-in backoff.
- reasoning_effort = "minimal" for the GPT-5 family, "low" for newer models
  (GPT-6.x rejects "minimal"). These are reasoning models by default;
  without a low effort, hidden reasoning tokens consume the entire
  max_completion_tokens budget and structured output fails with
  "length limit reached". Low effort is correct for classification,
  routing, rewrites; chains that need deep thinking can override.
- max_completion_tokens = 4000 — enough headroom for reasoning + real
  output. Deprecated `max_tokens` is NOT forwarded (GPT-5 rejects it).
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import Any

from langchain_openai import ChatOpenAI

# OpenAI retired the original GPT-5 family (404 model_not_found, #1013). The
# old names are still accepted as API tier labels (`llm_name` literals) and
# env values; resolve_model_name() maps them to live successors before anything
# reaches the provider. The targets are deployed both on OpenAI and on the
# Azure account behind Bifrost (which has no gpt-5.4 or gpt-5.4-nano), so the
# mapping holds whichever LLM_BASE_URL is set.
RETIRED_MODEL_REPLACEMENTS = {
    "gpt-5-nano": "gpt-5.4-mini",
    "gpt-5-mini": "gpt-5.4-mini",
    "gpt-5": "gpt-5.5",
}


def resolve_model_name(name: str) -> str:
    """Map a retired model name (or its dated snapshot) to a live one."""
    base = name.rsplit("-20", 1)[0]  # strip a dated snapshot suffix
    return RETIRED_MODEL_REPLACEMENTS.get(base, name)


# Backward-compat aliases (imports in other files). The names are historical;
# they point at live GPT-5.4 models now.
GPT_5_nano = "gpt-5.4-mini"
GPT_5_mini = "gpt-5.4-mini"
GPT_5 = "gpt-5.5"
GPT_3 = GPT_5_nano
GPT_4 = GPT_5
GPT_4o = GPT_5
GPT_4o_mini = GPT_5_mini
# Mid tier of the GPT-6.2 line (above Luna/Terra, below Astra). Default for the
# main model: chat answers and extraction. The mini model stays on GPT-5 mini.
GPT_6_2_SOL = "gpt-6.2-sol"

LLM_NAME = resolve_model_name(os.getenv("LLM_NAME") or GPT_6_2_SOL)
LLM_MINI_NAME = resolve_model_name(os.getenv("LLM_MINI_NAME") or GPT_5_mini)
LLM_BASE_URL = os.getenv("LLM_BASE_URL", default=None)

# Operational defaults. Override via env vars for one-off tuning without
# editing code. Keep them conservative — a slow LLM shouldn't take down
# workers for 2 minutes.
DEFAULT_REQUEST_TIMEOUT = float(os.getenv("LLM_REQUEST_TIMEOUT_SECONDS", "30"))
DEFAULT_MAX_RETRIES = int(os.getenv("LLM_MAX_RETRIES", "2"))
DEFAULT_MAX_COMPLETION_TOKENS = int(os.getenv("LLM_MAX_COMPLETION_TOKENS", "4000"))
DEFAULT_REASONING_EFFORT = os.getenv("LLM_REASONING_EFFORT") or None

# Only the original GPT-5 family accepts reasoning_effort="minimal"; GPT-5.4
# and newer reject it.
_MINIMAL_EFFORT_MODELS = tuple(RETIRED_MODEL_REPLACEMENTS)


def default_reasoning_effort(model: str) -> str:
    """Lowest reasoning effort the model accepts, unless LLM_REASONING_EFFORT is set."""
    if DEFAULT_REASONING_EFFORT:
        return DEFAULT_REASONING_EFFORT
    base = model.rsplit("-20", 1)[0]  # strip a dated snapshot suffix
    return "minimal" if base in _MINIMAL_EFFORT_MODELS else "low"


def _apply_defaults(kwargs: dict[str, Any], model: str) -> dict[str, Any]:
    """Merge hardened defaults into caller kwargs (caller wins on conflict)."""
    kwargs.setdefault("request_timeout", DEFAULT_REQUEST_TIMEOUT)
    kwargs.setdefault("max_retries", DEFAULT_MAX_RETRIES)
    kwargs.setdefault("max_completion_tokens", DEFAULT_MAX_COMPLETION_TOKENS)
    kwargs.setdefault("reasoning_effort", default_reasoning_effort(model))
    # Reasoning models reject `temperature` and deprecated `max_tokens`; drop silently
    # so legacy call sites keep working without a rewrite.
    kwargs.pop("temperature", None)
    kwargs.pop("max_tokens", None)
    return kwargs


@lru_cache(maxsize=32)
def _cached_chat_openai(frozen_kwargs: tuple[tuple[str, Any], ...]) -> ChatOpenAI:
    """Construct (and memoise) a ChatOpenAI keyed on its resolved kwargs.

    A ChatOpenAI carries an httpx connection pool; building a fresh one per
    request (e.g. the per-query classifier LLM in the chat chain) re-pays TLS
    handshake + pool warmup every time. Caching on the fully-resolved kwargs
    means identical configs share one warm client while distinct configs still
    get their own. ``frozen_kwargs`` is a sorted tuple of items so the cache
    key is order-independent and hashable.
    """
    return ChatOpenAI(**dict(frozen_kwargs))


def _freeze_kwargs(kwargs: dict[str, Any]) -> tuple[tuple[str, Any], ...]:
    """Build a hashable, order-stable cache key from resolved kwargs.

    Falls back to building uncached when any value is unhashable (e.g. a
    caller passes a list/dict override) so behaviour is never broken.
    """
    return tuple(sorted(kwargs.items()))


def get_default_llm(use_mini_model: bool, **kwargs: Any) -> ChatOpenAI:
    llm_name = LLM_MINI_NAME if use_mini_model else LLM_NAME
    resolved = {"model": llm_name, "base_url": LLM_BASE_URL, **_apply_defaults(kwargs, llm_name)}
    try:
        return _cached_chat_openai(_freeze_kwargs(resolved))
    except TypeError:
        # Unhashable override value — construct without caching.
        return ChatOpenAI(**resolved)


def get_llm(name: str | None = None, **kwargs: Any) -> ChatOpenAI:
    name = LLM_NAME if name is None else resolve_model_name(name)
    resolved = {"model": name, **_apply_defaults(kwargs, name)}
    try:
        return _cached_chat_openai(_freeze_kwargs(resolved))
    except TypeError:
        # Unhashable override value — construct without caching.
        return ChatOpenAI(**resolved)
