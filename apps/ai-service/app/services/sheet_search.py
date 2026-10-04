"""
Row search for sheet connectors — date-aware, typo-tolerant, ranked.

People ask "what was done on 5th June?" while the sheet says "5-Jun-2026",
"05/06/2026" or "June 5". Literal matching misses all of it, so:

* Dates are parsed on both sides. Query side: `dateparser` finds natural
  language dates inside a sentence. Cell side: `dateutil` parses whatever
  format the sheet uses (fast enough for thousands of cells). Both become
  canonical tokens — ymd:2026-06-05 / md:06-05 / d:05 — and the query is
  matched at the most specific level it actually specified ("5th june"
  matches every 5 June regardless of year; "6th" alone matches the 6th of
  any month; a full date needs the full date).
* Words match exact > prefix (either way, "jun"~"june") > fuzzy (rapidfuzz,
  catches "desgin"/"design"). Bare numbers must match whole so "5" doesn't
  hit "15" or "2025". Words that merely name a column ("task", "notes") are
  not filters. Ordinals ("5th") and question filler are dropped.
* Rows are scored and ranked rather than filtered yes/no. Rows matching
  every term come first; if none do, the best partial matches are returned
  and flagged as partial, so the model still has something to reason with.
"""
import datetime as _dt
import re
from dataclasses import dataclass, field

from dateparser.search import search_dates
from dateutil import parser as du_parser
from rapidfuzz.distance import DamerauLevenshtein

