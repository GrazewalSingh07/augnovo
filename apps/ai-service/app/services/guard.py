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

GUARD_PROMPT = """You are a response quality checker for a customer-facing AI assistant.

Review the DRAFT RESPONSE below and answer with exactly one line:
PASS — if the response is appropriate to send to a customer
FAIL: <short reason> — if the response must be blocked

Block the response ONLY if ANY of the following are true:
1. It contains raw technical error text — stack traces, exception messages, API error codes, or internal service names (e.g. "litellm", "traceback", "APIError", "status code 500")
2. It explicitly claims the bot ALREADY saved, stored, noted, or recorded contact details the customer typed (e.g. "I've noted your email", "I've saved your details"). Do NOT block if the bot simply asks for contact info or says the human team will follow up.
3. It reveals AI internals by using phrases like "my knowledge base", "my documents", "the context I was given", "as an AI language model", "my training data". Do NOT block document codes, policy names, or organisational terms from the actual document content.

Do NOT block if:
- The bot declined an out-of-scope question or redirected to the team
- The bot asks the user to share their email so the team can follow up
- The response references document codes, section numbers, or policy names
- The response is short, simple, or a natural deflection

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
