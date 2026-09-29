"""
Layout detection for a spreadsheet tab.

Real sheets are rarely one clean table with a header in row 1. A dashboard
tab has a title row, a "Key Metrics" label/value block, two small tables
side by side, a free-text policy section — and charts whose numbers live on
other tabs. Reading `values[0]` as the header of such a tab produces
garbage columns and an unusable query surface.

`detect_blocks(rows)` splits a tab into blocks:

  table — header row + data rows (title optional)
  kv    — two-column label/value pairs (title optional): key metrics, specs
  text  — free-form lines: policies, notes, definitions

Regions are found by splitting on fully-empty columns (side-by-side
layouts) and then on fully-empty rows (stacked sections). Each region is
classified from its shape. A tab that really is one plain table comes back
as exactly one `table` block with no title, so the simple case is unchanged.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

_MAX_KV_LABEL = 60
_DATEISH_RE = re.compile(r"\d{1,2}[\-/.]\d{1,2}[\-/.]\d{2,4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\- ](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)", re.I)


def _is_num(text: str) -> bool:
    from app.services.sheet_query import to_number
    return bool(text) and to_number(text) is not None


def _is_dataish(text: str) -> bool:
    return _is_num(text) or bool(_DATEISH_RE.search(text or ""))


def _col_letter(i: int) -> str:
    out = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        out = chr(65 + r) + out
    return out


def normalize_header(header: list, col_start: int = 0) -> list:
    """Every column gets an addressable, unique name: blanks become
    "Column C", duplicates get a suffix."""
    out, seen = [], {}
    for i, h in enumerate(header):
        name = str(h or "").strip() or f"Column {_col_letter(col_start + i)}"
        if name in seen:
            seen[name] += 1
            name = f"{name} ({seen[name]})"
        else:
            seen[name] = 1
        out.append(name)
    return out


@dataclass
class Block:
    kind: str                       # 'table' | 'kv' | 'text'
    title: str = ""                 # heading above the block, if any
    header: list = field(default_factory=list)   # table only
    rows: list = field(default_factory=list)     # table: data rows; kv: [label, value]; text: [line]
    row_start: int = 0              # 0-based row of the first cell in the sheet
    col_start: int = 0              # 0-based column of the first cell
    index: int = 0                  # position within the tab (0-based)

    @property
    def label(self) -> str:
        """Short human name used in tool output and for matching by the model."""
        if self.title:
            return self.title
        if self.kind == "table" and self.header:
            return ", ".join(str(h) for h in self.header[:4])
        return f"{self.kind} block {self.index + 1}"

    @property
    def size(self) -> int:
        return len(self.rows)


def _norm(cell) -> str:
    return "" if cell is None else str(cell).strip()


def _pad(rows: list) -> list:
    width = max((len(r) for r in rows), default=0)
    return [[_norm(c) for c in r] + [""] * (width - len(r)) for r in rows]


def _column_regions(grid: list) -> list:
    """[(c0, c1)] spans of columns that hold any value, split on empty columns."""
    if not grid:
        return []
    width = len(grid[0])
    used = [any(r[c] for r in grid) for c in range(width)]
    regions, start = [], None
    for c, u in enumerate(used + [False]):
        if u and start is None:
            start = c
        elif not u and start is not None:
            regions.append((start, c))
            start = None
    return regions


def _row_segments(grid: list, c0: int, c1: int) -> list:
    """[(r0, r1)] spans of consecutive rows with any value inside columns c0..c1."""
    segs, start = [], None
    n = len(grid)
    for r in range(n + 1):
        has = r < n and any(grid[r][c0:c1])
        if has and start is None:
            start = r
        elif not has and start is not None:
            segs.append((start, r))
            start = None
    return segs


def _filled(row: list) -> int:
    return sum(1 for c in row if c)


def _classify(cells: list, r0: int, c0: int) -> Block:
    """cells: rectangular slice (already trimmed to the region's columns)."""
    # Drop fully-empty trailing columns inside the region for this segment
    width = max((max((i + 1 for i, c in enumerate(r) if c), default=0) for r in cells), default=0)
    cells = [r[:width] for r in cells]
    title = ""
    top = r0
    # A first row with a single value followed by wider rows is a heading
    if len(cells) >= 2 and _filled(cells[0]) == 1 and _filled(cells[1]) >= 2:
        title = next(c for c in cells[0] if c)
        cells = cells[1:]
        r0 += 1

    n = len(cells)
    fill = [_filled(r) for r in cells]

    # TEXT: every row has exactly one value — free-form notes, policies, a
    # title with a subtitle. A short first line followed by longer ones is
    # the section heading.
    if n >= 1 and all(f == 1 for f in fill):
        lines = [next(c for c in r if c) for r in cells]
        if not title and len(lines) >= 2 and len(lines[0]) <= 60 and not lines[0].endswith(".") \
                and (len(lines[1]) > len(lines[0]) or (not _is_dataish(lines[0]) and "@" not in lines[0] and _is_dataish(lines[1]) is False and lines[1] != lines[0])):
            title, lines = lines[0], lines[1:]
        return Block(kind="text", title=title, rows=lines, row_start=top, col_start=c0)

    # KV: two columns, most rows are (label, value) with short labels; allow
    # occasional sub-headings (label only) inside the block
    if width == 2 and n >= 2:
        pairs = sum(1 for r in cells if r[0] and r[1])
        short = all(len(r[0]) <= _MAX_KV_LABEL for r in cells if r[0])
        if pairs >= max(2, n * 0.6) and short:
            # If the first row reads like a column header ("Region | Net Revenue")
            # and the values below are numeric, it's a small table, not KV.
            below_numeric = sum(1 for r in cells[1:] if _is_num(r[1]))
            looks_table_header = (
                cells[0][0] and cells[0][1] and not _is_num(cells[0][1]) and n >= 3
                and below_numeric >= (n - 1) * 0.6
            )
            if not looks_table_header:
                rows = [[r[0], r[1]] for r in cells if r[0] or r[1]]
                return Block(kind="kv", title=title, rows=rows, row_start=top, col_start=c0)

    # TABLE: first row is the header. A sparse first row over a full second
    # row is a group header ("Q1 | | Q2 |" above "Rev | Cost | Rev | Cost"):
    # fold it into the column names.
    header = list(cells[0]) if cells else []
    data = [r for r in cells[1:]]
    if len(cells) >= 2 and width >= 3:
        f0, f1 = _filled(cells[0]), _filled(cells[1])
        row1_texty = all(not _is_dataish(c) for c in cells[1] if c)
        if f0 < width * 0.6 and f1 >= width * 0.8 and row1_texty:
            merged, group = [], ""
            for g, sub in zip(cells[0], cells[1]):
                if g:
                    group = g
                merged.append(f"{group} {sub}".strip() if group and sub else (sub or group))
            header, data = merged, [r for r in cells[2:]]
    header = normalize_header(header, c0)
    return Block(kind="table", title=title, header=header, rows=data, row_start=top, col_start=c0)


def detect_blocks(rows: list) -> list:
    """Split a tab's rows (lists of cell strings) into Blocks, reading order:
    left-to-right regions, top-to-bottom segments within each."""
    grid = _pad(rows)
    if not grid:
        return []
    # Column regions: a fully-empty column usually separates side-by-side
    # blocks — unless both sides have exactly the same row structure, in
    # which case it is a spacer column inside ONE table.
    regions = _column_regions(grid)
    merged = []
    for reg in regions:
        if merged and _row_segments(grid, *merged[-1]) == _row_segments(grid, *reg):
            merged[-1] = (merged[-1][0], reg[1])
        else:
            merged.append(reg)
    blocks = []
    for c0, c1 in merged:
        prev = None
        for r0, r1 in _row_segments(grid, c0, c1):
            cells = [grid[r][c0:c1] for r in range(r0, r1)]
            blk = _classify(cells, r0, c0)
            # A blank row inside a table: the next segment has no header of
            # its own — its first row is data (numbers/dates) — so it
            # continues the previous table.
            if prev is not None and prev.kind == "table" and blk.kind == "table" and not blk.title \
                    and len(blk.header) == len(prev.header) and any(_is_dataish(c) for c in cells[0]):
                prev.rows.extend([list(r) for r in cells])
                continue
            # A lone short line right above a header-less table/metrics block is its title
            if prev is not None and prev.kind == "text" and not prev.title and prev.size == 1 and len(prev.rows[0]) <= 80 \
                    and blk.kind in ("table", "kv") and not blk.title:
                blk.title = prev.rows[0]
                blk.row_start = prev.row_start
                blocks.pop()
            blocks.append(blk)
            prev = blk
    # Reading order: by top row, then left column — so a title row spanning
    # the sheet comes first and side-by-side tables follow together
    blocks.sort(key=lambda b: (b.row_start, b.col_start))
    for i, b in enumerate(blocks):
        b.index = i
    return blocks


def is_plain_table(blocks: list) -> bool:
    return len(blocks) == 1 and blocks[0].kind == "table" and not blocks[0].title and blocks[0].row_start == 0 and blocks[0].col_start == 0


def table_blocks(blocks: list) -> list:
    return [b for b in blocks if b.kind == "table" and b.header]


def kv_as_table(block: Block) -> Block:
    """A kv block viewed as a 2-column table so the query tool can filter/sum it."""
    return Block(kind="table", title=block.title, header=["Metric", "Value"], rows=[list(r) for r in block.rows],
                 row_start=block.row_start, col_start=block.col_start, index=block.index)


def summarize(blocks: list, max_cols: int = 10) -> str:
    """One line per block for the overview / system prompt."""
    parts = []
    for b in blocks:
        if b.kind == "table":
            cols = ", ".join(str(h) for h in b.header[:max_cols]) + (", …" if len(b.header) > max_cols else "")
            parts.append(f'table "{b.label}" ({b.size} rows; columns: {cols})')
        elif b.kind == "kv":
            keys = ", ".join(r[0] for r in b.rows[:6]) + (", …" if b.size > 6 else "")
            parts.append(f'metrics "{b.label}" ({b.size} items: {keys})')
        else:
            parts.append(f'text "{b.label or "notes"}" ({b.size} lines)')
    return "; ".join(parts)
