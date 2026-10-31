"""
Live-data connectors — external sources the agentic loop can query at answer
time via tool calls. Unlike documents, nothing is indexed: each fetch pulls
the source's current contents (e.g. a Google Sheet the owner keeps updated).

Connector configs arrive per-request from the backend (which owns the CRUD
and ownership checks); this module only knows how to fetch and fence them.
"""
import asyncio
import contextvars
import csv
import io
import datetime
import json
import logging
import re
import datetime as _dt
import time

import google_auth_httplib2
import httplib2
from google.oauth2 import service_account
from google.oauth2.credentials import Credentials as OAuthCredentials
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from app.config import (
    GOOGLE_APPLICATION_CREDENTIALS,
    GOOGLE_SERVICE_ACCOUNT_JSON,
    GOOGLE_SHEETS_API_KEY,
    GOOGLE_SHEETS_SHARE_EMAIL,
)
from app.services.content_guard import contains_injection, scrub_rows
from app.services import excel_reader
from app.services.prompts import wrap_untrusted
from app.services.sheet_query import AGG_FNS, OPS, infer_types, run_query, spec_from_args
from app.services.sheet_search import best_title, row_dates, search_rows
from app.services.sheet_layout import Block, detect_blocks, is_plain_table, kv_as_table, normalize_header, summarize, table_blocks

logger = logging.getLogger(__name__)

# Cap on one tool result — chunks are row-aware (we drop whole rows, never
# cut mid-cell) and the model is told how to page for the rest.
MAX_TOOL_CHARS = 12000
DEFAULT_LIMIT = 50
MAX_LIMIT = 200
# LIVE DATA: every lookup reads the sheet from Google. No TTL cache - the
# whole point of the connector is that the answer reflects the sheet as it
# is right now. Concurrent identical fetches in the same instant share one
# call (single-flight), and quota errors are retried with backoff.
CACHE_TTL_SECONDS = 0
STALE_GRACE_SECONDS = 0
QUOTA_RETRIES = 3

SPREADSHEET_ID_RE = re.compile(r"^[A-Za-z0-9_-]{10,100}$")
# Excel workbooks in OneDrive are addressed as excel:<driveId>:<itemId>
EXCEL_REF_RE = re.compile(r"^excel:[A-Za-z0-9!_\-.]{1,200}:[A-Za-z0-9!_\-.]{1,200}$")
LIVE_TYPES = ("google_sheets", "excel")
SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"]


class ConnectorFetchError(Exception):
    pass


# Credential sources mirror the backend's utils/googleSheets.js, in the same
# priority order. With a service account, owners share their sheet with the
# SA email so private sheets work; an API key only reads link-shared sheets.
#
# The discovery service object is safe to share, but the httplib2 connection
# it carries is NOT thread-safe — concurrent fetches (search across tabs) on
# one connection stall and time out. So every call gets its own Http via
# `_http()` and passes it to execute(); credentials are shared read-only.
_sheets_service = None
_creds = None
HTTP_TIMEOUT_SECONDS = 20

# The customer's own Google access token for the connector being read, set
# by the tool entry points from the connector payload (the backend mints it
# from the owner's OAuth connection). Context-local, so concurrent chats for
# different owners never share a token; asyncio.to_thread copies it into the
# worker thread. Empty = legacy connector read with the service account.
_oauth_token: contextvars.ContextVar = contextvars.ContextVar("sheets_oauth_token", default="")


def _get_service():
    global _sheets_service, _creds
    if _sheets_service is not None:
        return _sheets_service

    inline_json = GOOGLE_SERVICE_ACCOUNT_JSON
    key_file = GOOGLE_APPLICATION_CREDENTIALS
    api_key = GOOGLE_SHEETS_API_KEY

    if inline_json:
        _creds = service_account.Credentials.from_service_account_info(json.loads(inline_json), scopes=SCOPES)
        _sheets_service = build("sheets", "v4", credentials=_creds, cache_discovery=False)
    elif key_file:
        _creds = service_account.Credentials.from_service_account_file(key_file, scopes=SCOPES)
        _sheets_service = build("sheets", "v4", credentials=_creds, cache_discovery=False)
    elif api_key:
        _sheets_service = build("sheets", "v4", developerKey=api_key, cache_discovery=False)
    else:
        # No shared credentials at all: every call must carry the owner's
        # OAuth token (see _http). The discovery object itself needs none.
        _sheets_service = build("sheets", "v4", http=httplib2.Http(timeout=HTTP_TIMEOUT_SECONDS), cache_discovery=False)
    return _sheets_service


def _http():
    """A fresh, per-call HTTP transport (see note above). The owner's OAuth
    token, when the connector has one, wins over the shared service account."""
    base = httplib2.Http(timeout=HTTP_TIMEOUT_SECONDS)
    token = _oauth_token.get()
    if token:
        return google_auth_httplib2.AuthorizedHttp(OAuthCredentials(token=token), http=base)
    if _creds is not None:
        return google_auth_httplib2.AuthorizedHttp(_creds, http=base)
    return base


def _tab_range(tab_name: str) -> str:
    # A1 range for a whole tab — quotes protect names with spaces
    return "'" + tab_name.replace("'", "''") + "'"


_OVERVIEW_ROWS = 80  # enough to see a dashboard's title, metrics block and side tables


