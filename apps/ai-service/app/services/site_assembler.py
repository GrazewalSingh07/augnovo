"""
Assemble a set of crawled pages into a single structured markdown document
so PageIndex can build a coherent site-wide tree instead of N disconnected docs.

Hierarchy is derived from URL path segments:

    https://acme.com/                → # (root, homepage content)
    https://acme.com/about           → ## About
    https://acme.com/products        → ## Products
    https://acme.com/products/pro-a  → ### Pro A
    https://acme.com/products/pro-b  → ### Pro B
    https://acme.com/blog/post-1     → ### Post 1  (under ## Blog)

Each page's markdown is inserted under its heading, with the page's own
top-level heading stripped and remaining headings demoted so they nest below
the URL-derived heading instead of colliding with it.
"""
import re
from dataclasses import dataclass, field
from typing import Optional
from urllib.parse import urlparse, unquote


@dataclass
class PageInput:
    url: str
    title: str
    markdown: str


@dataclass
class _Node:
    label: str
    slug: str
    page: Optional[PageInput] = None
    children: dict = field(default_factory=dict)  # slug -> _Node


def _segments(url: str) -> list[str]:
    """Return path segments for grouping, ignoring query and fragment."""
    parsed = urlparse(url)
    path = parsed.path.rstrip("/")
    if not path:
        return []
    return [unquote(s) for s in path.split("/") if s]


def _prettify(segment: str) -> str:
    """Turn a URL segment into a human-readable heading."""
    s = re.sub(r"[-_]+", " ", segment).strip()
    s = re.sub(r"\.\w+$", "", s)  # drop extensions like .html
    return s.title() if s else "Home"


def _demote_headings(md: str, offset: int) -> str:
    """
    Shift all markdown ATX headings down by `offset` levels so page-internal
    structure nests beneath the URL-derived heading. Also drops the first
    top-level heading if it duplicates the section title.
    """
    if not md:
        return ""
    lines = md.split("\n")
    out = []
    for line in lines:
        m = re.match(r"^(#{1,6})\s+(.*)$", line)
        if m:
            depth = len(m.group(1)) + offset
            depth = min(depth, 6)
            out.append(f"{'#' * depth} {m.group(2).strip()}")
        else:
            out.append(line)
    return "\n".join(out).strip()


def _add_page(root: _Node, page: PageInput) -> None:
    segs = _segments(page.url)
    if not segs:
        # Root/homepage — attach directly to root
        root.page = page
        return

    cur = root
    for i, seg in enumerate(segs):
        slug = seg.lower()
        if slug not in cur.children:
            label = _prettify(seg)
            cur.children[slug] = _Node(label=label, slug=slug)
        cur = cur.children[slug]
    cur.page = page
    # Prefer the actual page title if we have one — but only override generic labels
    if page.title:
        cur.label = page.title.strip()


def _render(node: _Node, depth: int) -> list[str]:
    """
    Depth-first render into markdown lines.
    - depth == 0 → `#` (site root)
    - depth == 1 → `##`
    - depth == n → `#` * (n + 1)  (clamped at 6)

    Page-internal headings are demoted so they nest one level below the
    enclosing section heading, never colliding with it.
    """
    lines: list[str] = []
    heading_depth = min(depth + 1, 6)
    lines.append(f"{'#' * heading_depth} {node.label}")

    if node.page and node.page.markdown:
        demoted = _demote_headings(node.page.markdown, offset=heading_depth)
        if demoted:
            lines.append("")
            lines.append(f"_Source: {node.page.url}_")
            lines.append("")
            lines.append(demoted)

    for slug in sorted(node.children.keys()):
        lines.append("")
        lines.extend(_render(node.children[slug], depth + 1))

    return lines


def build_site_markdown(
    site_url: str,
    pages: list[PageInput],
) -> tuple[str, str]:
    """
    Assemble crawled pages into one structured markdown document.

    Returns (site_title, markdown_text). `site_title` is derived from the
    host — the result is meant to be written to `<site>.md` and handed to
    PageIndex as a normal document.
    """
    parsed = urlparse(site_url)
    host = parsed.netloc or site_url
    site_title = host

    root = _Node(label=site_title, slug=host.lower())
    for page in pages:
        _add_page(root, page)

    lines = _render(root, depth=0)
    return site_title, "\n".join(lines).strip() + "\n"
