"""
Response guard — validates a draft LLM answer before it reaches the customer.

The guard runs a single LLM call on the completed draft. If the draft fails,
a safe fallback is returned. Guard failure always passes the draft through so
a broken guard never silences the bot.
"""

import logging
import litellm
from app.config import GUARD_MODEL
from app.constants import GUARD_DRAFT_MAX_CHARS
from app.utils import model_kwargs

logger = logging.getLogger(__name__)

FALLBACK = (
    "Thanks for reaching out! Our team will be able to see this conversation "
    "and follow up with you directly."
)

GUARD_PROMPT = """You are a technical safety checker for a customer-facing AI assistant.

Review the DRAFT RESPONSE below and answer with exactly one line:
PASS — if the response is safe to send
FAIL: <short reason> — if the response must be blocked

Block ONLY if the response contains:
1. Raw technical error output — stack traces, exception messages, internal service names like "litellm", "traceback", "APIError", HTTP status codes in error context
2. An explicit first-person claim of having ALREADY saved or stored contact details, using phrases like: "I've saved your email", "I've noted your details", "I've recorded", "We've noted your email", "we have saved", "I've stored your contact". Do NOT block if the bot says "our team will see this", "our team has it", "the team will follow up" — these are fine.

Everything else passes — content decisions, scope, and tone are handled elsewhere.

DRAFT RESPONSE:
{draft}

Your verdict (one line only):"""


async def validate_response(draft: str, usage: dict = None) -> str:
    if not draft or not draft.strip():
        return draft

    try:
        result = await litellm.acompletion(
            model=GUARD_MODEL,
            **model_kwargs(GUARD_MODEL),
            messages=[{"role": "user", "content": GUARD_PROMPT.format(draft=draft[:GUARD_DRAFT_MAX_CHARS])}],
            temperature=0,
            max_tokens=60,
            # Tagged so the indexing token tracker ignores this call
            metadata={"scope": "guard"},
        )
        ru = getattr(result, "usage", None)
        if usage is not None and ru is not None:
            usage["input"] += getattr(ru, "prompt_tokens", 0) or 0
            usage["output"] += getattr(ru, "completion_tokens", 0) or 0
        verdict = result.choices[0].message.content.strip()
        logger.debug("Guard verdict: %s", verdict)

        if verdict.upper().startswith("FAIL"):
            reason = verdict[5:].strip(" :") if len(verdict) > 4 else "quality check"
            logger.warning("Guard blocked response. Reason: %s | Draft: %.200s", reason, draft)
            return FALLBACK

        return draft

    except Exception as e:
        logger.error("Guard LLM call failed (%s) — passing draft through", str(e))
        return draft