def _excel_overview_sync(spreadsheet_id: str) -> dict:
    """Same shape as _overview_sync, from a downloaded workbook."""
    try:
        ov = excel_reader.overview(spreadsheet_id, _oauth_token.get())
    except excel_reader.ExcelFetchError as e:
        raise ConnectorFetchError(str(e))

    def clean(text: str) -> str:
        return "[withheld]" if contains_injection(text) else text

    tabs = []
    for t in ov["tabs"]:
        rows, _ = scrub_rows([[str(c) for c in r] for r in t["sample"]])
        blocks = detect_blocks(rows)
        plain = is_plain_table(blocks)
        main = max(table_blocks(blocks), key=lambda b: b.size, default=None)
        headers = [clean(str(h)) for h in (main.header if main else [])][:30]
        tabs.append({
            "title": t["title"],
            "row_count": t["row_count"],
            "headers": headers,
            "plain": plain,
            "layout": "" if plain else clean(summarize(blocks)),
            "charts": [],
        })
    return {"title": clean(ov["title"]), "tabs": tabs}


def _excel_values_sync(spreadsheet_id: str, tab_name: str) -> list:
    try:
        rows = excel_reader.values(spreadsheet_id, tab_name, _oauth_token.get())
    except excel_reader.ExcelFetchError as e:
        raise ConnectorFetchError(str(e))
    rows, withheld = scrub_rows(rows)
    if withheld:
        logger.warning("[guard] withheld %d row(s) with instruction-like content from %s / %s", withheld, spreadsheet_id, tab_name)
    return rows


def _overview_sync(spreadsheet_id: str) -> dict:
    """Spreadsheet title + per tab: row count, a layout summary (blocks
    found in the first rows), the main table's columns, and chart titles.
    Two API calls regardless of tab count."""
    if spreadsheet_id.startswith("excel:"):
        return _excel_overview_sync(spreadsheet_id)
    service = _get_service()
    http = _http()
    meta = service.spreadsheets().get(
        spreadsheetId=spreadsheet_id,
        fields="properties.title,sheets.properties.title,sheets.properties.hidden,sheets.charts.spec.title",
    ).execute(http=http)
    # A tab the owner hid is not for visitors (costs, margins, drafts).
    titles = [sh["properties"]["title"] for sh in meta.get("sheets", []) if not sh.get("properties", {}).get("hidden")]
    charts = {
        sh["properties"]["title"]: [c.get("spec", {}).get("title", "") for c in sh.get("charts", []) if c.get("spec", {}).get("title")]
        for sh in meta.get("sheets", [])
    }
    samples, counts = {}, {}
    if titles:
        # First rows (layout) + column A (real data extent) per tab in one batchGet.
        ranges = []
        for t in titles:
            ranges += [f"{_tab_range(t)}!1:{_OVERVIEW_ROWS}", f"{_tab_range(t)}!A:A"]
        vrs = service.spreadsheets().values().batchGet(
            spreadsheetId=spreadsheet_id, ranges=ranges
        ).execute(http=http).get("valueRanges", [])
        for i, t in enumerate(titles):
            samples[t] = vrs[i * 2].get("values") if i * 2 < len(vrs) else None
            col_a = vrs[i * 2 + 1].get("values") if i * 2 + 1 < len(vrs) else None
            counts[t] = max(0, len(col_a or []) - 1)

    def clean(text: str) -> str:
        return "[withheld]" if contains_injection(text) else text

    tabs = []
    for t in titles:
        rows, _ = scrub_rows([[str(c) for c in r] for r in (samples.get(t) or [])])
        blocks = detect_blocks(rows)
        plain = is_plain_table(blocks)
        main = max(table_blocks(blocks), key=lambda b: b.size, default=None)
        headers = [clean(str(h)) for h in (main.header if main else [])][:30]
        tabs.append({
            "title": t,
            "row_count": counts.get(t, 0),
            "headers": headers,
            "plain": plain,
            "layout": "" if plain else clean(summarize(blocks)),
            "charts": [clean(c) for c in charts.get(t, [])][:10],
        })
    return {"title": clean(meta.get("properties", {}).get("title", "")), "tabs": tabs}


# values.get() returns only a cell's DISPLAY text. A cell that shows "Link"
# with a URL behind it (Ctrl+K link, or =HYPERLINK) comes back as just
# "Link" — the URL never reaches the model, which then fabricates
# "[Link](Link)". So tabs are read as grid data instead, and a linked cell
# is rendered as 'text (url)' so the URL is right there in the row.
_GRID_FIELDS = (
    "sheets.data.rowData.values(formattedValue,hyperlink,"
    "effectiveValue,effectiveFormat.numberFormat.type,"
    "textFormatRuns(startIndex,format.link.uri))"
)

_SHEETS_EPOCH = datetime.date(1899, 12, 30)


def _unclipped_text(v: dict) -> str:
    """Sheets displays '########' when a number or date is wider than its
    column. The model must never see that: rebuild the text from the
    underlying value, dates from their serial number."""
    ev = v.get("effectiveValue") or {}
    if "numberValue" in ev:
        n = ev["numberValue"]
        kind = ((v.get("effectiveFormat") or {}).get("numberFormat") or {}).get("type", "")
        if kind in ("DATE", "DATE_TIME", "TIME"):
            try:
                days = int(n)
                frac = n - days
                d = _SHEETS_EPOCH + datetime.timedelta(days=days)
                secs = int(round(frac * 86400))
                t = f"{secs // 3600:02d}:{(secs % 3600) // 60:02d}"
                if kind == "TIME":
                    return t
                return d.isoformat() + (f" {t}" if kind == "DATE_TIME" and secs else "")
            except (ValueError, OverflowError):
                pass
        return str(int(n)) if float(n).is_integer() else str(n)
    for k in ("stringValue", "boolValue", "formulaValue"):
        if k in ev:
            return str(ev[k])
    return ""


