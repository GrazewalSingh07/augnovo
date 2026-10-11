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


# ── Markdown structure guarantee ────────────────────────────────────────────
# PageIndex builds its tree from "#" headings. A Markdown file with none (a
# Google Doc styled with bold lines, a pasted contract, a plain export) indexes
# to an empty tree and the bot "cannot open" it. Promote what looks like a
# heading; if there is still nothing, cut the text into numbered parts.

_BOLD_LINE = re.compile(r"^\*\*(.{1,120}?)\*\*:?\s*$")
_NUMBERED = re.compile(r"^(\d+(?:\.\d+)*)[.)]?\s+([A-Z][^\n]{1,100})$")
_PART_LINES = 60


def ensure_markdown_structure(md: str) -> str:
    if re.search(r"^#{1,6}\s+\S", md, flags=re.M):
        return md
    out = []
    promoted = 0
    for line in md.split("\n"):
        stripped = line.strip()
        heading = None
        if stripped and not stripped.startswith("|"):
            m = _BOLD_LINE.match(stripped)
            if m:
                heading = (2, m.group(1).strip())
            else:
                m = _NUMBERED.match(stripped)
                if m and not stripped.endswith((".", ";", ",")):
                    depth = m.group(1).count(".")
                    heading = (min(2 + depth, 4), stripped)
                elif (len(stripped) >= 3 and stripped == stripped.upper()
                      and any(c.isalpha() for c in stripped) and stripped[-1] not in ".,:;!?-—"):
                    heading = (2, stripped.title())
        if heading:
            out.append(f"\n{'#' * heading[0]} {heading[1]}\n")
            promoted += 1
        else:
            out.append(line)
    if promoted:
        return "\n".join(out)
    # Nothing heading-like at all: fixed-size parts so every line is reachable.
    lines = md.split("\n")
    parts = []
    for i in range(0, len(lines), _PART_LINES):
        parts.append(f"\n## Part {i // _PART_LINES + 1}\n")
        parts.extend(lines[i:i + _PART_LINES])
    return "\n".join(parts)


# ── CSV → Markdown ──────────────────────────────────────────────────────────
# PageIndex reads PDF and Markdown only, so a CSV is rendered as a Markdown
# table before indexing (the same trick as .txt → .md).
#
# Note this makes the rows searchable PROSE, not a queryable table: totals and
# counts are answered far better by connecting the data as a sheet. Keep the
# caps low enough that a big export can't blow up the index.
CSV_MAX_ROWS = 2000
CSV_MAX_COLS = 40
CSV_MAX_CELL = 500


def _csv_decode(raw: bytes) -> str:
    """Excel writes UTF-8 with a BOM, "Unicode text" as UTF-16, and older
    exports as Windows-1252. Try each before falling back to lossy UTF-8."""
    for enc in ("utf-8-sig", "utf-16", "cp1252"):
        try:
            text = raw.decode(enc)
        except (UnicodeDecodeError, UnicodeError):
            continue
        # UTF-16 misread as something else leaves NUL bytes behind
        if "\x00" not in text:
            return text
    return raw.decode("utf-8", errors="replace")


def _csv_cell(value: str) -> str:
    """One table cell: no pipes or newlines may survive, or the row breaks."""
    s = str(value or "").replace("\r\n", " ").replace("\n", " ").replace("\r", " ")
    s = s.replace("|", "\\|").strip()
    if len(s) > CSV_MAX_CELL:
        s = s[:CSV_MAX_CELL] + "…"
    return s


def csv_to_markdown(raw: bytes, title: str = "") -> str:
    """Render CSV/TSV bytes as a Markdown table PageIndex can build a tree from."""
    import csv as _csv
    import io

    text = _csv_decode(raw)
    # Sniff the delimiter — semicolon is standard wherever the comma is the
    # decimal separator, and exports from databases often use tabs.
    sample = text[:8192]
    try:
        delimiter = _csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
    except _csv.Error:
        delimiter = max(",;\t|", key=sample.count) if sample else ","

    rows = []
    for row in _csv.reader(io.StringIO(text), delimiter=delimiter):
        if not any(str(c).strip() for c in row):
            continue  # blank separator line
        rows.append([_csv_cell(c) for c in row[:CSV_MAX_COLS]])
        if len(rows) > CSV_MAX_ROWS + 1:
            break

    if not rows:
        return f"# {title or 'Data'}\n\n*(empty file)*\n"

    header = rows[0]
    body = rows[1:]
    width = max(len(r) for r in rows)
    header = header + [f"Column {i + 1}" for i in range(len(header), width)]
    # A duplicate or blank header makes the table unreadable downstream
    seen = {}
    for i, h in enumerate(header):
        name = h or f"Column {i + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name} ({seen[name]})"
        else:
            seen[name] = 1
        header[i] = name

    out = [f"# {title or 'Data'}", ""]
    out.append("| " + " | ".join(header) + " |")
    out.append("| " + " | ".join("---" for _ in header) + " |")
    truncated = len(body) > CSV_MAX_ROWS
    for row in body[:CSV_MAX_ROWS]:
        padded = row + [""] * (width - len(row))  # ragged rows keep their shape
        out.append("| " + " | ".join(padded[:width]) + " |")
    out.append("")
    out.append(f"*{min(len(body), CSV_MAX_ROWS)} rows, {width} columns.*")
    if truncated:
        out.append(
            f"*Only the first {CSV_MAX_ROWS} rows are indexed. "
            "Connect the data as a sheet to query the whole file.*"
        )
    return "\n".join(out) + "\n"


def model_kwargs(model: str, role: str = "") -> dict:
    """Extra per-model arguments for a litellm call.

    GPT-5 models reason by default. The reasoning tokens are hidden but billed
    as output (8x the input price) and roughly triple latency, which buys
    nothing on the short, grounded answers this product generates. Measured on
    one 20-row table question, same correct answer each time:

        default reasoning  8.9s   701 output tokens   $0.00150
        minimal reasoning  2.3s    79 output tokens   $0.00025

    So GPT-5 is only worth running with reasoning turned down — at which point
    it is both faster and ~6x cheaper than Gemini 2.5 Flash.

    The one exception is the ANSWER step, which has to decide whether to open
    a document or query a sheet before it speaks. Measured on the two
    questions that failed in production: at minimal it answered "give me
    Sunny's email" without looking at all, at low it searched, found the 8
    records and said the log holds no e-mail. Low costs ~2x minimal per
    answer (still ~3x cheaper than Flash) and is the difference between a
    grounded answer and a confident guess, so the answer step runs at low.
    """
    if "gpt-5" not in (model or "").lower():
        return {}
    return {"reasoning_effort": "low" if role == "answer" else "minimal"}
