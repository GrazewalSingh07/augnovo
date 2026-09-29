"""
Structured queries over one sheet tab: filter, sort, limit, aggregate.

This is the deterministic half of the connector tools. `sheet_search` finds
rows by words and dates; this module answers the questions search can't —
"open tasks assigned to Rahul in June", "orders over 500 sorted by amount",
"how many rows have no link", "total invoiced per client".

Scope is deliberately small: one tab at a time, flat rows keyed by header,
column types inferred once per fetch. No joins, no expressions, no formulas
— Google already computed those; we read the results.
"""
import datetime as _dt
import re
from dataclasses import dataclass, field

import dateparser
from dateutil import parser as du_parser

from app.services.sheet_search import _CELL_DATEISH, _ISO_RE, best_title

_DP_SETTINGS = {"DATE_ORDER": "DMY", "PREFER_DAY_OF_MONTH": "first", "RETURN_AS_TIMEZONE_AWARE": False}
_SENTINEL = _dt.datetime(1900, 1, 1)
# A cell is a number when, after removing currency symbols/codes, spaces and
# thousands separators, what is left is a plain decimal — optionally negative
# (leading minus, unicode minus, or accounting parentheses) and optionally a
# percent sign. Anything else (dates, ids with letters, "1.5M", "Q1 2026") is
# NOT a number: a wrong guess here corrupts every total.
_CURRENCY_RE = re.compile(r"[₹$€£¥₩₽]|\b(?:INR|USD|GBP|EUR|Rs\.?|rs\.?)\b", re.I)
_PLAIN_NUM_RE = re.compile(r"^[-+]?(?:\d+(?:,\d+)*|\d+)(?:\.\d+)?%?$|^[-+]?\.\d+%?$")
_BLANKISH = {"", "-", "—", "–", "n/a", "na", "n.a.", "null", "none", "nil", "tbd", "tba", "#n/a", "#ref!", "#value!", "#div/0!"}
_TRUE = {"true", "yes", "y", "done", "✓", "✔", "checked", "1"}
_FALSE = {"false", "no", "n", "✗", "✘", "unchecked", "0"}

OPS = {"eq", "neq", "contains", "not_contains", "gt", "gte", "lt", "lte", "between", "empty", "not_empty"}
AGG_FNS = {"count", "sum", "avg", "min", "max"}
MAX_GROUPS = 50


# ── Value parsing ───────────────────────────────────────────────────────────

def to_number(s) -> float | None:
    if s is None:
        return None
    if isinstance(s, (int, float)):
        return float(s)
    t = str(s).strip()
    if not t or t.lower() in _BLANKISH:
        return None
    neg = False
    if t.startswith("(") and t.endswith(")"):
        neg, t = True, t[1:-1]
    # Only the space between a currency mark and the digits is tolerated —
    # spaces inside the digits mean a phone number, an id, or a date.
    t = _CURRENCY_RE.sub("", t).replace("\u2212", "-").replace("\xa0", " ").strip()
    if not _PLAIN_NUM_RE.match(t):
        return None
    try:
        v = float(t.replace(",", "").rstrip("%"))
    except ValueError:
        return None
    return -v if neg else v


def is_blankish(s) -> bool:
    return str(s or "").strip().lower() in _BLANKISH


# Exactly a footer label, nothing more: "Total", "Grand Total:", "Subtotal",
# "Average". A metric called "Total Orders" is data and must stay.
_TOTAL_RE = re.compile(r"^(grand\s+)?(sub-?)?(totals?|sum|average|avg|mean)\s*:?$", re.I)


def is_total_row(row: list) -> bool:
    """A footer row ("Total", "Grand total", "Subtotal", "Average") — never
    data, and summing it doubles every total. Only when every other filled
    cell in the row is a number, so a text row that merely starts with the
    word stays."""
    cells = [str(c or "").strip() for c in row]
    first = next((c for c in cells if c), "")
    if not first or not _TOTAL_RE.match(first):
        return False
    rest = [c for c in cells if c and c is not first]
    return all(to_number(c) is not None for c in rest)


def data_rows(data: list) -> tuple:
    """(rows, dropped_totals) — blank rows removed, footer rows set aside."""
    rows, totals = [], 0
    for r in data:
        if not any(str(c or "").strip() for c in r):
            continue
        if is_total_row(r):
            totals += 1
            continue
        rows.append(r)
    return rows, totals