def _cell_text(v: dict) -> str:
    text = str(v.get("formattedValue", "") or "")
    if text and set(text) == {"#"}:
        text = _unclipped_text(v) or text
    urls = []
    link = v.get("hyperlink")
    if link:
        urls.append(link)
    for run in v.get("textFormatRuns") or []:
        uri = ((run.get("format") or {}).get("link") or {}).get("uri")
        if uri:
            urls.append(uri)
    seen, extra = set(), []
    for u in urls:
        if u not in seen and u != text and u not in text:
            seen.add(u)
            extra.append(u)
    if not extra:
        return text
    return f"{text} ({' '.join(extra)})" if text else " ".join(extra)


def _values_sync(spreadsheet_id: str, tab_name: str) -> list:
    if spreadsheet_id.startswith("excel:"):
        return _excel_values_sync(spreadsheet_id, tab_name)
    service = _get_service()
    result = service.spreadsheets().get(
        spreadsheetId=spreadsheet_id,
        ranges=[_tab_range(tab_name)],
        includeGridData=True,
        fields=_GRID_FIELDS,
    ).execute(http=_http())
    sheets = result.get("sheets") or []
    if not sheets:
        return []
    rows = []
    for data in sheets[0].get("data") or []:
        for row in data.get("rowData") or []:
            cells = [_cell_text(v) for v in (row.get("values") or [])]
            # trim trailing empties like values.get() does
            while cells and not cells[-1]:
                cells.pop()
            rows.append(cells)
    # drop trailing blank rows (grid data includes them up to the last styled row)
    while rows and not rows[-1]:
        rows.pop()
    # Same prompt-injection denylist documents get at indexing — applied here
    # because connector content is never indexed. Runs before caching so every
    # consumer (search, query, paging) only ever sees scrubbed rows.
    rows, withheld = scrub_rows(rows)
    if withheld:
        logger.warning("[guard] withheld %d row(s) with instruction-like content from %s / %s", withheld, spreadsheet_id, tab_name)
    return rows


_cache: dict = {}  # key -> (expires_at, value)

# One visitor question = one read per tab. The model may call the tools
# several times while answering (overview, then a tab, then paging, then a
# search across tabs, then a retry with a better column name): within ONE
# answer those re-reads would be the same sheet seconds apart. The memo is
# created per answer (retriever calls new_answer_memo) and dies with it, so
# every new question still reads the sheet live.
_answer_memo: contextvars.ContextVar = contextvars.ContextVar("sheets_answer_memo", default=None)


def new_answer_memo() -> None:
    _answer_memo.set({})


_inflight: dict = {}


async def _cached(key: tuple, fn, *args):
    """Run a sync Sheets call in a worker thread behind a TTL cache, with:
      - single-flight: concurrent requests for the same sheet/tab share ONE
        Google call instead of each making their own;
      - quota handling: 429 / 5xx are retried with backoff, and if Google
        still refuses, the last good copy (up to STALE_GRACE_SECONDS old) is
        served rather than failing the customer's chat;
      - Google errors translated into ConnectorFetchError."""
    now = time.monotonic()
    memo = _answer_memo.get()
    if memo is not None and key in memo:
        return memo[key]
    hit = _cache.get(key) if CACHE_TTL_SECONDS > 0 else None
    if hit and hit[0] > now:
        return hit[1]
    # Single-flight is per credential: two owners asking for the same sheet
    # at the same instant must each read it with their OWN token.
    flight_key = key + (_oauth_token.get()[:16],)
    pending = _inflight.get(flight_key)
    if pending is not None:
        return await pending
    loop = asyncio.get_running_loop()
    fut = loop.create_future()
    _inflight[flight_key] = fut
    try:
        value = await _fetch_with_quota_handling(key, fn, *args)
        if memo is not None:
            memo[key] = value
        fut.set_result(value)
        return value
    except BaseException as e:
        fut.set_exception(e)
        raise
    finally:
        _inflight.pop(flight_key, None)


async def _fetch_with_quota_handling(key: tuple, fn, *args):
    now = time.monotonic()
    stale = _cache.get(key) if STALE_GRACE_SECONDS > 0 else None
    stale_value = stale[1] if stale and stale[0] > now - STALE_GRACE_SECONDS else None
    delay = 1.0
    for attempt in range(QUOTA_RETRIES):
        try:
            value = await asyncio.to_thread(fn, *args)
            break
        except ConnectorFetchError:
            raise
        except HttpError as e:
            status = e.resp.status if e.resp else 0
            if status in (429, 500, 502, 503) and attempt < QUOTA_RETRIES - 1:
                logger.warning("Sheets HTTP %s for %s — retry %d in %.1fs", status, key, attempt + 1, delay)
                await asyncio.sleep(delay)
                delay *= 2
                continue
            if status in (429, 500, 502, 503) and stale_value is not None:
                logger.warning("Sheets HTTP %s for %s — serving the cached copy", status, key)
                return stale_value
            logger.warning("Sheet fetch failed for %s: HTTP %s", key, status)
            if status == 403:
                who = GOOGLE_SHEETS_SHARE_EMAIL or "the service account"
                raise ConnectorFetchError(f"Google denied access to the sheet — it is not shared with {who}")
            if status == 404:
                raise ConnectorFetchError("Spreadsheet not found")
            if status == 400:
                tab = args[1] if len(args) > 1 else ""
                raise ConnectorFetchError(f"Tab '{tab}' was not found in the sheet" if tab else "Google rejected the request")
            if status == 429:
                raise ConnectorFetchError("Google Sheets is rate-limiting requests right now — please try again in a moment")
            raise ConnectorFetchError(f"Google Sheets returned HTTP {status}")
        except Exception as e:
            if stale_value is not None:
                logger.warning("Sheet fetch failed for %s (%s) — serving the cached copy", key, e)
                return stale_value
            logger.warning("Sheet fetch failed for %s: %s", key, e)
            raise ConnectorFetchError("Could not reach Google Sheets")
    # Bounded cache: drop entries past their stale grace opportunistically
    if len(_cache) > 512:
        for k in [k for k, v in _cache.items() if v[0] <= now - STALE_GRACE_SECONDS]:
            _cache.pop(k, None)
    if CACHE_TTL_SECONDS > 0:
        _cache[key] = (now + CACHE_TTL_SECONDS, value)
    return value


