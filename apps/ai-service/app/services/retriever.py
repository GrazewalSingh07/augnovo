import asyncio
import json
import re
import time

# Total wall-clock the ConDB per-document ranking may take before a chat
# turn moves on without it (seconds).
# Total wall-clock the ConDB per-document ranking may take before a chat
# turn moves on without it (seconds). 0 (default) skips it: the agentic loop
# retrieves what it needs itself, and GPT-5 mini at minimal reasoning does
# not reliably return ConDB's rank tool call anyway.
CONDB_QUERY_BUDGET_S = float(__import__('os').getenv('CONDB_QUERY_BUDGET_S', '0'))
import logging
import litellm
from app.config import NAVIGATION_MODEL, CHAT_MODEL_DEFAULT
from app.constants import (
    AGENTIC_MAX_ITERATIONS,
    ANSWER_MAX_TOKENS,
    BUDGET_MIN_COMPLETION_TOKENS,
    CONDB_CONTEXT_MAX_CHARS,
    DOC_LIST_MAX,
    HISTORY_MAX_MESSAGES,
    HISTORY_MESSAGE_MAX_CHARS,
    STRUCTURE_MAX_SECTIONS,
)
from app.services.guard import validate_response
from app.services.indexer import get_client
from app.services.conversation import get_relevant_history, add_exchange
from app.services.condb_store import query_tree as condb_query
from app.services.knowledge_base import get_kb_context_detail
from app.utils import model_kwargs, safe_slug
from app.services.prompts import build_system_prompt, wrap_untrusted
from app.services.connectors import (
    new_answer_memo,
    build_connector_tools,
    build_connectors_context,
    CONNECTOR_TOOL_NAMES,
    execute_connector_call,
)

logger = logging.getLogger(__name__)

# Chat-time LLM calls are tagged so the indexing token tracker (see
# indexer.py) doesn't count them into a concurrently running index job.
_LLM_SCOPE = {"scope": "chat"}

