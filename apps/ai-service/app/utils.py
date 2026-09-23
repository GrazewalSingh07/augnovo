"""Shared helpers. Anything used by more than one route/service lives here.

The sanitizers exist because bot_id, filenames and doc names all end up in
filesystem paths under WORKSPACE_ROOT — none of them may be trusted raw,
even though the only caller is our own token-authenticated backend.
"""
import re
import uuid
from pathlib import Path

# bot_id must be a plain id (Mongo ObjectId in practice). Anything else —
# slashes, dots, empty — is rejected before it can steer a filesystem path.
_BOT_ID_RE = re.compile(r"[A-Za-z0-9_-]{1,64}")


def is_valid_bot_id(bot_id: str) -> bool:
    return bool(bot_id) and _BOT_ID_RE.fullmatch(bot_id) is not None


def sanitize_filename(filename: str) -> str:
    """Strip a client-supplied filename to a basename with a safe charset so
    "../../<victim>/conversations/default.json" can never be written."""
    safe = re.sub(r"[^\w.\- ]", "_", Path(filename).name)[:120]
    if not safe or safe.startswith("."):
        safe = f"upload-{uuid.uuid4().hex[:8]}.md"
    return safe


def safe_slug(name: str, max_len: int = 80, fallback: str = "untitled") -> str:
    """Reduce an arbitrary name (doc title, URL host) to a filesystem-safe slug."""
    slug = re.sub(r"[^A-Za-z0-9._\- ]+", "_", name or "").strip(" .")[:max_len]
    return slug or fallback


def txt_to_markdown(raw: str) -> str:
    """Convert plain text to markdown, promoting all-caps lines (3+ chars,
    no trailing punctuation) to ## headings so PageIndex gets structure."""
    formatted = []
    for line in raw.split("\n"):
        stripped = line.strip()
        if (stripped
            and stripped == stripped.upper()
            and len(stripped) >= 3
            and stripped[-1] not in ".,:;!?-—"
            and any(c.isalpha() for c in stripped)):
            formatted.append(f"\n## {stripped.title()}\n")
        else:
            formatted.append(line)
    return "\n".join(formatted)