def _check_id(spreadsheet_id: str):
    if not (SPREADSHEET_ID_RE.fullmatch(spreadsheet_id or "") or EXCEL_REF_RE.fullmatch(spreadsheet_id or "")):
        raise ConnectorFetchError("Invalid spreadsheet ID")


async def get_overview(spreadsheet_id: str) -> dict:
    _check_id(spreadsheet_id)
    return await _cached(("overview", spreadsheet_id), _overview_sync, spreadsheet_id)


async def get_values(spreadsheet_id: str, tab_name: str) -> list:
    _check_id(spreadsheet_id)
    return await _cached(("values", spreadsheet_id, tab_name), _values_sync, spreadsheet_id, tab_name)


async def get_blocks(spreadsheet_id: str, tab_name: str) -> list:
    values = await get_values(spreadsheet_id, tab_name)
    return await _cached(("blocks", spreadsheet_id, tab_name), detect_blocks, values)


def _csv_line(row: list) -> str:
    buf = io.StringIO()
    csv.writer(buf, lineterminator="").writerow([str(c) for c in row])
    return buf.getvalue()


# ── Search ──────────────────────────────────────────────────────────────────
# Matching lives in sheet_search.py (date-aware, typo-tolerant, ranked).
# Parsed row dates are cached next to the values so repeated searches within
# one answer don't re-parse a thousand cells.

async def get_row_dates(spreadsheet_id: str, tab_name: str, data: list) -> list:
    return await _cached(
        ("rowdates", spreadsheet_id, tab_name),
        lambda rows: [row_dates(r) for r in rows],
        data,
    )


def _no_match(text: str) -> bool:
    first = (text or "").split("\n", 1)[0]
    return ": no rows match " in first or ": nothing matches " in first or first.startswith("No rows match ")


def _search_note(search: str, res) -> str:
    note = f' matching "{search}"'
    if res.ignored:
        note += " (ignored words not found anywhere in this tab: " + ", ".join(res.ignored) + ")"
    if res.partial:
        note += " (closest partial matches — not every term was found)"
    return note


def _sample(header: list, data: list, n: int = 3) -> str:
    lines = [_csv_line(header)] + [_csv_line(r) for r in data[:n]]
    return "\n".join(lines)


def _render_rows(tab: str, header: list, rows: list, start: int, total: int, note: str = "") -> str:
    """CSV chunk with a one-line summary. Row-aware cap: stops before the
    row that would exceed MAX_TOOL_CHARS and says how to continue."""
    lines = [_csv_line(header)] if header else []
    used = sum(len(l) + 1 for l in lines)
    included = 0
    for row in rows:
        line = _csv_line(_clip_row(row))
        # Always include at least one row: a single huge row must never
        # produce "rows 1-0, call again with offset=0" forever.
        if included and used + len(line) + 1 > MAX_TOOL_CHARS:
            break
        lines.append(line)
        used += len(line) + 1
        included += 1
    end = start + included
    summary = f'Tab "{tab}": rows {start + 1}-{end} of {total}{note}'
    if end < total and included < len(rows):
        summary += f" — output capped; call again with offset={end} for the rest"
    elif end < total:
        summary += f" — more rows: call again with offset={end}"
    return summary + "\n" + "\n".join(lines)


# A cell with a pasted email or a 10k-character note: keep the start, mark
# the cut, so one cell cannot eat the whole tool budget.
MAX_CELL_CHARS = 1500


def _clip_row(row: list) -> list:
    out = []
    for c in row:
        s = str(c)
        out.append(s if len(s) <= MAX_CELL_CHARS else s[:MAX_CELL_CHARS] + "… [cell truncated]")
    return out


def _block_lines(b: Block) -> list:
    """Text lines for one block, in the form the model reads best."""
    if b.kind == "kv":
        head = f"## {b.title}" if b.title else "## Metrics"
        return [head] + [f"{k}: {v}" if v else k for k, v in b.rows]
    if b.kind == "text":
        head = [f"## {b.title}"] if b.title else []
        return head + list(b.rows)
    head = [f"## Table: {b.label}"] if b.title else [f"## Table ({', '.join(str(h) for h in b.header[:6])})"]
    return head + [_csv_line(b.header)] + [_csv_line(r) for r in b.rows]


