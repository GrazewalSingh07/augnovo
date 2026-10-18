import logging
import os
import sys
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

# Application logs to stdout, always. Nothing else configures the root
# logger (uvicorn only wires its own), so without this our app.* loggers
# depend on whichever library happens to install a root handler first —
# litellm used to, until it was imported earlier in startup, and the
# [timing]/retrieval logs silently vanished from `docker logs`.
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    force=True,
)
# The vendored tree store logs every candidate node at DEBUG; keep it quiet.
for _noisy in ("contextdb", "LiteLLM", "litellm", "httpx", "httpcore"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017/augnovo")

# Model routing — different stages of the pipeline use different tiers of model.
# LLM_MODEL is kept as a backward-compat fallback for any legacy caller.
LLM_MODEL = os.getenv("LLM_MODEL", "openrouter/google/gemini-2.5-flash")

# Bulk background work — per-page summaries, KB compilation, condb tree building,
# short summarization. Cost-sensitive, quality-tolerant.
# Indexing (document trees, section summaries, knowledge-base compile):
# Claude Haiku 4.5 — markedly better summaries, which is what navigation
# reads to pick the right document. One-off per document, so the higher
# per-token price is pennies.
INDEXING_MODEL = os.getenv("INDEXING_MODEL", "openrouter/anthropic/claude-haiku-4.5")
# Per-conversation memory tree (ChatIndex CTree): summarises long sessions and
# picks relevant earlier turns. Easy work, runs on long sessions only — kept
# separate from INDEXING_MODEL so document indexing can use a stronger (and
# pricier) model without that cost landing on every long chat.
MEMORY_MODEL = os.getenv("MEMORY_MODEL", "openrouter/google/gemini-2.5-flash")

# Chat-time TOC/tree navigation — the LLM that walks the PageIndex tree via tool
# calls to pick which section to descend into. Haiku is sufficient for structural
# TOC reasoning; Sonnet is overkill and 3× more expensive here.
# Navigation (tree search, sheet tabs and queries): GPT-5 mini — the better
# planner. It never writes the customer-facing reply (see planModel.js in
# the backend: the answer step is Gemini 2.5 Flash).
NAVIGATION_MODEL = os.getenv("NAVIGATION_MODEL", "openrouter/openai/gpt-5-mini")

# Chat-time final answer generation. Default is Gemini 2.5 Flash; the backend passes a
# per-request override based on the user's plan tier (Plan.features.model).
CHAT_MODEL_DEFAULT = os.getenv("CHAT_MODEL", "openrouter/google/gemini-2.5-flash")

# Guard model — fast model that validates the draft answer before it reaches the customer.
GUARD_MODEL = os.getenv("GUARD_MODEL", "openrouter/google/gemini-2.5-flash")

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
WORKSPACE_ROOT = Path(os.getenv("WORKSPACE_ROOT", "./workspaces"))

# Shared secret checked by BearerAuthMiddleware on every non-health request.
# Empty in local dev = no auth. MUST be set in production.
AI_SERVICE_TOKEN = os.getenv("AI_SERVICE_TOKEN", "").strip()

# Crawler sidecar service (Playwright/httpx). Falls back to the shared service
# token when no dedicated crawler token is configured.
CRAWLER_URL = os.getenv("CRAWLER_URL", "http://augnovo-crawler:80")
CRAWLER_TOKEN = (os.getenv("CRAWLER_TOKEN") or os.getenv("AI_SERVICE_TOKEN") or "").strip()

# Google Sheets connectors — same credentials as the backend, first match wins:
# inline service-account JSON, a key file path, or a plain API key (the last
# only reads link-shared sheets).
GOOGLE_SERVICE_ACCOUNT_JSON = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON", "")
GOOGLE_APPLICATION_CREDENTIALS = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "")
GOOGLE_SHEETS_API_KEY = os.getenv("GOOGLE_SHEETS_API_KEY", "")
# Address customers share sheets with — a Google Group containing the service
# account in prod (sheet@augnovo.com). Only used in error messages here.
GOOGLE_SHEETS_SHARE_EMAIL = os.getenv("GOOGLE_SHEETS_SHARE_EMAIL", "").strip()

os.environ["OPENROUTER_API_KEY"] = OPENROUTER_API_KEY
# Route litellm's "unknown provider" calls through OpenRouter's OpenAI-compatible
# endpoint. pageindex_lib and condb_lib strip the "openrouter/" prefix before
# calling litellm, so without this they fail with "Provider NOT provided".
os.environ["OPENAI_API_KEY"] = OPENROUTER_API_KEY
os.environ["OPENAI_API_BASE"] = "https://openrouter.ai/api/v1"

# Add all VectifyAI libs to Python path
for lib_name in ["pageindex_lib", "chatindex_lib", "condb_lib", "openkb_lib"]:
    lib_path = Path(__file__).parent.parent / lib_name
    if str(lib_path) not in sys.path:
        sys.path.insert(0, str(lib_path))

WORKSPACE_ROOT.mkdir(parents=True, exist_ok=True)

# ── GPT-5 reasoning, everywhere ─────────────────────────────────────────────
# GPT-5 models reason by default: hidden tokens billed as output and ~4x the
# latency, for nothing on this product's short grounded calls (see
# utils.model_kwargs). Our own code passes reasoning_effort per call, but the
# vendored libraries (PageIndex, ConDB, ChatIndex, OpenKB) call litellm
# directly and know nothing about it. They all do `import litellm` and call
# `litellm.completion(...)` / `litellm.acompletion(...)` at call time, so
# wrapping the two module attributes here — before any of them is imported —
# turns reasoning down for every GPT-5 call in the process. A caller that
# sets reasoning_effort itself (the answer step uses "low") is left alone.
import litellm as _litellm  # noqa: E402

_orig_completion = _litellm.completion
_orig_acompletion = _litellm.acompletion


def _tune(kwargs: dict) -> dict:
    if "gpt-5" in str(kwargs.get("model") or "").lower() and "reasoning_effort" not in kwargs:
        kwargs["reasoning_effort"] = "minimal"
    return kwargs


def _completion(*args, **kwargs):
    return _orig_completion(*args, **_tune(kwargs))


async def _acompletion(*args, **kwargs):
    return await _orig_acompletion(*args, **_tune(kwargs))


_litellm.completion = _completion
_litellm.acompletion = _acompletion
