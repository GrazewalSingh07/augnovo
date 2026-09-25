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
_ZERO_WIDTH_RE = re.compile("[​-‏⁠﻿­]")
_WS_RE = re.compile(r"\s+")


def _normalize(text: str) -> str:
    try:
        t = unicodedata.normalize("NFKC", text)
    except Exception:
        t = text
    return _WS_RE.sub(" ", _ZERO_WIDTH_RE.sub("", t))


def contains_injection(text: str) -> bool:
    if not text:
        return False
    return _INJECTION_RE.search(_normalize(str(text))) is not None


WITHHELD = "[row withheld: contains instruction-like content]"


def scrub_rows(rows: list) -> tuple:
    """Replace any row whose cells match the denylist with a single
    placeholder cell. Returns (rows, withheld_count). Header row included —
    a poisoned header is replaced too."""
    out, withheld = [], 0
    for row in rows:
        if contains_injection(" ".join(str(c) for c in row)):
            out.append([WITHHELD])
            withheld += 1
        else:
            out.append(row)
    return out, withheld