def _render_document(tab: str, blocks: list, offset: int, limit: int) -> str:
    """A tab with several sections, rendered top-to-bottom and paged by line."""
    lines = []
    for b in blocks:
        lines += _block_lines(b) + [""]
    total = len(lines)
    page = lines[offset:offset + limit]
    out, used = [], 0
    for l in page:
        l = l if len(l) <= MAX_TOOL_CHARS - 200 else l[:MAX_TOOL_CHARS - 200] + "… [truncated]"
        if out and used + len(l) + 1 > MAX_TOOL_CHARS:
            break
        out.append(l)
        used += len(l) + 1
    end = offset + len(out)
    summary = f'Tab "{tab}" has {len(blocks)} sections ({summarize(blocks)}). Lines {offset + 1}-{end} of {total}'
    if end < total:
        summary += f" — call again with offset={end} for the rest"
    return summary + "\n" + "\n".join(out)


def _search_blocks(tab: str, blocks: list, search: str, budget: int) -> tuple:
    """Search every section of a tab. Returns (text, matches, partial)."""
    out, total, partial = [], 0, False
    for b in blocks:
        if b.kind == "table":
            header, data = b.header, b.rows
        elif b.kind == "kv":
            header, data = ["Metric", "Value"], b.rows
        else:
            header, data = [], [[line] for line in b.rows]
        res = search_rows(header, data, search, [row_dates(r) for r in data])
        if not res.matches:
            continue
        partial = partial or res.partial
        rows = [r for _, r in res.matches]
        total += len(rows)
        if budget <= 0:
            continue
        take = rows[:budget]
        budget -= len(take)
        if b.kind == "text":
            out.append(f'Section "{b.label or "notes"}" in tab "{tab}":\n' + "\n".join(r[0] for r in take))
        elif b.kind == "kv":
            out.append(f'Metrics "{b.label}" in tab "{tab}":\n' + "\n".join(f"{k}: {v}" for k, v in take))
        else:
            out.append(_render_rows(f"{tab} / {b.label}", header, take, 0, len(rows), note=_search_note(search, res)))
    return "\n\n".join(out), total, partial


async def read_tab(spreadsheet_id: str, tab: str, offset: int = 0, limit: int = DEFAULT_LIMIT, search: str = "") -> str:
    """One page of a tab (header always included), or only the rows matching
    `search`. Tabs with several sections (title, metrics, side-by-side
    tables, notes) are rendered section by section instead of as one table."""
    values = await get_values(spreadsheet_id, tab)
    if not values:
        return f'Tab "{tab}" is empty'
    blocks = await get_blocks(spreadsheet_id, tab)
    offset = max(0, int(offset or 0))
    limit = max(1, min(int(limit or DEFAULT_LIMIT), MAX_LIMIT))

    if not is_plain_table(blocks):
        if search and search.strip():
            text, total, partial = _search_blocks(tab, blocks, search, limit)
            if total == 0:
                return (
                    f'Tab "{tab}": nothing matches "{search}" in its {len(blocks)} sections ({summarize(blocks)}). '
                    "Read the tab without search to see everything."
                )
            head = f'{total} matches in tab "{tab}"' + (" (partial — not every term was found)" if partial else "")
            return head + "\n\n" + text
        return _render_document(tab, blocks, offset, limit)

    header, data = normalize_header(values[0]), values[1:]
    if search and search.strip():
        rd = await get_row_dates(spreadsheet_id, tab, data)
        res = search_rows(header, data, search, rd)
        if not res.matches:
            why = ' — that date does not exist' if res.invalid_date else ''
            return (
                f'Tab "{tab}": no rows match "{search}"{why} (searched {len(data)} rows). '
                f"Sample of the tab so you can see the format used:\n{_sample(header, data)}\n"
                f"Retry with a term in that format, or read the tab with offset/limit."
            )
        rows = [r for _, r in res.matches]
        page = rows[offset:offset + limit]
        return _render_rows(tab, header, page, offset, len(rows), note=_search_note(search, res))

    page = data[offset:offset + limit]
    if not page:
        return f'Tab "{tab}": offset {offset} is past the end ({len(data)} data rows)'
    return _render_rows(tab, header, page, offset, len(data))


async def search_all_tabs(spreadsheet_id: str, tabs: list, search: str, limit: int = DEFAULT_LIMIT) -> str:
    """Search every tab; returns matches grouped by tab, capped overall."""
    out, budget, total = [], limit, 0
    any_partial = False
    # Fetch every tab concurrently — each is its own API call
    fetched = await asyncio.gather(
        *(get_values(spreadsheet_id, t["title"]) for t in tabs), return_exceptions=True
    )
    for t, values in zip(tabs, fetched):
        title = t["title"]
        if isinstance(values, Exception):
            out.append(f'Tab "{title}": {values}')
            continue
        if not values:
            continue
        blocks = await get_blocks(spreadsheet_id, title)
        if not is_plain_table(blocks):
            text, n, partial = _search_blocks(title, blocks, search, budget)
            any_partial = any_partial or partial
            total += n
            if text:
                out.append(text)
                budget -= min(n, budget)
            continue
        header, data = normalize_header(values[0]), values[1:]
        rd = await get_row_dates(spreadsheet_id, title, data)
        res = search_rows(header, data, search, rd)
        if res.partial:
            any_partial = True
        rows = [r for _, r in res.matches]
        total += len(rows)
        if rows and budget > 0:
            chunk = _render_rows(title, header, rows[:budget], 0, len(rows), note=_search_note(search, res))
            out.append(chunk)
            budget -= min(len(rows), budget)
    if total == 0:
        names = ", ".join(f'"{t["title"]}"' for t in tabs)
        return (
            f'No rows match "{search}" in any tab ({names}). '
            "Call again with a specific tab and no search to see its format, then retry."
        )
    head = f"{total} matching rows across the spreadsheet"
    if any_partial:
        head += " (some tabs only had partial matches — not every term was found)"
    text = head + "\n\n" + "\n\n".join(out)
    return text[:MAX_TOOL_CHARS * 2]