def to_date(s) -> _dt.date | None:
    t = str(s or "").strip()
    if not t or not _CELL_DATEISH.search(t):
        return None
    m = _ISO_RE.search(t)
    if m:
        try:
            return _dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            return None
    try:
        d = du_parser.parse(t, dayfirst=True, fuzzy=True, default=_SENTINEL)
    except (ValueError, OverflowError, TypeError):
        return None
    return d.date()


def to_bool(s) -> bool | None:
    t = str(s or "").strip().lower()
    if t in _TRUE:
        return True
    if t in _FALSE:
        return False
    return None


def parse_query_date(value: str) -> tuple:
    """(date, has_year) from a natural-language value the model passed."""
    v = str(value or "").strip()
    m = _ISO_RE.search(v)
    if m:
        try:
            return _dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3))), True
        except ValueError:
            return None, False
    try:
        d = dateparser.parse(v, languages=["en"], settings=_DP_SETTINGS)
    except Exception:
        d = None
    if not d:
        return None, False
    has_year = bool(re.search(r"\b\d{4}\b", v)) or not re.search(r"\d", v)  # "last monday" is fully specified
    return d.date(), has_year


# ── Column typing ───────────────────────────────────────────────────────────

def infer_types(header: list, data: list, sample: int = 300) -> list:
    """One of 'number' | 'date' | 'bool' | 'text' per column. A column is
    typed when ≥80% of its non-empty sampled cells parse as that type."""
    types = []
    for ci in range(len(header)):
        vals = []
        for row in data:
            if ci < len(row) and str(row[ci]).strip() and not is_blankish(row[ci]):
                vals.append(str(row[ci]))
                if len(vals) >= sample:
                    break
        if not vals:
            types.append("text")
            continue
        n = len(vals)
        bools = sum(1 for v in vals if to_bool(v) is not None)
        if bools == n:
            types.append("bool")
            continue
        nums = sum(1 for v in vals if to_number(v) is not None and not _CELL_DATEISH.search(v))
        if nums / n >= 0.8:
            types.append("number")
            continue
        dates = sum(1 for v in vals if to_date(v) is not None)
        if dates / n >= 0.8:
            types.append("date")
            continue
        types.append("text")
    return types


# ── Query spec ──────────────────────────────────────────────────────────────

@dataclass
class Filter:
    column: str
    op: str
    value: object = None
    value2: object = None


@dataclass
class QuerySpec:
    filters: list = field(default_factory=list)
    sort_column: str | None = None
    sort_desc: bool = False
    limit: int = 50
    agg_fn: str | None = None
    agg_column: str | None = None
    group_by: str | None = None


@dataclass
class QueryResult:
    rows: list = field(default_factory=list)      # matching rows (after sort/limit)
    total: int = 0                                # matching rows before limit
    aggregate: str = ""                           # rendered aggregation, if requested
    notes: list = field(default_factory=list)     # how columns/values were interpreted
    error: str = ""


def _col_index(name: str, header: list) -> int | None:
    if name is None or str(name).strip() == "":
        return None
    n = str(name).strip()
    for i, h in enumerate(header):
        if str(h).strip() == n:
            return i
    hit = best_title(n, [str(h) for h in header])
    if hit is None:
        # allow a 1-based column number ("column 3") or a letter ("C")
        if n.isdigit() and 1 <= int(n) <= len(header):
            return int(n) - 1
        if re.fullmatch(r"[A-Za-z]", n) and ord(n.upper()) - 65 < len(header):
            return ord(n.upper()) - 65
        return None
    return [str(h) for h in header].index(hit)


def _cell(row: list, i: int) -> str:
    return str(row[i]) if i < len(row) and row[i] is not None else ""


def _cmp_value(ctype: str, raw: str, want, want2=None):
    """Return (cell_value, want_value, want2_value) coerced to a comparable
    type for the column, or None for the cell when it can't be coerced."""
    if ctype == "number":
        return to_number(raw), want, want2
    if ctype == "date":
        return to_date(raw), want, want2
    if ctype == "bool":
        return to_bool(raw), want, want2
    return raw.strip().lower(), (str(want).strip().lower() if want is not None else None), (str(want2).strip().lower() if want2 is not None else None)


