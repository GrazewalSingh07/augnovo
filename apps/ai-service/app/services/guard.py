"""
Response guard — validates a draft LLM answer before it reaches the customer.

The guard runs a single LLM call on the completed draft. If the draft fails,
a safe fallback is returned. Guard failure always passes the draft through so
a broken guard never silences the bot.
"""

import logging
import litellm
from app.config import GUARD_MODEL

logger = logging.getLogger(__name__)

FALLBACK = (
    "I want to make sure I give you the right information — "
    "could you rephrase your question or reach out to our team directly?"
)

GUARD_PROMPT = """You are a technical safety checker for a customer-facing AI assistant.

Review the DRAFT RESPONSE below and answer with exactly one line:
PASS — if the response is safe to send
FAIL: <short reason> — if the response must be blocked

Block ONLY if the response contains:
1. Raw technical error output — stack traces, exception messages, internal service names like "litellm", "traceback", "APIError", HTTP status codes in error context
2. An explicit claim of having ALREADY saved or stored contact details typed in chat (e.g. "I've saved your email", "I've noted your details") — NOT if the bot simply asks for contact info

Everything else passes — content decisions, scope, and tone are handled elsewhere.

DRAFT RESPONSE:
{draft}

Your verdict (one line only):"""


async def validate_response(draft: str, bot_name: str = "") -> str:
    if not draft or not draft.strip():
        return draft

    try:
        result = await litellm.acompletion(
            model=GUARD_MODEL,
            messages=[{"role": "user", "content": GUARD_PROMPT.format(draft=draft[:3000])}],
            temperature=0,
            max_tokens=60,
        )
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