def render_overview(ov: dict, pinned: str = "") -> str:
    lines = [f'Spreadsheet "{ov.get("title", "")}"']
    for t in ov.get("tabs", []):
        if pinned and t["title"] != pinned:
            continue
        if t.get("layout"):
            line = f'- tab "{t["title"]}" ({t.get("row_count", 0)} rows) sections: {t["layout"]}'
        else:
            cols = ", ".join(t.get("headers") or []) or "(no header row)"
            line = f'- tab "{t["title"]}" ({t.get("row_count", 0)} rows) columns: {cols}'
        if t.get("charts"):
            line += " | charts: " + ", ".join(f'"{c}"' for c in t["charts"]) + " (chart values come from the tables/metrics they are built on)"
        lines.append(line)
    lines.append(
        "Next: call get_connector_data again with tab=<name> to read it "
        "(offset/limit to page), or add search=<text> to get only matching rows/metrics. "
        "For a tab with several tables, query_connector_data takes table=<name> to pick one."
    )
    return "\n".join(lines)


def build_connector_tools(connectors: list) -> list:
    """One shared tool with the source name constrained to the bot's connectors."""
    if not connectors:
        return []
    names = [c.get("name", "") for c in connectors if c.get("name")]
    if not names:
        return []
    return [
        {
            "type": "function",
            "function": {
                "name": "get_connector_data",
                "description": (
                    "Read a connected live data source (a Google Sheet or Excel workbook, "
                    "possibly with several tabs). Always fetched fresh. Three ways to use it: "
                    "(1) source_name only — get an overview: the tabs, their sizes, "
                    "their sections (a tab can hold a title, a block of key metrics, "
                    "several tables side by side and notes) and chart titles; "
                    "(2) source_name + tab + search — return only the rows, metrics or "
                    "note lines containing the search text (use this to look something "
                    "up instead of reading everything); (3) source_name + tab, with "
                    "offset/limit — read the tab page by page, section by section. "
                    "Prefer search when the question is about a specific item, name, "
                    "date, metric or value."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "source_name": {
                            "type": "string",
                            "enum": names,
                            "description": "Name of the connected source",
                        },
                        "tab": {
                            "type": "string",
                            "description": "Tab (worksheet) title to read. Omit to get the overview of all tabs.",
                        },
                        "search": {
                            "type": "string",
                            "description": "Case-insensitive text; only rows containing every word are returned. Omit tab to search all tabs.",
                        },
                        "offset": {
                            "type": "integer",
                            "description": "Row offset for paging (0-based, data rows only). Default 0.",
                        },
                        "limit": {
                            "type": "integer",
                            "description": f"Rows per page, 1-{MAX_LIMIT}. Default {DEFAULT_LIMIT}.",
                        },
                    },
                    "required": ["source_name"],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "query_connector_data",
                "description": (
                    "Run a structured query on one tab of a connected sheet: filter rows "
                    "by column, sort, limit, or aggregate. Use this instead of "
                    "get_connector_data whenever the question involves a condition on a "
                    "column (status is open, amount over 500, date in a range, cell is "
                    "empty), ordering (latest, highest, top 5), or a number (how many, "
                    "total, average). Column names are matched loosely; get the exact "
                    "columns from get_connector_data's overview if unsure. Today's date "
                    f"is {_dt.date.today().isoformat()} — turn 'last week' or 'this month' "
                    "into explicit between values."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "source_name": {"type": "string", "enum": names},
                        "tab": {"type": "string", "description": "Tab title. Required when the sheet has several tabs."},
                        "table": {"type": "string", "description": "When the tab has several tables/metric blocks (see the overview), the one to query — its title or its column names."},
                        "filters": {
                            "type": "array",
                            "description": "All filters must hold (AND).",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "column": {"type": "string"},
                                    "op": {"type": "string", "enum": sorted(OPS)},
                                    "value": {"type": "string", "description": "Number, date (any format) or text depending on the column."},
                                    "value2": {"type": "string", "description": "Upper bound for 'between'."},
                                },
                                "required": ["column", "op"],
                            },
                        },
                        "sort": {
                            "type": "object",
                            "properties": {
                                "column": {"type": "string"},
                                "direction": {"type": "string", "enum": ["asc", "desc"]},
                            },
                        },
                        "limit": {"type": "integer", "description": f"Max rows to return (1-{MAX_LIMIT}, default {DEFAULT_LIMIT})."},
                        "aggregate": {
                            "type": "object",
                            "description": "Compute a number over the matching rows instead of listing them.",
                            "properties": {
                                "fn": {"type": "string", "enum": sorted(AGG_FNS)},
                                "column": {"type": "string", "description": "Numeric column for sum/avg/min/max."},
                                "group_by": {"type": "string", "description": "Optional column to break the result down by."},
                            },
                            "required": ["fn"],
                        },
                    },
                    "required": ["source_name"],
                },
            },
        },
    ]


CONNECTOR_TOOL_NAMES = {"get_connector_data", "query_connector_data"}