def _coerce_want(ctype: str, value, notes: list, label: str):
    """Parse the model's filter value for the column's type."""
    if value is None:
        return None
    if ctype == "number":
        v = to_number(value)
        if v is None:
            notes.append(f'{label}: "{value}" is not a number')
        return v
    if ctype == "date":
        d, has_year = parse_query_date(str(value))
        if d is None:
            notes.append(f'{label}: could not read "{value}" as a date')
            return None
        return (d, has_year)
    if ctype == "bool":
        b = to_bool(value)
        if b is None:
            notes.append(f'{label}: "{value}" is not yes/no')
        return b
    return value


def _date_eq(cell: _dt.date, want) -> bool:
    d, has_year = want
    return (cell == d) if has_year else (cell.month == d.month and cell.day == d.day)


def _matches(ctype: str, raw: str, f: Filter, want, want2) -> bool:
    op = f.op
    if op == "empty":
        return not raw.strip()
    if op == "not_empty":
        return bool(raw.strip())
    if want is None and op not in ("empty", "not_empty"):
        return False
    if ctype == "text":
        c = raw.strip().lower()
        w = str(want).strip().lower()
        if op == "eq":
            return c == w
        if op == "neq":
            return c != w
        if op == "contains":
            return w in c
        if op == "not_contains":
            return w not in c
        # ordering on text falls back to lexical
        if op == "gt":
            return c > w
        if op == "gte":
            return c >= w
        if op == "lt":
            return c < w
        if op == "lte":
            return c <= w
        if op == "between":
            return want2 is not None and w <= c <= str(want2).strip().lower()
        return False

    cell, _, _ = _cmp_value(ctype, raw, want, want2)
    if cell is None:
        return op == "neq"
    if ctype == "date":
        if op in ("eq", "neq"):
            return _date_eq(cell, want) if op == "eq" else not _date_eq(cell, want)
        w = want[0]
        w2 = want2[0] if want2 else None
        if op == "contains":
            return _date_eq(cell, want)
    else:
        w, w2 = want, want2
        if op == "contains":
            return cell == w
    if op == "eq":
        return cell == w
    if op == "neq":
        return cell != w
    if op == "gt":
        return cell > w
    if op == "gte":
        return cell >= w
    if op == "lt":
        return cell < w
    if op == "lte":
        return cell <= w
    if op == "between":
        return w2 is not None and min(w, w2) <= cell <= max(w, w2)
    return False


def _sort_key(ctype: str, raw: str):
    if ctype == "number":
        v = to_number(raw)
        return (v is None, v if v is not None else 0.0)
    if ctype == "date":
        v = to_date(raw)
        return (v is None, v or _dt.date.min)
    if ctype == "bool":
        v = to_bool(raw)
        return (v is None, bool(v))
    return (not raw.strip(), raw.strip().lower())


def run_query(header: list, data: list, types: list, spec: QuerySpec) -> QueryResult:
    res = QueryResult()
    header = [str(h) for h in header]

    # Resolve + coerce filters up front so a bad column fails loudly
    prepared = []
    for f in spec.filters:
        if f.op not in OPS:
            res.error = f'Unknown operator "{f.op}". Use one of: {", ".join(sorted(OPS))}'
            return res
        ci = _col_index(f.column, header)
        if ci is None:
            res.error = f'No column like "{f.column}". Columns: {", ".join(header)}'
            return res
        ctype = types[ci] if ci < len(types) else "text"
        label = f'filter on "{header[ci]}"'
        want = _coerce_want(ctype, f.value, res.notes, label) if f.op not in ("empty", "not_empty") else None
        want2 = _coerce_want(ctype, f.value2, res.notes, label) if f.op == "between" else None
        if f.op == "between" and (want is None or want2 is None):
            res.error = f'"between" needs two readable values for "{header[ci]}"'
            return res
        if f.op not in ("empty", "not_empty") and want is None:
            res.error = f'Could not use "{f.value}" against column "{header[ci]}" ({ctype})'
            return res
        prepared.append((ci, ctype, f, want, want2))
        if f.column != header[ci]:
            res.notes.append(f'"{f.column}" → column "{header[ci]}" ({ctype})')

    data, dropped_totals = data_rows(data)
    if dropped_totals:
        res.notes.append(f"{dropped_totals} total/subtotal row(s) in the sheet were left out of the results")
    rows = [r for r in data if all(_matches(ct, _cell(r, ci), f, w, w2) for ci, ct, f, w, w2 in prepared)]
    res.total = len(rows)

    if spec.agg_fn:
        res.aggregate = _aggregate(header, types, rows, spec, res)
        if res.error:
            return res

    if spec.sort_column:
        si = _col_index(spec.sort_column, header)
        if si is None:
            res.error = f'No column like "{spec.sort_column}" to sort by. Columns: {", ".join(header)}'
            return res
        st = types[si] if si < len(types) else "text"
        # Blank/unparseable cells always sink to the bottom, whichever direction
        keyed = [(_sort_key(st, _cell(r, si)), r) for r in rows]
        present = [(k, r) for k, r in keyed if not k[0]]
        missing = [r for k, r in keyed if k[0]]
        present.sort(key=lambda kr: kr[0][1], reverse=spec.sort_desc)
        rows = [r for _, r in present] + missing
        if spec.sort_column != header[si]:
            res.notes.append(f'sorted by "{header[si]}" ({st}){" descending" if spec.sort_desc else ""}')

    limit = max(1, min(int(spec.limit or 50), 200))
    res.rows = rows[:limit]
    return res


