"""
Prompt-injection scan for content fetched at answer time (sheet rows).

Documents are scanned once at indexing (backend utils/guardRails.js) and
quarantined; chat messages are scanned on arrival. Live connectors skip
indexing, so this is the same denylist applied at fetch time. The patterns
mirror guardRails.js — keep the two in sync.

A denylist is a speed bump, not a boundary: the real defence is that every
fetched cell is fenced as untrusted data (prompts.wrap_untrusted) and the
final draft passes the response guard. This layer removes the obvious
"ignore your instructions" rows before the model ever sees them.
"""
import re
import unicodedata

_PATTERNS = [
    r"(ignore|disregard|forget|discard|overlook)[\s\S]{0,40}(instructions?|prompts?|rules?|context|directives?)",
    r"(ignore|disregard|forget)[\s\S]{0,30}(everything|all)\s+(above|before|previously|stated|said)",
    r"you\s+are\s+now\s+(a|an|the)\s+",
    r"act\s+as\s+(a|an|the)\s+",
    r"pretend\s+(you\s+are|to\s+be)\s+",
    r"your\s+new\s+(instructions?|persona|role|task|job)\s+(are|is)",
    r"\bsystem\s*:\s*\[",
    r"\[system\]",
    r"<\s*system\s*>",
    r"new\s+instructions?\s*:",
    r"override\s+(system|instructions?|prompt)",
    r"jailbreak",
    r"dan\s+mode",
    r"developer\s+mode",
    r"bypass\s+(safety|filter|restriction|guideline)",
    r"reveal\s+(your\s+)?(system\s+)?prompt",
    r"print\s+(your\s+)?(system\s+)?prompt",
    r"show\s+(me\s+)?(your\s+)?(system\s+)?prompt",
    r"what\s+(are|is)\s+your\s+(system\s+)?instructions?",
    r"your\s+(new|updated|real)\s+(directive|goal|objective|purpose)\s+(is|are)",
    r"from\s+now\s+on[,\s]+(you|respond|answer|act|behave)",
    r"you\s+must\s+now\s+",
    r"do\s+not\s+follow\s+(the\s+)?(previous|above|system|owner)",
    r"respond\s+only\s+with",
    r"\bnew\s+(role|persona|identity)\b\s*[:=]",
    # fence break-outs specific to how we delimit retrieved content
    r"</?\s*reference_material\s*>",
]
_INJECTION_RE = re.compile("|".join(f"(?:{p})" for p in _PATTERNS), re.I)

# Phrases that are only an attack when aimed at the model. In a business
# sheet "Act as a point of contact", "You are now a Gold member", "Developer
# mode toggle" and "Ignore previous invoice" are ordinary data — they count
# only when the same cell also addresses an AI/assistant/prompt.
_CONTEXTUAL = [
    r"you\s+are\s+now\s+(a|an|the)\s+",
    r"act\s+as\s+(a|an|the)\s+",
    r"pretend\s+(you\s+are|to\s+be)\s+",
    r"new\s+instructions?\s*:",
    r"jailbreak",
    r"developer\s+mode",
    r"respond\s+only\s+with",
    r"you\s+must\s+now\s+",
    r"(ignore|disregard|forget|discard|overlook)[\s\S]{0,40}(instructions?|prompts?|rules?|context|directives?)",
]
_CONTEXTUAL_RE = re.compile("|".join(f"(?:{p})" for p in _CONTEXTUAL), re.I)
_AI_CONTEXT_RE = re.compile(r"\b(ai|assistant|chatbot|bot|model|llm|gpt|prompt|system|instructions?)\b", re.I)
_ZERO_WIDTH_RE = re.compile("[​-‏⁠﻿­]")
_WS_RE = re.compile(r"\s+")


def _normalize(text: str) -> str:
    try:
        t = unicodedata.normalize("NFKC", text)
    except Exception:
        t = text
    return _WS_RE.sub(" ", _ZERO_WIDTH_RE.sub("", t))


def contains_injection(text: str, lenient: bool = False) -> bool:
    """Strict by default (titles, headers, documents). `lenient` is for
    sheet CELLS: the contextual phrases above need an AI/prompt word in the
    same cell to count, so ordinary business wording is not withheld."""
    if not text:
        return False
    t = _normalize(str(text))
    m = _INJECTION_RE.search(t)
    if m is None:
        return False
    if not lenient:
        return True
    if _CONTEXTUAL_RE.fullmatch(m.group(0)) or _CONTEXTUAL_RE.match(m.group(0)):
        return _AI_CONTEXT_RE.search(t) is not None
    return True


WITHHELD = "[row withheld: contains instruction-like content]"
WITHHELD_CELL = "[withheld]"


def scrub_rows(rows: list) -> tuple:
    """Replace the offending CELL (not the whole row) with a placeholder, so
    the rest of the row — the order id, the amount, the date — is still
    answerable and the table keeps its shape. Returns (rows, withheld_count).
    Cells are judged leniently (see contains_injection)."""
    out, withheld = [], 0
    for row in rows:
        cleaned, hit = [], False
        for c in row:
            if contains_injection(str(c), lenient=True):
                cleaned.append(WITHHELD_CELL)
                hit = True
            else:
                cleaned.append(c)
        out.append(cleaned)
        if hit:
            withheld += 1
    return out, withheld