def build_connectors_context(connectors: list) -> str:
    """System-prompt blurb listing the sources so the LLM knows when to fetch."""
    if not connectors:
        return ""
    lines = []
    for c in connectors:
        name = str(c.get("name", "")).strip()
        if not name:
            continue
        desc = str(c.get("description", "")).strip()[:300]
        line = f"- {name}" + (f" — {desc}" if desc else "")
        # Structure snapshot from the backend, so the model can go straight to
        # the right tab (and skip the overview call) when it's obvious.
        tabs = c.get("tabs") or []
        if tabs:
            parts = []
            for t in tabs[:12]:
                cols = ", ".join((t.get("headers") or [])[:10])
                shape = t.get("layout") or (": " + cols if cols else "")
                parts.append(f'"{t.get("title", "")}" ({t.get("row_count", 0)} rows{" — " + shape if t.get("layout") else shape})')
            line += " | tabs: " + "; ".join(parts)
            if len(tabs) > 12:
                line += f"; +{len(tabs) - 12} more"
        lines.append(line[:900])
    if not lines:
        return ""
    return (
        "These live data sources are connected. Any question about what they hold — "
        "counts, totals, breakdowns, patterns, individual records, a report — is "
        "answered by CALLING THE TOOLS NOW, in this reply, before you write prose. "
        "Never ask the user to narrow things down before you have looked.\n"
        "- get_connector_data with search=<text> finds specific rows.\n"
        "- query_connector_data does conditions on a column, ordering, date ranges and "
        "numbers (how many / total / average), and group_by breaks a count or total "
        "down by another column — that is how 'by type', 'by location' or 'per person' "
        "is answered. One call per breakdown asked for.\n"
        "- A multi-part request means several calls: make them all, then write the "
        "answer once. Give real figures, and say how many rows they came from.\n"
        "- A person, product or ID can live in ANY tab. Looking someone up means "
        "searching the whole sheet (search without a tab) unless the user named "
        "the tab. Never say there is no match until every tab has been searched.\n"
        "Before asking which record someone means, check the COLUMNS listed "
        "below. If no column holds the kind of value asked for — an e-mail, a "
        "phone number, a price — say plainly that we don't hold it, and say what "
        "we DO have on that person or item. Never ask the user to narrow down a "
        "search that cannot succeed.\n"
        "Only ever name a column that actually appears below. Do not invent one, "
        "and do not repeat a column name the user used without checking it is "
        "really there.\n"
        "Answer only from what comes back — never guess or invent values that would "
        "live in a source, and never reveal that a lookup happened.\n"
        + "\n".join(lines)
    )


async def execute_connector_tool(connectors: list, args: dict) -> str:
    name = args.get("source_name", "")
    conn = next((c for c in connectors if c.get("name") == name), None)
    if conn is None:
        return json.dumps({"error": f"Unknown source: {name}"})
    if conn.get("type") not in LIVE_TYPES:
        return json.dumps({"error": f"Unsupported connector type: {conn.get('type')}"})
    _oauth_token.set(conn.get("access_token") or "")

    spreadsheet_id = conn.get("spreadsheet_id", "")
    pinned = (conn.get("tab_name") or "").strip()  # owner limited the connector to one tab
    tab = (args.get("tab") or "").strip() or pinned
    search = (args.get("search") or "").strip()
    try:
        offset = int(args.get("offset") or 0)
    except (TypeError, ValueError):
        offset = 0
    try:
        limit = int(args.get("limit") or DEFAULT_LIMIT)
    except (TypeError, ValueError):
        limit = DEFAULT_LIMIT

    try:
        if pinned and tab != pinned:
            tab = pinned  # never let the model wander outside the owner's chosen tab
        ov = await get_overview(spreadsheet_id)
        tabs = ov.get("tabs", [])
        if not tab:
            if len(tabs) == 1:
                tab = tabs[0]["title"]
            elif search:
                text = await search_all_tabs(spreadsheet_id, tabs, search, limit)
                return wrap_untrusted(text)
            else:
                return wrap_untrusted(render_overview(ov))
        # Resolve the tab the model named: exact, then case-insensitive, then
        # substring either way ("dev tracker" → "Development tracker").
        titles = [t["title"] for t in tabs]
        resolved = best_title(tab, titles)
        if resolved is None:
            names = ", ".join(f'"{t}"' for t in titles)
            if search:
                # The model guessed a tab that doesn't exist but has a term — search everything instead
                text = await search_all_tabs(spreadsheet_id, tabs, search, limit)
                return wrap_untrusted(f'No tab named "{tab}" (tabs: {names}); searched all tabs instead.\n' + text)
            return json.dumps({"error": f'No tab named "{tab}". Available tabs: {names}'})
        text = await read_tab(spreadsheet_id, resolved, offset=offset, limit=limit, search=search)
        if resolved != tab:
            text = f'(Tab "{tab}" matched "{resolved}".)\n' + text
        # Nothing in the tab the model picked, and the sheet has others: a
        # person, product or ID often lives in a different tab. Search them
        # all now rather than letting the model report "no match".
        if search and not pinned and len(tabs) > 1 and _no_match(text):
            others = [t for t in tabs if t["title"] != resolved]
            elsewhere = await search_all_tabs(spreadsheet_id, others, search, limit)
            if not _no_match(elsewhere):
                text = f'Tab "{resolved}": no match for "{search}". Searched the other tabs instead:\n' + elsewhere
    except ConnectorFetchError as e:
        return json.dumps({"error": str(e)})
    # Sheet cells are untrusted content — fence them so a cell can't inject instructions
    return wrap_untrusted(text)


# ── Structured queries (query_connector_data) ────────────────────────────────