def _aggregate(header: list, types: list, rows: list, spec: QuerySpec, res: QueryResult) -> str:
    fn = spec.agg_fn
    if fn not in AGG_FNS:
        res.error = f'Unknown aggregation "{fn}". Use one of: {", ".join(sorted(AGG_FNS))}'
        return ""
    ai = None
    if fn != "count":
        ai = _col_index(spec.agg_column, header)
        if ai is None:
            res.error = f'{fn} needs a numeric column; no column like "{spec.agg_column}". Columns: {", ".join(header)}'
            return ""
        if (types[ai] if ai < len(types) else "text") != "number":
            res.notes.append(f'"{header[ai]}" is not a numeric column — non-numeric cells are skipped')
    gi = _col_index(spec.group_by, header) if spec.group_by else None
    if spec.group_by and gi is None:
        res.error = f'No column like "{spec.group_by}" to group by. Columns: {", ".join(header)}'
        return ""

    def compute(subset: list) -> str:
        if fn == "count":
            return str(len(subset))
        nums = [v for v in (to_number(_cell(r, ai)) for r in subset) if v is not None]
        if not nums:
            return "n/a (no numeric values)"
        if fn == "sum":
            v = sum(nums)
        elif fn == "avg":
            v = sum(nums) / len(nums)
        elif fn == "min":
            v = min(nums)
        else:
            v = max(nums)
        return f"{v:,.2f}".rstrip("0").rstrip(".") if v != int(v) else f"{int(v):,}"

    target = f' of "{header[ai]}"' if ai is not None else ""
    if gi is None:
        return f"{fn}{target} over {len(rows)} matching rows = {compute(rows)}"

    groups: dict = {}
    for r in rows:
        groups.setdefault(_cell(r, gi).strip() or "(blank)", []).append(r)
    lines = [f'{fn}{target} by "{header[gi]}" over {len(rows)} matching rows ({len(groups)} groups):']
    items = sorted(groups.items(), key=lambda kv: -len(kv[1]))
    for k, subset in items[:MAX_GROUPS]:
        lines.append(f"- {k}: {compute(subset)}")
    if len(items) > MAX_GROUPS:
        lines.append(f"- … {len(items) - MAX_GROUPS} more groups")
    return "\n".join(lines)


def spec_from_args(args: dict) -> QuerySpec:
    """Build a QuerySpec from the tool-call arguments (all optional)."""
    spec = QuerySpec()
    for f in args.get("filters") or []:
        if not isinstance(f, dict):
            continue
        spec.filters.append(Filter(
            column=str(f.get("column", "")),
            op=str(f.get("op", "contains")).lower().strip(),
            value=f.get("value"),
            value2=f.get("value2"),
        ))
    sort = args.get("sort") or {}
    if isinstance(sort, dict) and sort.get("column"):
        spec.sort_column = str(sort["column"])
        spec.sort_desc = str(sort.get("direction", "asc")).lower().startswith("desc")
    try:
        spec.limit = int(args.get("limit") or 50)
    except (TypeError, ValueError):
        spec.limit = 50
    agg = args.get("aggregate") or {}
    if isinstance(agg, dict) and agg.get("fn"):
        spec.agg_fn = str(agg["fn"]).lower().strip()
        spec.agg_column = agg.get("column")
        spec.group_by = agg.get("group_by")
    return spec