_DP_SETTINGS = {
    "DATE_ORDER": "DMY",  # sheets from IN/UK/EU customers: 5/6 is 5 June
    "PREFER_DAY_OF_MONTH": "first",
    "RETURN_AS_TIMEZONE_AWARE": False,
}
_ISO_RE = re.compile(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b")
_MONTH_WORD = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*"
# Cheap pre-filter so we only run the parser on cells that could hold a date
_CELL_DATEISH = re.compile(
    rf"\d{{1,2}}[\-/.]\d{{1,2}}[\-/.]\d{{2,4}}"
    rf"|\d{{4}}[\-/.]\d{{1,2}}[\-/.]\d{{1,2}}"
    rf"|\b{_MONTH_WORD}\b\.?\s*\d{{1,2}}(?:st|nd|rd|th)?"
    rf"|\d{{1,2}}(?:st|nd|rd|th)?\s*(?:of\s+)?[\-/.,]?\s*\b{_MONTH_WORD}\b",
    re.I,
)
_MONTH_IN = re.compile(rf"\b{_MONTH_WORD}\b|\d{{1,2}}[\-/.]\d{{1,2}}", re.I)
_YEAR_IN = re.compile(r"\b\d{4}\b|[\-/.]\d{2}\b(?!\d)")
_SENTINEL = _dt.datetime(1900, 1, 1)
# Any script, not only ASCII — Devanagari, CJK, accented Latin all search.
_WORD_RE = re.compile(r"[^\W_]+")


def fold(text) -> str:
    """Accent- and case-insensitive form: "Müller" and "muller" agree. Every
    mark (category M) is dropped, not only accents: Indic vowel signs are
    marks too, and Python's \\w does not count them as word characters, so
    leaving them in would split "राहुल" into single letters. Applied to both
    the query and the cells, so matching stays exact."""
    import unicodedata
    t = unicodedata.normalize("NFKD", str(text or ""))
    return "".join(ch for ch in t if not unicodedata.category(ch).startswith("M")).casefold()
_ORDINAL_RE = re.compile(r"^(\d+)(st|nd|rd|th)$")

_STOP = {
    "the", "a", "an", "of", "on", "in", "for", "at", "to", "and", "or", "is", "was", "were", "are",
    "what", "which", "who", "when", "where", "how", "did", "do", "does", "done", "any", "about",
    "please", "tell", "me", "show", "find", "get", "give", "know", "need", "want", "can", "could",
    "you", "u", "we", "our", "i", "it", "its", "there", "this", "that", "with", "from", "by",
    "update", "updates", "updated", "info", "information", "details", "detail", "list", "row", "rows",
}

# Typo tolerance: allowed edit distance (transpositions count as 1) by word length
def _max_edits(n: int) -> int:
    if n < 4:
        return 0
    return 1 if n < 8 else 2


def _date_tokens(y: int | None, m: int, d: int, has_year: bool, has_month: bool) -> set:
    out = {f"d:{d:02d}"}
    if has_month:
        out.add(f"md:{m:02d}-{d:02d}")
    if has_year and has_month and y:
        out.add(f"ymd:{y}-{m:02d}-{d:02d}")
    return out


def cell_dates(cell) -> set:
    """Canonical date tokens for one cell (empty set if it isn't a date)."""
    s = str(cell or "").strip()
    if not s or not _CELL_DATEISH.search(s):
        return set()
    m = _ISO_RE.search(s)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            return _date_tokens(y, mo, d, True, True)
    try:
        dt = du_parser.parse(s, dayfirst=True, fuzzy=True, default=_SENTINEL)
    except (ValueError, OverflowError, TypeError):
        return set()
    has_year = dt.year != _SENTINEL.year or bool(re.search(r"\b1900\b", s))
    return _date_tokens(dt.year if has_year else None, dt.month, dt.day, has_year, True)


def row_dates(row: list) -> set:
    out = set()
    for c in row:
        out |= cell_dates(c)
    return out


@dataclass
class Query:
    words: list = field(default_factory=list)
    dates: set = field(default_factory=set)   # canonical tokens the query asks for
    level: str = ""                            # "ymd" | "md" | "d" — most specific level asked
    invalid_date: bool = False                 # looked like a date but isn't one ("31st february")

    @property
    def empty(self) -> bool:
        return not self.words and not self.dates


def parse_query(search: str) -> Query:
    q = Query()
    text = fold(search)

    # ISO dates first — dateparser (DMY) would misread 2026-06-05 as 6 May
    for m in list(_ISO_RE.finditer(text)):
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            q.dates |= _date_tokens(y, mo, d, True, True)
            q.level = "ymd"
    text = _ISO_RE.sub(" ", text)

    try:
        hits = search_dates(text, languages=["en"], settings=_DP_SETTINGS) or []
    except Exception:  # dateparser can raise on odd input; search must never fail on it
        hits = []
    for matched, dt in hits:
        if not re.search(r"\d", matched):
            continue  # a bare month word ("may I…") is not a date
        if re.fullmatch(r"\s*\d+\s*", matched):
            continue  # a bare number ("1200") is an amount or an id, not a year or a time
        has_month = bool(_MONTH_IN.search(matched))
        has_year = has_month and bool(_YEAR_IN.search(matched))
        q.dates |= _date_tokens(dt.year, dt.month, dt.day, has_year, has_month)
        lvl = "ymd" if has_year else ("md" if has_month else "d")
        if {"ymd": 3, "md": 2, "d": 1}[lvl] > {"ymd": 3, "md": 2, "d": 1, "": 0}[q.level]:
            q.level = lvl
        text = text.replace(matched, " ", 1)

    # "31st february" looks like a date but parses to nothing — don't let the
    # leftover "31" quietly turn into a number search.
    if not q.dates and _CELL_DATEISH.search(text):
        q.invalid_date = True
        text = _CELL_DATEISH.sub(" ", text)

    for w in _WORD_RE.findall(text):
        w = _ORDINAL_RE.sub(r"\1", w)
        if w in _STOP or (len(w) < 2 and not w.isdigit()):
            continue
        q.words.append(w)
    return q


def _date_ok(query: Query, rd: set) -> bool:
    if not query.dates:
        return True
    want = {t for t in query.dates if t.startswith(query.level + ":")}
    return bool(want & rd)


def _word_score(token: str, text: str, words: list) -> int:
    if token.isdigit():
        return 100 if re.search(rf"(?<![0-9]){re.escape(token)}(?![0-9])", text) else 0
    if re.search(rf"\b{re.escape(token)}\b", text):
        return 100
    if token in text:
        return 90
    best = 0
    max_ed = _max_edits(len(token))
    for w in words:
        if min(len(w), len(token)) >= 3 and (w.startswith(token) or token.startswith(w)):
            best = max(best, 80)
        elif max_ed and abs(len(w) - len(token)) <= max_ed:
            d = DamerauLevenshtein.distance(token, w, score_cutoff=max_ed)
            if d <= max_ed:
                best = max(best, 75 - 10 * (d - 1))
    return best


@dataclass
class SearchResult:
    matches: list = field(default_factory=list)   # [(row index, row)] best first
    partial: bool = False                          # no row satisfied every term; these are the closest
    ignored: list = field(default_factory=list)    # query words found nowhere in the tab, dropped
    invalid_date: bool = False


def search_rows(header: list, data: list, search: str, dates: list | None = None) -> SearchResult:
    """Rank `data` rows against `search`. Pass precomputed `dates` (one set
    per row, from `row_dates`) to avoid re-parsing on every call."""
    query = parse_query(search)
    res = SearchResult(invalid_date=query.invalid_date)
    if query.empty:
        return res
    header_words = {w for h in header for w in _WORD_RE.findall(fold(h))}
    tokens = [t for t in query.words if t not in header_words]
    if not tokens and not query.dates:
        return res

    # Pass 1: score every token against every date-eligible row
    scored = []  # (i, row, date_ok, [score per token])
    for i, row in enumerate(data):
        rd = dates[i] if dates is not None and i < len(dates) else row_dates(row)
        if not _date_ok(query, rd):
            continue
        text = fold(" ".join(str(c) for c in row))
        words = _WORD_RE.findall(text)
        # "1200" must find "₹1,200" and "1,200.00": index each cell's plain number too
        from app.services.sheet_query import to_number  # lazy: sheet_query imports this module
        nums = set()
        for c in row:
            v = to_number(c)
            if v is not None:
                nums.add(str(int(v)) if v == int(v) else str(v))
        scored.append((i, row, [(100 if (t.isdigit() and t in nums) else _word_score(t, text, words)) for t in tokens]))

    # Words that hit nothing anywhere (the spreadsheet's own name, a person
    # the sheet never mentions) would make every row fail — drop them and
    # say so, rather than returning nothing for an otherwise good query.
    keep = [k for k in range(len(tokens)) if any(s[k] for _, _, s in scored)]
    res.ignored = [tokens[k] for k in range(len(tokens)) if k not in keep]
    if not keep and not query.dates:
        return res

    full, partial = [], []
    for i, row, s in scored:
        hits = [s[k] for k in keep if s[k]]
        score = (100 if query.dates else 0) + sum(hits)
        if len(hits) == len(keep):
            full.append((score, i, row))
        elif len(hits) >= max(1, (len(keep) + 1) // 2):
            partial.append((score, i, row))

    if full:
        full.sort(key=lambda x: (-x[0], x[1]))
        res.matches = [(i, r) for _, i, r in full]
        return res
    partial.sort(key=lambda x: (-x[0], x[1]))
    res.matches = [(i, r) for _, i, r in partial]
    res.partial = bool(partial)
    return res


def best_title(query: str, titles: list) -> str | None:
    """Pick the tab a model most likely meant: exact, case-insensitive, then
    the title whose words cover the query's words best ("dev tracker" →
    "Development tracker", not "Tracker"), then edit-distance on whole
    titles. None when nothing is close."""
    if not titles:
        return None
    q = query.strip()
    for t in titles:
        if t == q:
            return t
    for t in titles:
        if t.casefold() == q.casefold():
            return t
    q_words = _WORD_RE.findall(fold(q))
    if q_words:
        best, best_cov, tied = None, 0.0, False
        for t in titles:
            t_words = _WORD_RE.findall(fold(t))
            covered = sum(
                1 for qw in q_words
                if any(tw == qw or (min(len(tw), len(qw)) >= 3 and (tw.startswith(qw) or qw.startswith(tw))) for tw in t_words)
            )
            cov = covered / len(q_words)
            # tie-break: prefer the title that is itself better covered by the query
            cov += 0.01 * (covered / max(1, len(t_words)))
            if covered and cov > best_cov:
                best, best_cov, tied = t, cov, False
            elif covered and cov == best_cov:
                tied = True
        # "Orders" against "Orders 2025" and "Orders 2026": a tie is a
        # question for the model, not a coin toss.
        if best and best_cov >= 0.5 and not tied:
            return best
        if tied:
            return None
    # Whole-title typo tolerance — but "Sheet3" is not "Sheet1" and "Q3" is
    # not "Q1": a difference that touches a digit is a different thing.
    for t in titles:
        tl, ql = fold(t), fold(q)
        if len(ql) >= 4 and DamerauLevenshtein.distance(tl, ql, score_cutoff=2) <= 2:
            if re.sub(r"\D", "", tl) == re.sub(r"\D", "", ql):
                return t
    # Abbreviations ("amt" → "Amount (₹)", "qty" → "Quantity"): the query's
    # letters appear in order inside one title's first word, and only one
    # title fits (the shortest wins when several do).
    ql = re.sub(r"[^a-z0-9]", "", q.lower())
    if len(ql) >= 3:
        def _subseq(a, b):
            it = iter(b)
            return all(ch in it for ch in a)
        fits = []
        for t in titles:
            first = (_WORD_RE.findall(t.lower()) or [""])[0]
            if first and first.startswith(ql[0]) and _subseq(ql, first) and len(ql) >= len(first) * 0.4:
                fits.append(t)
        if fits:
            return min(fits, key=len)
    return None