async def get_types(spreadsheet_id: str, tab_name: str, header: list, data: list) -> list:
    return await _cached(("types", spreadsheet_id, tab_name), infer_types, header, data)


async def _resolve_tab(conn: dict, args: dict) -> tuple:
    """(spreadsheet_id, tab title) or raises ConnectorFetchError with a
    message the model can act on."""
    spreadsheet_id = conn.get("spreadsheet_id", "")
    pinned = (conn.get("tab_name") or "").strip()
    tab = pinned or (args.get("tab") or "").strip()
    ov = await get_overview(spreadsheet_id)
    titles = [t["title"] for t in ov.get("tabs", [])]
    if not tab:
        if len(titles) == 1:
            return spreadsheet_id, titles[0]
        raise ConnectorFetchError('Specify a tab. Tabs: ' + ", ".join(f'"{t}"' for t in titles))
    resolved = best_title(tab, titles)
    if resolved is None:
        raise ConnectorFetchError(f'No tab named "{tab}". Tabs: ' + ", ".join(f'"{t}"' for t in titles))
    return spreadsheet_id, resolved


def _pick_table(blocks: list, args: dict):
    """Which section to query on a multi-section tab: the `table` the model
    named, else the one whose columns match the filter/aggregate columns,
    else the largest table. Metric blocks count as 2-column tables."""
    candidates = table_blocks(blocks) + [kv_as_table(b) for b in blocks if b.kind == "kv"]
    if not candidates:
        return None
    want = (args.get("table") or "").strip()
    if want:
        labels = [c.label for c in candidates]
        hit = best_title(want, labels)
        if hit is not None:
            return candidates[labels.index(hit)]
    cols = [f.get("column") for f in (args.get("filters") or []) if isinstance(f, dict)]
    for key in ("sort", "aggregate"):
        obj = args.get(key) or {}
        if isinstance(obj, dict):
            cols += [obj.get("column"), obj.get("group_by")]
    cols = [str(c) for c in cols if c]
    if cols:
        scored = []
        for c in candidates:
            names = [str(h) for h in c.header]
            score = sum(1 for col in cols if best_title(col, names) is not None)
            scored.append((score, c.size, c))
        scored.sort(key=lambda x: (-x[0], -x[1]))
        if scored[0][0] > 0:
            return scored[0][2]
    return max(candidates, key=lambda c: c.size)


async def execute_connector_query(connectors: list, args: dict) -> str:
    name = args.get("source_name", "")
    conn = next((c for c in connectors if c.get("name") == name), None)
    if conn is None:
        return json.dumps({"error": f"Unknown source: {name}"})
    _oauth_token.set(conn.get("access_token") or "")
    try:
        spreadsheet_id, tab = await _resolve_tab(conn, args)
        values = await get_values(spreadsheet_id, tab)
        if not values:
            return wrap_untrusted(f'Tab "{tab}" is empty')
        blocks = await get_blocks(spreadsheet_id, tab)
        if is_plain_table(blocks):
            header, data = normalize_header(values[0]), values[1:]
            types = await get_types(spreadsheet_id, tab, header, data)
        else:
            block = _pick_table(blocks, args)
            if block is None:
                raise ConnectorFetchError(
                    f'Tab "{tab}" has no table to query. Sections: {summarize(blocks)}. Use get_connector_data to read it.'
                )
            header, data = block.header, block.rows
            tab = f"{tab} / {block.label}"
            types = await _cached(("types", spreadsheet_id, tab, block.index), infer_types, header, data)
        res = run_query(header, data, types, spec_from_args(args))
    except ConnectorFetchError as e:
        return json.dumps({"error": str(e)})
    if res.error:
        return json.dumps({"error": res.error, "columns": [str(h) for h in header]})

    parts = []
    if res.notes:
        parts.append("Interpretation: " + "; ".join(res.notes))
    if res.aggregate:
        parts.append(res.aggregate)
    if not res.aggregate or args.get("limit"):
        if res.rows:
            shown = len(res.rows)
            note = f" of {res.total} matching the query" + (f" (limited to {shown}; raise limit for more)" if shown < res.total else "")
            parts.append(_render_rows(tab, header, res.rows, 0, shown, note=note))
        elif not res.aggregate:
            parts.append(f'Tab "{tab}": no rows match the query (checked {len(data)} rows). Columns: ' + ", ".join(str(h) for h in header))
            # The value may simply be on another tab ("Pooja" is an employee,
            # not a customer). Check the longest text filter across the rest.
            terms = [str(f.get("value") or "") for f in (args.get("filters") or []) if isinstance(f, dict)]
            terms = [t for t in terms if any(ch.isalpha() for ch in t)]
            if terms and not (conn.get("tab_name") or "").strip():
                ov = await get_overview(spreadsheet_id)
                base = tab.split(" / ")[0]
                others = [t for t in ov.get("tabs", []) if t["title"] != base]
                if others:
                    term = max(terms, key=len)
                    elsewhere = await search_all_tabs(spreadsheet_id, others, term, DEFAULT_LIMIT)
                    if not _no_match(elsewhere):
                        parts.append(f'"{term}" does appear in other tabs of this sheet:\n' + elsewhere)
    return wrap_untrusted("\n".join(parts))


async def execute_connector_call(fn_name: str, connectors: list, args: dict) -> str:
    """Dispatch by tool name — the retriever only needs to know the name set."""
    if fn_name == "query_connector_data":
        return await execute_connector_query(connectors, args)
    return await execute_connector_tool(connectors, args)