# ── Tool definitions for agentic retrieval ─────────────────────────────────
RETRIEVAL_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_document",
            "description": "Get metadata about a document: name, description, page count. Call this first to understand what documents are available.",
            "parameters": {
                "type": "object",
                "properties": {
                    "doc_id": {"type": "string", "description": "The document ID"},
                },
                "required": ["doc_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_document_structure",
            "description": "Get the hierarchical tree structure of a document — section titles, summaries, page ranges, and node IDs. No actual text content. Use this to understand the document layout and decide which pages to read.",
            "parameters": {
                "type": "object",
                "properties": {
                    "doc_id": {"type": "string", "description": "The document ID"},
                },
                "required": ["doc_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_page_content",
            "description": "Read the actual text content of specific pages from a document. Use targeted page ranges (e.g. '5-7' or '3,8,12'). Never request the entire document — only the pages you need based on the tree structure.",
            "parameters": {
                "type": "object",
                "properties": {
                    "doc_id": {"type": "string", "description": "The document ID"},
                    "pages": {"type": "string", "description": "Page range to fetch, e.g. '5-7' or '3,8,12'"},
                },
                "required": ["doc_id", "pages"],
            },
        },
    },
]


def _add_source(sources: list, entry: dict) -> None:
    """Append once per (type, id); a later, more specific detail wins."""
    for e in sources:
        if e["type"] == entry["type"] and e["id"] == entry["id"]:
            if entry.get("detail") and not e.get("detail"):
                e["detail"] = entry["detail"]
            return
    sources.append(entry)


def _source_entry(client, doc_id: str, detail: str = "") -> dict:
    doc = client.documents.get(doc_id) or {}
    name = str(doc.get("doc_name") or doc_id)
    kind = "website" if name.endswith("(website)") or str(doc.get("doc_name", "")).startswith("site-") else "document"
    return {"type": kind, "id": doc_id, "name": name, "detail": detail}


_SOURCE_LINE = re.compile(r"^_Source:\s*(https?://\S+?)_?\s*$", re.M)
_HEADING_LINE = re.compile(r"^#{1,6}\s+(.+?)\s*$", re.M)


def _pages_in(text: str) -> list:
    """(url, title) for every crawled page section in a tool result — the
    site document writes '_Source: <url>_' under each page's heading."""
    out = []
    for m in _SOURCE_LINE.finditer(text or ""):
        url = m.group(1).rstrip("_).,")
        before = text[: m.start()]
        heads = _HEADING_LINE.findall(before)
        title = heads[-1].strip("# ").strip() if heads else ""
        if title.lower().startswith("source"):
            title = ""
        out.append((url, title))
    return out


_STOP = set("""a an the of to in on for and or with about tell me what is are was were how do does did can could
would should you your i we us our it its this that these those please info information know something anything
give show find explain describe details detail any some there here they them from by at as be been have has had
want need like more who which where when why""".split())
_WORD = re.compile(r"[a-z0-9]+")
HINT_MAX = 6


def _tokens(text: str) -> list:
    return [w for w in _WORD.findall((text or "").lower()) if w not in _STOP and len(w) > 1]


def _section_hints(client, doc_ids: list, question: str) -> list:
    """Sections, across every document, whose title, URL slug or summary
    share words with the question. A plain lexical match — no model call —
    so the navigator is pointed at the right document before its first
    step instead of opening the obvious one, reading, and giving up.
    Each hit: {doc_id, title, url, pages, score}; `pages` spans the
    section and everything under it (line numbers for Markdown, page
    numbers for PDF)."""
    q = _tokens(question)
    if not q:
        return []
    qset = set(q)
    bigrams = {(q[i], q[i + 1]) for i in range(len(q) - 1)}
    hits = []

    def subtree_end(n, key):
        end = n.get(key)
        for c in n.get("nodes") or []:
            if isinstance(c, dict):
                e = subtree_end(c, key)
                if isinstance(e, int) and (not isinstance(end, int) or e > end):
                    end = e
        return end

    def walk(doc_id, is_md, nodes, depth):
        for n in nodes:
            if not isinstance(n, dict):
                continue
            title = str(n.get("title") or "")
            url = ""
            m = _SOURCE_HEAD.search((n.get("text") or "")[:400])
            if m:
                url = m.group(1)
            if depth > 1 and title:
                head = _tokens(title) + _tokens(url.split("://", 1)[-1].split("/", 1)[-1] if url else "")
                summ = _tokens((n.get("summary") or n.get("prefix_summary") or "")[:300])
                hs, ss = set(head), set(summ)
                score = sum(2 for w in qset if w in hs) + sum(1 for w in qset if w in ss and w not in hs)
                score += sum(2 for i in range(len(head) - 1) if (head[i], head[i + 1]) in bigrams)
                if score >= max(2, len(qset)):
                    if is_md:
                        start, end = n.get("line_num"), subtree_end(n, "line_num")
                    else:
                        start, end = n.get("start_index"), subtree_end(n, "end_index")
                    if isinstance(start, int):
                        pages = f"{start}-{end}" if isinstance(end, int) and end > start else str(start)
                        hits.append({"doc_id": doc_id, "title": title, "url": url, "pages": pages, "score": score})
            walk(doc_id, is_md, n.get("nodes") or [], depth + 1)

    for doc_id in doc_ids:
        d = client.documents.get(doc_id)
        if not d:
            continue
        # The workspace client keeps only metadata in memory until a tool
        # touches the document; the tree is read from disk on first use.
        if d.get("structure") is None and hasattr(client, "_ensure_doc_loaded"):
            try:
                client._ensure_doc_loaded(doc_id)
            except Exception as e:
                logger.warning("section hints: could not load %s: %s", doc_id, e)
        walk(doc_id, d.get("type") != "pdf", d.get("structure") or [], 1)
    hits.sort(key=lambda h: -h["score"])
    out, seen = [], set()
    for h in hits:
        k = (h["doc_id"], h["pages"])
        if k not in seen:
            seen.add(k)
            out.append(h)
    return out[:HINT_MAX]


def _hint_lines(hints: list) -> str:
    return "\n".join(
        f"- \"{h['title']}\" — get_page_content(doc_id=\"{h['doc_id']}\", pages=\"{h['pages']}\")" + (f" — {h['url']}" if h["url"] else "")
        for h in hints
    )


def _execute_tool(client, tool_name: str, args: dict, sources: list = None) -> str:
    """Execute a PageIndex tool call and return the result as a string.
    Records the document (and pages) it read into `sources`."""
    if sources is not None and args.get("doc_id") in client.documents:
        pages = args.get("pages") if tool_name == "get_page_content" else None
        detail = f"pages {pages}" if pages else ""
        _add_source(sources, _source_entry(client, args["doc_id"], detail))
    try:
        if tool_name == "get_document":
            return client.get_document(args["doc_id"])
        elif tool_name == "get_document_structure":
            result = client.get_document_structure(args["doc_id"])
            # The raw tree of a crawled site is enormous: every heading on
            # every page is a node with a summary and a prefix summary — a
            # 50-page site came back as 270k characters (~65k tokens), which
            # on its own used up the request's budget and the visitor got
            # "chat is temporarily unavailable". The model only needs titles,
            # positions and a line of summary to choose what to open.
            try:
                # The loaded document carries the full tree (with page text,
                # which is where a crawled page's URL lives); the tool result
                # is the same tree with text stripped.
                nodes = (client.documents.get(args["doc_id"]) or {}).get("structure")
                if not isinstance(nodes, list):
                    data = json.loads(result)
                    nodes = data["structure"] if isinstance(data, dict) and "structure" in data else data
                if isinstance(nodes, list):
                    tree, kept, total = _compact_structure(nodes, STRUCTURE_MAX_CHARS)
                    out = json.dumps(tree, ensure_ascii=False)
                    if kept < total:
                        out += (f"\n\n[Outline trimmed to {kept} of {total} sections; where a section says "
                                f"\"omitted_subsections\", open it to see the rest. Read a section with "
                                f"get_page_content: Markdown documents take line numbers from line_num, PDFs take page numbers.]")
                    return out
            except Exception:
                pass
            return result
        elif tool_name == "get_page_content":
            is_md = (client.documents.get(args["doc_id"]) or {}).get("type") != "pdf"
            spec = str(args["pages"])
            note = ""
            if not is_md:
                spec, note = _cap_pages(spec)
            text = client.get_page_content(args["doc_id"], spec)
            text, read_note = _cap_read(text, is_md)
            return text + read_note + note
        else:
            return json.dumps({"error": f"Unknown tool: {tool_name}"})
    except Exception as e:
        return json.dumps({"error": str(e)})


# A provider hiccup (OpenRouter 429 "temporarily rate-limited upstream", a
# 5xx, a dropped connection) used to reach the visitor as "I'm having trouble
# responding". One short retry on the same model, then the other model family
# — both answer well; the visitor never sees a single upstream blip.
_TRANSIENT_ERRORS = (litellm.RateLimitError, litellm.ServiceUnavailableError, litellm.APIConnectionError,
                     litellm.Timeout, litellm.InternalServerError)
ANSWER_FALLBACK_MODEL = __import__('os').getenv("ANSWER_FALLBACK_MODEL", "openrouter/openai/gpt-5-mini")
NAVIGATION_FALLBACK_MODEL = __import__('os').getenv("NAVIGATION_FALLBACK_MODEL", "openrouter/google/gemini-2.5-flash")


async def _complete_resilient(model: str, role: str, fallback: str, **kw):
    """litellm.acompletion with one retry after a pause and then a fallback
    model. Returns (model_used, response)."""
    plan = [model, model] + ([fallback] if fallback and fallback != model else [])
    last = None
    for i, m in enumerate(plan):
        try:
            return m, await litellm.acompletion(model=m, **model_kwargs(m, role=role), **kw)
        except _TRANSIENT_ERRORS as e:
            last = e
            logger.warning("[timing] %s call on %s failed: %s — %s", role or "navigation", m, type(e).__name__,
                           "retrying" if i < len(plan) - 1 else "giving up")
            if i < len(plan) - 1:
                await asyncio.sleep(1.5 if plan[i + 1] == m else 0.2)
    raise last


BUDGET_EXHAUSTED_MESSAGE = (
    "I'm sorry, our chat is temporarily unavailable. Please contact us directly for assistance."
)
# A single question that needs more reading than one request is allowed to
# bill. The chat is up and the account has credits — say so, do not claim an
# outage; ask for a narrower question instead.
BUDGET_MID_REQUEST_MESSAGE = (
    "That question needs more reading than I can fit into one reply. "
    "Could you narrow it down — a specific product, page or topic — and ask again?"
)


def _estimate_prompt_tokens(model: str, messages: list) -> int:
    """Count the prompt BEFORE sending it. litellm's counter uses the model's
    tokenizer where it has one; otherwise fall back to a chars/4 estimate
    over every message part (tool results included)."""
    try:
        return int(litellm.token_counter(model=model, messages=messages))
    except Exception:
        total = 0
        for m in messages:
            c = m.get("content")
            if isinstance(c, str):
                total += len(c)
            elif isinstance(c, list):
                total += sum(len(part.get("text", "")) for part in c if isinstance(part, dict))
            for tc in m.get("tool_calls") or []:
                fn = tc.get("function") if isinstance(tc, dict) else None
                if fn:
                    total += len(fn.get("arguments", "")) + len(fn.get("name", ""))
        return total // 4 + 8 * len(messages)


def _completion_room(token_budget, spent: int, prompt_tokens: int):
    """Tokens left for the model's completion under the budget, or None when
    the caller set no budget."""
    if token_budget is None:
        return None
    return int(token_budget) - spent - prompt_tokens


_TOOL_JSON_LINE = re.compile(r'^[ \t]*\{[ \t]*"[A-Za-z_]+"[ \t]*:[^\n]*\}?[ \t]*,?[ \t]*$', re.M)
_TOOL_PREAMBLE = re.compile(r"^[ \t]*I(?:'|\u2019)ll (?:open|read|check|look|pull|fetch|query)[^\n]*$", re.M | re.I)


# The widget has already said hello (the welcome bubble), so a reply that
# opens with another greeting reads as padding. Dropped at the very start of
# an answer only — a greeting later in the text, or a reply to a visitor's
# own "hi", is left alone.
_LEADING_GREETING = re.compile(
    r"^\s*(?:hi+|hello+|hey+|hiya|howdy|greetings|good\s*(?:morning|afternoon|evening))\b"
    r"(?:\s+there|\s+again|\s+friend)?\s*(?:[!.:;\-–—]+|,(?=\s*\n))\s*(?:\n+|(?=[A-Z\*\-•\d\"“]))",
    re.I,
)


def _strip_leading_greeting(text: str) -> str:
    cleaned = _LEADING_GREETING.sub("", text or "", count=1).lstrip()
    return cleaned if len(cleaned) >= 8 else text


# A page title like "[Podcast] Why the CEO…" inside a markdown link label
# nests square brackets, which markdown cannot parse — the widget then shows
# the label as plain text and the URL is lost. Brackets inside labels become
# parentheses.
_MD_LINK = re.compile(r"\[((?:[^\[\]]|\[[^\[\]]*\])+)\]\((https?://[^\s)]+)\)")


def _fix_link_labels(text: str) -> str:
    if not text or "[" not in text:
        return text
    return _MD_LINK.sub(lambda m: "[" + m.group(1).replace("[", "(").replace("]", ")") + "](" + m.group(2) + ")", text)


def _strip_tool_json(text: str) -> str:
    """Drop lines that are tool-call JSON or an invented tool result, and the
    'I'll open the section' lead-in before them. Keeps the real prose."""
    if not text or "{" not in text:
        return text
    cleaned = _TOOL_JSON_LINE.sub("", text)
    # A raw tool result pasted into prose: '{"page_number":2,"text":"..."}' fragments
    cleaned = re.sub(r'\{"page_number"\s*:\s*\d+\s*,\s*"text"\s*:\s*"', "", cleaned)
    if cleaned != text:
        cleaned = _TOOL_PREAMBLE.sub("", cleaned)
        cleaned = re.sub(r"(?im)^[ \t]*(?:opening|fetching|calling|getting|checking)\b[^\n]*$", "", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    return cleaned or text


# A navigation call may not swallow a whole document in one read: a 30-page
# read is ~25k tokens into every later call and exhausts the request's
# budget before any answer is written. Reads are capped; the model is told.
MAX_PAGES_PER_READ = 8
# Characters of tool output the navigator is allowed to carry per call —
# roughly 5-6k tokens. Everything is re-sent on every later call, so the
# cost of a big result is paid several times over.
STRUCTURE_MAX_CHARS = 28_000
READ_MAX_CHARS = 24_000
_SUMMARY_CHARS = 160
_SUMMARY_DEPTH = 2
_SOURCE_HEAD = re.compile(r"_?Source:\s*(https?://\S+?)_?\s*$", re.M)
_NODE_KEYS = ("title", "line_num", "start_index", "end_index", "page_index")


def _compact_structure(nodes: list, budget: int) -> tuple:
    """Shrink a PageIndex tree to fit `budget` characters. Every node keeps
    its title, position and a clipped summary; prefix summaries, ids and text
    go. Levels are filled top-down, so a site's pages all appear before any
    page's sub-headings, and whatever does not fit is replaced by a count.
    Returns (tree, sections kept, sections total)."""
    def slim(n, depth):
        out = {k: n[k] for k in _NODE_KEYS if n.get(k) is not None}
        # A crawled page's node starts with its "_Source: url_" line — keep
        # the URL so the model can name and link the exact page.
        m = _SOURCE_HEAD.search((n.get("text") or "")[:400])
        if m:
            out["url"] = m.group(1)
        # Summaries only near the top: deeper headings are self-describing,
        # and 500 summaries is what made the raw tree unusable.
        if depth <= _SUMMARY_DEPTH:
            summ = _HEADING_LINE.sub("", n.get("summary") or n.get("prefix_summary") or "").strip()
            summ = re.sub(r"\s+", " ", summ)
            if summ:
                out["summary"] = summ if len(summ) <= _SUMMARY_CHARS else summ[:_SUMMARY_CHARS - 1].rstrip() + "…"
        return out

    # Breadth-first: decide which nodes make it, level by level.
    levels, frontier, total = [], [(n, 1) for n in nodes if isinstance(n, dict)], 0
    while frontier:
        levels.append(frontier)
        total += len(frontier)
        frontier = [(c, d + 1) for n, d in frontier for c in (n.get("nodes") or []) if isinstance(c, dict)]
    depth_of = {id(n): d for level in levels for n, d in level}
    kept, used, allowed = 0, 0, set()
    for level in levels:
        for n, d in level:
            cost = len(json.dumps(slim(n, d), ensure_ascii=False)) + 12
            if used + cost > budget:
                break
            used += cost
            allowed.add(id(n))
            kept += 1
        else:
            continue
        break

    def count(n):
        return sum(1 + count(c) for c in (n.get("nodes") or []) if isinstance(c, dict))

    def build(n):
        out = slim(n, depth_of[id(n)])
        kids = [c for c in (n.get("nodes") or []) if isinstance(c, dict)]
        shown = [build(c) for c in kids if id(c) in allowed]
        hidden = sum(1 + count(c) for c in kids if id(c) not in allowed)
        if shown:
            out["nodes"] = shown
        if hidden:
            out["omitted_subsections"] = hidden
        return out

    tree = [build(n) for n in nodes if isinstance(n, dict) and id(n) in allowed]
    return tree, kept, total


def _cap_read(text: str, is_md: bool) -> tuple:
    """Trim a get_page_content result to READ_MAX_CHARS whole pages/sections.
    A Markdown range is a span of line numbers and can match dozens of
    sections (a whole crawled site); the ones that did not fit are named so
    the model can ask for them in a later call."""
    if len(text) <= READ_MAX_CHARS:
        return text, ""
    try:
        items = json.loads(text)
    except Exception:
        return text[:READ_MAX_CHARS], f"\n\n[Output cut at {READ_MAX_CHARS} characters.]"
    if not isinstance(items, list):
        return text[:READ_MAX_CHARS], f"\n\n[Output cut at {READ_MAX_CHARS} characters.]"
    kept, used = [], 2
    for it in items:
        cost = len(json.dumps(it, ensure_ascii=False)) + 2
        if kept and used + cost > READ_MAX_CHARS:
            break
        if not kept and cost > READ_MAX_CHARS and isinstance(it, dict):
            it = dict(it, content=str(it.get("content", ""))[:READ_MAX_CHARS] + " …[section cut here]")
            cost = READ_MAX_CHARS
        kept.append(it)
        used += cost
    dropped = items[len(kept):]
    if not dropped:
        return json.dumps(kept, ensure_ascii=False), ""
    unit = "sections (line numbers)" if is_md else "pages"
    ids = ", ".join(str(d.get("page")) for d in dropped[:12] if isinstance(d, dict))
    more = f" and {len(dropped) - 12} more" if len(dropped) > 12 else ""
    note = (f"\n\n[Only {len(kept)} of {len(items)} {unit} returned — at most ~{READ_MAX_CHARS // 1000}k characters per call. "
            f"Not returned: {ids}{more}. Ask for the ones you still need in a separate call, a few at a time.]")
    return json.dumps(kept, ensure_ascii=False), note


def _cap_pages(spec: str) -> tuple:
    pages: list = []
    for part in spec.replace(" ", "").split(","):
        if not part:
            continue
        if "-" in part:
            a, _, b = part.partition("-")
            if a.isdigit() and b.isdigit() and int(b) >= int(a):
                pages.extend(range(int(a), int(b) + 1))
                continue
        if part.isdigit():
            pages.append(int(part))
    if not pages or len(pages) <= MAX_PAGES_PER_READ:
        return spec, ""
    kept = pages[:MAX_PAGES_PER_READ]
    note = (f"\n\n[Only pages {kept[0]}-{kept[-1]} were returned: at most {MAX_PAGES_PER_READ} pages per call. "
            f"Use the document structure to pick the specific pages you need, then request them.]")
    return ",".join(str(p) for p in kept), note


# Greetings, thanks and goodbyes are answered without opening anything; the
# read-before-stopping nudge must not turn "hey" into a product pitch.
_SMALL_TALK = re.compile(
    r"^\W*(?:hi+|hey+|hello+|hiya|yo|sup|good\s*(?:morning|afternoon|evening|night)|"
    r"thanks?(?:\s*(?:you|a lot|so much))?|thank\s*you|cheers|ok(?:ay)?|cool|great|nice|"
    r"bye+|goodbye|see\s*(?:ya|you)|how\s*are\s*you(?:\s*doing)?|what'?s\s*up|test(?:ing)?)"
    r"\W*(?:there|lumen|bot|team|guys|everyone|all)?\W*$",
    re.I,
)


def _is_small_talk(question: str) -> bool:
    q = (question or "").strip()
    return len(q) <= 40 and bool(_SMALL_TALK.match(q))


async def chat_stream(
    question: str,
    bot_id: str,
    doc_ids: list,
    history: list = None,
    session_id: str = "default",
    bot_type: str = "general",
    custom_instructions: str = "",
    chat_model: str = None,
    bot_name: str = "",
    connectors: list = None,
    token_budget: int = None,
):
    """
    Agentic retrieval: LLM autonomously navigates the document tree using tool calls,
    then streams the final answer. Uses ChatIndex CTree for conversation memory.
    """
    client = get_client(bot_id)
    connectors = connectors or []
    new_answer_memo()  # one live read per sheet tab for this answer

    # Token counters — exact from API responses
    total_input_tokens = 0
    total_output_tokens = 0

    # A bot can run on connectors alone — only bail when it has neither
    # documents nor live data sources.
    if not client.documents and not connectors:
        yield "I'm not set up with any knowledge yet. Please contact the site owner for assistance."
        return

    # Note: this used to yield `[STATUS]text` markers ("Looking through your
    # knowledge…", "Searching relevant content…") that the backend parser
    # surfaced to the widget. Removed — this widget is customer-facing (D2C
    # embedded on client sites), and leaking internal RAG steps looks wrong
    # to end visitors. The bouncing typing dots handle "we're working on it"
    # UX without exposing internals.

    target_docs = doc_ids if doc_ids else list(client.documents.keys())

    # Build available docs context — group large doc sets to save tokens
    doc_list = []
    for doc_id in target_docs:
        if doc_id in client.documents:
            doc = client.documents[doc_id]
            about = str(doc.get("doc_description") or "").strip().replace("\n", " ")
            if len(about) > 180:
                about = about[:177].rstrip() + "…"
            doc_list.append(f"- doc_id: {doc_id} | name: {doc.get('doc_name', 'Unknown')}" + (f" | about: {about}" if about else ""))

    # Point the navigator at matching sections across ALL documents. Without
    # this it opened the obvious document, read it, found nothing and told
    # the visitor "we have no information" while the page sat in another.
    _t = time.perf_counter()
    section_hints = _section_hints(client, [d for d in target_docs if d in client.documents], question)
    logger.info("[timing] section hints %.3fs hits=%d%s", time.perf_counter() - _t, len(section_hints),
                (" top=" + json.dumps(section_hints[0]["title"])) if section_hints else "")

    # If too many docs, summarize to avoid bloating the system prompt
    if len(doc_list) > DOC_LIST_MAX:
        docs_context = f"You have access to {len(doc_list)} documents. Here are the first {DOC_LIST_MAX}:\n"
        docs_context += "\n".join(doc_list[:DOC_LIST_MAX])
        docs_context += f"\n... and {len(doc_list) - DOC_LIST_MAX} more. Use get_document_structure to explore any doc_id."
    else:
        docs_context = "\n".join(doc_list)
    if section_hints:
        docs_context += ("\n\nSections whose titles match this question — open these first, with exactly these arguments, "
                         "before looking anywhere else:\n" + _hint_lines(section_hints))

    read_pages: list = []
    # Sources actually consulted for THIS answer — documents opened, pages
    # read, sheets queried. Deterministic (what was read), never the model's
    # own claim of what it cited. Shipped in the final [TOKENS] marker; the
    # backend stores it and shows it only where the owner allows.
    sources: list = []

    # ── Step 1: Try ConDB optimized retrieval first ──────────────────────
    # One model call per document, sequential (the store is not thread-safe),
    # so a bot with several documents paid seconds here before anything else
    # happened. It runs in a worker thread under a total deadline; whatever
    # has come back by then is used and the rest is skipped — the agentic
    # loop below answers fine without it.
    condb_results = []
    _t = time.perf_counter()
    if target_docs and CONDB_QUERY_BUDGET_S > 0:
        hits: list = []

        def _rank_all():
            deadline = time.monotonic() + CONDB_QUERY_BUDGET_S
            for doc_id in target_docs:
                if time.monotonic() > deadline:
                    break
                chunks = condb_query(bot_id, doc_id, question)
                if chunks:
                    hits.append((doc_id, chunks))

        try:
            await asyncio.wait_for(asyncio.to_thread(_rank_all), timeout=CONDB_QUERY_BUDGET_S)
        except asyncio.TimeoutError:
            logger.info("[timing] condb ranking cut off at %.0fs (%d of %d docs done)", CONDB_QUERY_BUDGET_S, len(hits), len(target_docs))
        for doc_id, chunks in list(hits):
            condb_results.extend(chunks)
            _add_source(sources, _source_entry(client, doc_id, "matching passages"))
    logger.info("[timing] condb %.2fs docs=%d chunks=%d", time.perf_counter() - _t, len(target_docs), len(condb_results))

    # ── Step 2: Get knowledge base wiki context ──────────────────────────
    _t = time.perf_counter()
    kb_context, kb_doc_slugs = get_kb_context_detail(bot_id, question)
    logger.info("[timing] kb context %.2fs chars=%d", time.perf_counter() - _t, len(kb_context or ""))

    # ── Step 3: Get conversation history from CTree ──────────────────────
    # Every model call in this request is counted — history navigation,
    # retrieval, the answer, the guard and the conversation-tree write — so
    # the customer pays for all of it and the budget can stop all of it.
    side_usage = {"input": 0, "output": 0}
    if token_budget is not None and token_budget < BUDGET_MIN_COMPLETION_TOKENS:
        logger.info("chat budget exhausted before any call (budget=%s)", token_budget)
        yield BUDGET_EXHAUSTED_MESSAGE
        yield f"\n[TOKENS]{json.dumps({'input': 0, 'output': 0, 'total': 0, 'model': NAVIGATION_MODEL, 'budget_exhausted': True})}"
        return
    _t = time.perf_counter()
    relevant_history = await get_relevant_history(bot_id, session_id, question, usage=side_usage)
    logger.info("[timing] history %.2fs messages=%d", time.perf_counter() - _t, len(relevant_history or []))
    total_input_tokens += side_usage["input"]
    total_output_tokens += side_usage["output"]
    side_usage = {"input": 0, "output": 0}

    # ── Step 4: Build messages ───────────────────────────────────────────
    # Helper: build history messages (limited count, truncate long ones)
    def _build_history(history_list):
        msgs = []
        for h in history_list[-HISTORY_MAX_MESSAGES:]:
            role = h.get("role", "user")
            if role in ("user", "assistant"):
                content = h.get("content", "")
                if len(content) > HISTORY_MESSAGE_MAX_CHARS:
                    content = content[:HISTORY_MESSAGE_MAX_CHARS] + "..."
                msgs.append({"role": role, "content": content})
        return msgs

    # Token budget for ConDB context (~2500 tokens)
    def _condb_context(results):
        context_text = ""
        for c in results:
            chunk = str(c)
            if len(context_text) + len(chunk) > CONDB_CONTEXT_MAX_CHARS:
                remaining = CONDB_CONTEXT_MAX_CHARS - len(context_text)
                if remaining > 200:
                    context_text += chunk[:remaining] + "..."
                break
            context_text += chunk + "\n\n"
        return context_text

    # ConDB hits normally short-circuit the agentic loop, but connectors are
    # only reachable through tool calls — so with connectors present we keep
    # the loop and fold the ConDB chunks into the system prompt instead.
    if condb_results and not connectors:
        logger.info(f"ConDB returned {len(condb_results)} chunks, skipping agentic loop")
        context_text = _condb_context(condb_results)

        system_content = build_system_prompt(
            bot_type=bot_type,
            bot_name=bot_name,
            custom_instructions=custom_instructions,
            docs_context=docs_context,
            kb_context=kb_context,
        )
        system_content += "\n\n## Internal notes — additional context\n" + wrap_untrusted(context_text)

        messages = [{"role": "system", "content": system_content}]
        messages.extend(_build_history(relevant_history))
        messages.append({"role": "user", "content": question})
    else:
        # Agentic retrieval — PageIndex navigation and/or live connector fetches
        system_content = build_system_prompt(
            bot_type=bot_type,
            bot_name=bot_name,
            custom_instructions=custom_instructions,
            docs_context=docs_context,
            kb_context=kb_context,
            connectors_context=build_connectors_context(connectors),
            # PageIndex navigation instructions only make sense when docs exist
            include_tool_instructions=bool(client.documents),
        )
        if condb_results:
            system_content += "\n\n## Internal notes — additional context\n" + wrap_untrusted(_condb_context(condb_results))

        messages = [{"role": "system", "content": system_content}]
        messages.extend(_build_history(relevant_history))
        messages.append({"role": "user", "content": question})

        # Doc-navigation tools only when docs exist; connector tool only when
        # the bot has connectors configured.
        available_tools = (RETRIEVAL_TOOLS if client.documents else []) + build_connector_tools(connectors)

        # Agentic loop — LLM navigates PageIndex tree via tool calls
        tool_calls_made = 0
        nudged = False
        hint_nudged = False
        docs_read = set()
        nav_draft = ""
        read_pages: list = []  # (url, title) of crawled pages the navigator opened

        # Fast path: one section matches the question beyond doubt — every
        # question word sits in its title or URL and it leads the runner-up
        # outright. Open it here and go straight to the answer; both
        # navigator calls (~2.5 s and ~5k tokens) are skipped. Bots with live
        # data sources keep the full loop, since the sheet may hold the answer.
        fast = None
        if section_hints and not connectors and not _is_small_talk(question):
            top = section_hints[0]
            qn = len(set(_tokens(question)))
            runner_up = section_hints[1]["score"] if len(section_hints) > 1 else 0
            if qn >= 2 and top["score"] >= 2 * qn and top["score"] > runner_up:
                fast = top
        if fast:
            material = _execute_tool(client, "get_page_content", {"doc_id": fast["doc_id"], "pages": fast["pages"]}, sources)
            docs_read.add(fast["doc_id"])
            if _source_entry(client, fast["doc_id"], "")["type"] == "website":
                read_pages.extend(pg for pg in _pages_in(material) if pg[0] not in [r[0] for r in read_pages])
            messages[0]["content"] += ("\n\n## Internal notes — the section this question is about, already opened for you. "
                                       "Answer from it; if it does not cover the question, say so plainly.\n" + wrap_untrusted(material))
            tool_calls_made = 1
            logger.info("[timing] fast path: %s (score %s vs %s)", json.dumps(fast["title"]), fast["score"], runner_up)

        for _ in range(0 if fast else AGENTIC_MAX_ITERATIONS):
            # Budget gate — counted before the call, so a request that can't
            # be paid for is refused instead of billed after the fact.
            spent = total_input_tokens + total_output_tokens
            room = _completion_room(token_budget, spent, _estimate_prompt_tokens(NAVIGATION_MODEL, messages))
            if room is not None and room < BUDGET_MIN_COMPLETION_TOKENS:
                logger.info("chat budget exhausted before retrieval call (budget=%s spent=%s)", token_budget, spent)
                yield BUDGET_MID_REQUEST_MESSAGE
                yield f"\n[TOKENS]{json.dumps({'input': total_input_tokens, 'output': total_output_tokens, 'total': spent, 'model': NAVIGATION_MODEL, 'budget_exhausted': True})}"
                return
            try:
                _t = time.perf_counter()
                _nav_model, response = await _complete_resilient(
                    NAVIGATION_MODEL, "", NAVIGATION_FALLBACK_MODEL,
                    messages=messages,
                    tools=available_tools,
                    temperature=0.2,
                    metadata=_LLM_SCOPE,
                    **({"max_tokens": min(ANSWER_MAX_TOKENS, room)} if room is not None else {}),
                )
                _c = response.choices[0]
                logger.info("[timing] navigation call %.2fs model=%s finish=%s tool_calls=%d prompt_tokens=%s",
                            time.perf_counter() - _t, NAVIGATION_MODEL, _c.finish_reason,
                            len(getattr(_c.message, "tool_calls", None) or []),
                            getattr(getattr(response, "usage", None), "prompt_tokens", None))
            except Exception as e:
                logger.error("LLM retrieval call failed: %s", str(e))
                yield "I'm having trouble finding an answer right now. Please try again in a moment."
                return

            # Track retrieval tokens
            if hasattr(response, 'usage') and response.usage:
                total_input_tokens += response.usage.prompt_tokens or 0
                total_output_tokens += response.usage.completion_tokens or 0

            choice = response.choices[0]

            if choice.finish_reason == "tool_calls" and choice.message.tool_calls:
                # Only the OpenAI-standard fields. The navigation and answer
                # models can be different families, and a raw dump carries
                # provider extras (reasoning fields, annotations, refusal)
                # that make the next model return an empty completion.
                messages.append({
                    "role": "assistant",
                    "content": choice.message.content or "",
                    "tool_calls": [
                        {"id": tc.id, "type": "function",
                         "function": {"name": tc.function.name, "arguments": tc.function.arguments or "{}"}}
                        for tc in choice.message.tool_calls
                    ],
                })
                for tool_call in choice.message.tool_calls:
                    fn_name = tool_call.function.name
                    try:
                        fn_args = json.loads(tool_call.function.arguments or "{}")
                        if not isinstance(fn_args, dict):
                            raise ValueError("arguments must be an object")
                    except (ValueError, TypeError) as e:
                        messages.append({"role": "tool", "tool_call_id": tool_call.id,
                                         "content": json.dumps({"error": f"Malformed tool arguments: {e}. Send a JSON object."})})
                        continue
                    _t = time.perf_counter()
                    if fn_name in CONNECTOR_TOOL_NAMES:
                        result = await execute_connector_call(fn_name, connectors, fn_args)
                        src_name = str(fn_args.get("source_name") or "")
                        if src_name and any(c.get("name") == src_name for c in connectors):
                            tab = str(fn_args.get("tab") or "").strip()
                            _add_source(sources, {"type": "sheet", "id": src_name, "name": src_name, "detail": f"tab {tab}" if tab else ""})
                    else:
                        result = _execute_tool(client, fn_name, fn_args, sources)
                        if fn_name == "get_page_content":
                            docs_read.add(str(fn_args.get("doc_id", "")))
                        if fn_name == "get_page_content" and _source_entry(client, str(fn_args.get("doc_id", "")), "")["type"] == "website":
                            for pg in _pages_in(result):
                                if pg[0] not in [r[0] for r in read_pages]:
                                    read_pages.append(pg)
                    logger.info("[timing] tool %s %.2fs args=%s", fn_name, time.perf_counter() - _t, json.dumps(fn_args)[:160])
                    messages.append({
                        "role": "tool",
                        "tool_call_id": tool_call.id,
                        "content": result,
                    })
                    if fn_name != "get_document_structure" and not (fn_name == "get_connector_data" and not fn_args.get("tab") and not fn_args.get("search")):
                        tool_calls_made += 1
                continue
            nav_draft = (choice.message.content or "").strip()
            # The navigator is asked to say just READY once it has read
            # enough: a draft here costs 2-4 s and nobody sees it.
            if re.fullmatch(r"\W*ready\W*", nav_draft, re.I):
                nav_draft = ""
            # The model stopped without touching a single source although
            # there are sources to read. Left alone, the answer step then
            # writes "I'll open the agreement next" and stalls (it has no
            # tools). Send it back once with a plain instruction.
            if tool_calls_made == 0 and available_tools and not nudged and not _is_small_talk(question):
                nudged = True
                messages.append({
                    "role": "user",
                    "content": "You have not read any content yet — an outline or overview is not content. Use the tools now: "
                               "open the relevant section with get_page_content / get_document, or search the connected data, "
                               "then answer from what comes back. If the sources genuinely do not cover it, say so plainly.",
                })
                logger.info("[timing] navigation nudge: model stopped without reading")
                continue
            # It read something, but not the sections that match the question
            # (they sit in a document it never opened). One more push.
            unopened = [h for h in section_hints if h["doc_id"] not in docs_read]
            if unopened and not hint_nudged and not _is_small_talk(question):
                hint_nudged = True
                messages.append({
                    "role": "user",
                    "content": "Sections matching the question exist in a document you have not opened:\n"
                               + _hint_lines(unopened[:3])
                               + "\nOpen them with get_page_content now and answer from what they say. "
                                 "Only if they do not cover it, say so plainly.",
                })
                logger.info("[timing] navigation nudge: matching sections unopened in %s", sorted({h["doc_id"] for h in unopened}))
                continue
            break

    # Prompt caching on the system message. `cache_control` is an
    # Anthropic/Gemini convention — OpenAI caches automatically and rejects
    # unknown keys, so the message is left as a plain string for those models.
    answer_model_for_cache = chat_model or CHAT_MODEL_DEFAULT
    if (
        messages
        and messages[0]["role"] == "system"
        and not any(p in answer_model_for_cache for p in ("openai/", "gpt-"))
    ):
        messages[0] = {
            "role": "system",
            "content": [
                {"type": "text", "text": messages[0]["content"], "cache_control": {"type": "ephemeral"}}
            ],
        }

    # Generate the full answer first (non-streaming internally), then guard it,
    # then re-stream word-by-word to the caller. The customer sees a typing
    # indicator while we collect + validate, then words appear progressively.
    full_answer = ""
    answer_model = chat_model or CHAT_MODEL_DEFAULT
    spent = total_input_tokens + total_output_tokens
    room = _completion_room(token_budget, spent, _estimate_prompt_tokens(answer_model, messages))
    if room is not None and room < BUDGET_MIN_COMPLETION_TOKENS:
        logger.info("chat budget exhausted before answer call (budget=%s spent=%s)", token_budget, spent)
        yield BUDGET_MID_REQUEST_MESSAGE
        yield f"\n[TOKENS]{json.dumps({'input': total_input_tokens, 'output': total_output_tokens, 'total': spent, 'model': answer_model, 'budget_exhausted': True})}"
        return
    try:
        _t = time.perf_counter()
        answer_model, stream_response = await _complete_resilient(
            answer_model, "answer", ANSWER_FALLBACK_MODEL,
            messages=messages,
            temperature=0.3,
            stream=True,
            stream_options={"include_usage": True},
            metadata=_LLM_SCOPE,
            # Completion can never exceed what's left in the budget.
            max_tokens=min(ANSWER_MAX_TOKENS, room) if room is not None else ANSWER_MAX_TOKENS,
        )
        async for chunk in stream_response:
            if chunk.choices and chunk.choices[0].delta and chunk.choices[0].delta.content:
                full_answer += chunk.choices[0].delta.content
            if hasattr(chunk, 'usage') and chunk.usage:
                total_input_tokens += getattr(chunk.usage, 'prompt_tokens', 0) or 0
                total_output_tokens += getattr(chunk.usage, 'completion_tokens', 0) or 0
        logger.info("[timing] answer stream %.2fs model=%s chars=%d", time.perf_counter() - _t, answer_model, len(full_answer))
        if not full_answer.strip():
            # An empty completion must never reach the visitor. Retry once
            # with an explicit instruction; if still nothing, use what the
            # navigator drafted when it stopped (it had read the sources).
            logger.warning("[timing] empty answer from %s — retrying once", answer_model)
            answer_model, retry = await _complete_resilient(
                answer_model, "answer", ANSWER_FALLBACK_MODEL,
                messages=messages + [{"role": "user", "content": "Write the reply now, in plain prose, from the material above."}],
                temperature=0.3,
                metadata=_LLM_SCOPE,
                max_tokens=min(ANSWER_MAX_TOKENS, room) if room is not None else ANSWER_MAX_TOKENS,
            )
            full_answer = (retry.choices[0].message.content or "").strip()
            if getattr(retry, "usage", None):
                total_input_tokens += retry.usage.prompt_tokens or 0
                total_output_tokens += retry.usage.completion_tokens or 0
            if not full_answer and nav_draft:
                full_answer = nav_draft
                logger.warning("[timing] using navigator draft as the answer (%d chars)", len(nav_draft))
    except Exception as e:
        logger.error("LLM answer generation failed: %s", str(e))
        yield "I'm having trouble responding right now. Please try again in a moment."
        return

    # The answer step has no tools; a model that still "calls" one writes the
    # call (and an invented result) into the text. Never show that.
    full_answer = _strip_tool_json(full_answer)
    if not _is_small_talk(question):
        full_answer = _strip_leading_greeting(full_answer)
    # An answer drawn from a website page always ends with that page's link.
    # The prompt asks for it; this makes it certain. Nothing is added when the
    # reply already links, or when no crawled page was actually opened.
    if read_pages and full_answer.strip() and not re.search(r"https?://", full_answer):
        url, title = read_pages[0]
        label = title or url.replace("https://", "").replace("http://", "").rstrip("/")
        full_answer = full_answer.rstrip() + f"\n\nRead more: [{label}]({url})"
    full_answer = _fix_link_labels(full_answer)

    # Run the guard on the buffered draft
    _t = time.perf_counter()
    validated = await validate_response(full_answer, usage=side_usage)
    logger.info("[timing] guard %.2fs", time.perf_counter() - _t)

    # Re-stream validated answer word-by-word so the client gets a typing effect
    words = validated.split(" ")
    for i, word in enumerate(words):
        yield word if i == len(words) - 1 else word + " "
        await asyncio.sleep(0)  # yield control to the event loop between words

    # The answer is complete: tell the backend now (interim usage marker,
    # newline-terminated) so it can close the visitor's stream while the
    # memory write below runs. The final marker after it carries the full
    # bill, memory calls included.
    yield f"\n[TOKENS]{json.dumps({'input': total_input_tokens, 'output': total_output_tokens, 'total': total_input_tokens + total_output_tokens, 'model': answer_model, 'sources': sources[:12], 'interim': True})}\n"

    # Save the validated exchange to CTree for future conversation memory —
    # before the final usage marker, so its calls are in the bill.
    if validated:
        # The tree write can call a model; off the loop so one visitor's
        # memory update never stalls every other chat in this process.
        _t = time.perf_counter()
        await asyncio.to_thread(add_exchange, bot_id, session_id, question, validated, side_usage)
        logger.info("[timing] memory write %.2fs", time.perf_counter() - _t)
    total_input_tokens += side_usage["input"]
    total_output_tokens += side_usage["output"]

    # An answer given straight from the compiled knowledge summaries (no
    # document opened, no sheet queried) still has sources: the documents
    # whose summaries were in the prompt.
    if not sources and kb_context and kb_doc_slugs:
        by_slug = {safe_slug(str(d.get("doc_name") or ""), fallback="document"): (doc_id, d) for doc_id, d in client.documents.items()}
        for slug in kb_doc_slugs:
            doc_id, d = by_slug.get(slug, (slug, {}))
            name = str(d.get("doc_name") or slug.replace("-", " "))
            kind = "website" if name.endswith("(website)") or name.startswith("site-") else "document"
            _add_source(sources, {"type": kind, "id": doc_id, "name": name, "detail": "summary"})

    # Send exact token usage (and the sources consulted) as final marker
    yield f"\n[TOKENS]{json.dumps({'input': total_input_tokens, 'output': total_output_tokens, 'total': total_input_tokens + total_output_tokens, 'model': answer_model, 'sources': sources[:12]})}"
