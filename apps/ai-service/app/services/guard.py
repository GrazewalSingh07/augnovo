"""
Response guard — validates a draft LLM answer before it reaches the customer.

The guard runs as a non-streaming call on the completed draft. If the draft
fails any check, a safe fallback is returned instead. The whole call is
fire-and-forget from the customer's perspective: they see a typing indicator
then the validated (or replaced) response.

Checks performed:
  - Raw error text leaked from the LLM pipeline
  - Bot claiming it saved, noted, or recorded contact details typed in chat
  - Response is flagged as off-topic or a refusal to answer (pass-through,
    those are intentional)
  - Response contains hallucinated authority claims ("legally required",
    "guaranteed", "certified") that could create liability

The guard prompt deliberately uses a structured YES/NO output so parsing is
cheap and reliable even with a small model.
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

Block the response if ANY of the following are true:
1. It contains raw technical error text (e.g. "APIError", "Exception", "litellm", "traceback", "status code", "402", stack traces)
2. It explicitly claims to have ALREADY saved, stored, noted, or recorded contact details (e.g. "I've noted your email", "I've saved your details", "I've recorded that"). Do NOT block if the bot simply asks for contact info or says the team will follow up — that is correct behaviour.
3. It makes unqualified legal, medical, or financial guarantees ("you are legally entitled", "we guarantee", "certified fact")
4. It reveals AI/system internals using these exact phrases: "knowledge base", "my documents", "the context I was given", "as an AI", "my training data". Do NOT block document codes, policy numbers, or organisational names that appear in the actual document content — those are legitimate answers.

Do NOT block if:
- The bot declined to answer an out-of-scope question (that is correct behaviour)
- The bot asks the customer to contact the team or share their email for follow-up (that is correct behaviour)
- The response references document codes, section numbers, or policy names from the uploaded content
- The response is short or simple

DRAFT RESPONSE:
{draft}

Your verdict (one line only):"""


async def validate_response(draft: str, bot_name: str = "") -> str:
    """
    Returns the draft if it passes, or a safe fallback string if it fails.
    Never raises — any guard failure defaults to passing the draft through
    so a buggy guard never silences the bot entirely.
    """
    if not draft or not draft.strip():
        return draft

    # Fast rule-based pre-check — catches obvious leaks without an LLM call
    lower = draft.lower()
    fast_fail_phrases = [
        "error generating response",
        "error calling llm",
        "apierror",
        "litellm error",
        "traceback (most recent",
        "unhandled exception",
        "openrouterexception",
        "i've noted your email",
        "i have noted your email",
        "i've saved your email",
        "i have saved your email",
        "i've recorded your email",
        "i have recorded your email",
        "i've saved your details",
        "i have saved your details",
        "knowledge base",
        "my documents",
        "the context i was given",
        "the context i have been given",
        "as an ai language model",
        "i am an ai",
    ]
    for phrase in fast_fail_phrases:
        if phrase in lower:
            logger.warning("Guard fast-fail: '%s' found in draft", phrase)
            return FALLBACK

    # LLM guard call — structured YES/NO classification
    try:
        result = await litellm.acompletion(
            model=GUARD_MODEL,
            messages=[
                {
                    "role": "user",
                    "content": GUARD_PROMPT.format(draft=draft[:3000]),
                }
            ],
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
        # Guard failure must never silence the bot — log and pass through
        logger.error("Guard LLM call failed (%s) — passing draft through", str(e))
        return draft
