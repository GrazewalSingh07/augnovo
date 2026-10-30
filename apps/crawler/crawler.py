"""
Website crawler service.

Three paths, picked by `crawl_website` in order of preference:
  - `_crawl_with_rust`    — subprocess to the Rust binary in the same image,
                            enabled by USE_RUST_CRAWLER=1. Fastest for large
                            sites; safe to canary per-deploy.
  - `_crawl_with_crawl4ai` — Playwright-driven, handles JS-rendered SPAs.
  - `_crawl_with_httpx`   — concurrent Python HTTP fallback. Always available.

Event shape yielded to callers (identical across all three paths so downstream
code — backend proxy, WebsiteCrawlModal — needs no updates):

    { "type": "status",   "message": "..." }
    { "type": "page",     "url": "...", "title": "...", "markdown": "...",
                          "word_count": N, "content_hash": "...", "status": "crawled" }
    { "type": "page",     "url": "...", "status": "failed", "error": "..." }
    { "type": "progress", "crawled": N, "total": N }
"""
import asyncio
import hashlib
import json
import logging
import os
import re
import shutil
from urllib.parse import urljoin, urlparse
from typing import AsyncGenerator, Optional

import httpx

logger = logging.getLogger(__name__)

# ── Tuning knobs ─────────────────────────────────────────────────────────────
# httpx concurrency — 10 in-flight is polite for most sites, still 10× faster
# than the previous serial-with-sleep(1) approach.
DEFAULT_CONCURRENCY = 10
# Per-request timeout — pages that take longer than this get failed. HTML pages
# should be under 5s; 30s catches the slow tail.
REQUEST_TIMEOUT = 30.0
# Word floor below which we don't consider a page useful (typical navbar/footer-
# only pages). Lower than the old 30 so we don't silently drop legitimate short
# pages.
MIN_WORD_COUNT = 10


# ── Sitemap discovery ────────────────────────────────────────────────────────

# Hosts differ in whom they refuse. A bare HTTP client gets 403 from many
# firewalls; an unverified "Googlebot" gets 403 from Hostinger/LiteSpeed (they
# check the caller's IP against Google's); a few sites admit only search
# engines. So every fetch looks like a browser first, identifies itself as
# AugnovoBot if that is refused, and tries the search-engine identity last.
UA_BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
UA_AUGNOVO = "Mozilla/5.0 (compatible; AugnovoBot/1.0; +https://augnovo.com/crawler)"
UA_GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
USER_AGENTS = [UA_BROWSER, UA_AUGNOVO, UA_GOOGLEBOT]
FETCH_HEADERS = {
    "User-Agent": UA_BROWSER,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-GB,en;q=0.8",
    "Upgrade-Insecure-Requests": "1",
}


async def fetch(client: httpx.AsyncClient, url: str) -> httpx.Response:
    """GET as a browser; on 403 retry once with each other identity."""
    resp = await client.get(url)
    for ua in USER_AGENTS[1:]:
        if resp.status_code != 403:
            break
        resp = await client.get(url, headers={"User-Agent": ua})
    return resp


async def discover_sitemap_urls(base_url: str, max_pages: int = 50) -> list[str]:
    """Try to find URLs from sitemap.xml first. Follows sitemap indexes 1 level."""
    parsed = urlparse(base_url)
    candidates = [
        f"{parsed.scheme}://{parsed.netloc}/sitemap.xml",
        f"{parsed.scheme}://{parsed.netloc}/sitemap_index.xml",
        f"{parsed.scheme}://{parsed.netloc}/sitemap/sitemap.xml",
    ]

    async with httpx.AsyncClient(follow_redirects=True, timeout=15, headers=FETCH_HEADERS) as client:
        for sitemap_url in candidates:
            try:
                resp = await fetch(client, sitemap_url)
                if resp.status_code != 200:
                    continue
                text = resp.text

                # Sitemap index → collect child sitemaps and parse a few in parallel.
                if '<sitemapindex' in text.lower():
                    child_locs = re.findall(r'<loc>\s*(.*?)\s*</loc>', text)[:5]
                    child_results = await asyncio.gather(
                        *[_fetch_sitemap(client, loc) for loc in child_locs],
                        return_exceptions=True,
                    )
                    urls: list[str] = []
                    for r in child_results:
                        if isinstance(r, list):
                            urls.extend(r)
                    if urls:
                        logger.info(f"Sitemap index resolved to {len(urls)} URLs")
                        return urls[:max_pages]

                # Regular urlset.
                if '<url>' in text:
                    urls = re.findall(r'<loc>\s*(.*?)\s*</loc>', text)
                    if urls:
                        logger.info(f"Found {len(urls)} URLs from sitemap: {sitemap_url}")
                        return urls[:max_pages]
            except Exception as e:
                logger.debug(f"Sitemap fetch failed for {sitemap_url}: {e}")

    return []


async def _fetch_sitemap(client: httpx.AsyncClient, url: str) -> list[str]:
    try:
        resp = await fetch(client, url)
        if resp.status_code == 200:
            return re.findall(r'<loc>\s*(.*?)\s*</loc>', resp.text)
    except Exception:
        pass
    return []


# ── Public entry point ───────────────────────────────────────────────────────

# Env flag to opt into the Rust subprocess crawler. Set on the AI service
# container to enable; leave unset to keep the Python paths as default.
RUST_CRAWLER_ENABLED = os.getenv("USE_RUST_CRAWLER", "").lower() in ("1", "true", "yes")
RUST_CRAWLER_BIN = os.getenv("AUGNOVO_CRAWLER_BIN", "augnovo-crawler")


class SiteRefused(Exception):
    """The site answered our start-page request with an HTTP error after every identity was tried."""
    def __init__(self, status: int):
        super().__init__(f"HTTP {status}")
        self.status = status


async def discover_page_links(base_url: str, max_pages: int = 200) -> list[str]:
    """Same-host links found on the start page (and one level below it),
    for sites without a sitemap. Fast and shallow: two rounds of fetches."""
    found: list[str] = []
    seen: set[str] = set()
    host = urlparse(base_url).netloc.lower().replace("www.", "")
    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=10, headers=FETCH_HEADERS) as client:
            frontier = [base_url]
            for _round in range(2):
                next_frontier: list[str] = []
                for page_url in frontier[:40]:
                    try:
                        resp = await fetch(client, page_url)
                        if page_url == base_url and resp.status_code >= 400:
                            # The start page itself is refused: say so, rather
                            # than returning "no pages" as if the site were empty.
                            raise SiteRefused(resp.status_code)
                        if "text/html" not in resp.headers.get("content-type", ""):
                            continue
                        if page_url == base_url:
                            # A one-page site has no links to find; the page
                            # that answered is itself the page to crawl.
                            start = str(resp.url)
                            seen.add(_normalize_url(start))
                            found.append(start)
                        for link in _extract_links(resp.text, str(resp.url)):
                            if urlparse(link).netloc.lower().replace("www.", "") != host:
                                continue
                            norm = _normalize_url(link)
                            if norm in seen or not _is_indexable_url(link):
                                continue
                            seen.add(norm)
                            found.append(link)
                            next_frontier.append(link)
                            if len(found) >= max_pages:
                                return found
                    except SiteRefused:
                        raise
                    except Exception:
                        continue
                frontier = next_frontier
    except SiteRefused:
        raise
    except Exception:
        pass
    return found


async def crawl_website(
    base_url: str,
    max_pages: int = 50,
    max_depth: int = 3,
    urls: Optional[list[str]] = None,
) -> AsyncGenerator[dict, None]:
    """
    Crawl a website and yield events as they happen. Picks the fastest usable
    backend for the request:
      1. Rust subprocess if USE_RUST_CRAWLER=1 and the binary is on PATH.
      2. Playwright (handles JS-rendered SPAs — default when installed).
      3. Python concurrent httpx crawler as a universal fallback.
    """
    if urls:
        # An explicit page list: fetch exactly those, follow nothing.
        yield {"type": "status", "message": f"Fetching {len(urls)} selected pages…"}
        async for result in _crawl_with_httpx(base_url, max_pages, 0, seeds=urls):
            yield result
        return

    if RUST_CRAWLER_ENABLED and shutil.which(RUST_CRAWLER_BIN):
        logger.info("Using Rust crawler subprocess")
        async for result in _crawl_with_rust(base_url, max_pages, max_depth):
            yield result
        return

    try:
        from playwright.async_api import async_playwright  # noqa: F401
        yield {"type": "status", "message": "Starting browser-based crawl…"}
        async for result in _crawl_with_playwright(base_url, max_pages, max_depth):
            yield result
    except ImportError:
        logger.info("Playwright not available, using concurrent HTTP crawler")
        yield {"type": "status", "message": "Starting HTTP crawl…"}
        async for result in _crawl_with_httpx(base_url, max_pages, max_depth):
            yield result


# ── Rust subprocess adapter ──────────────────────────────────────────────────

async def _crawl_with_rust(
    base_url: str,
    max_pages: int,
    max_depth: int,
    concurrency: int = DEFAULT_CONCURRENCY,
) -> AsyncGenerator[dict, None]:
    """
    Spawn the Rust crawler binary and stream its NDJSON stdout as Python dicts.
    Stderr is captured for diagnostics if the process dies; it doesn't
    interleave with the event stream.
    """
    cmd = [
        RUST_CRAWLER_BIN,
        "--base-url", base_url,
        "--max-pages", str(max_pages),
        "--max-depth", str(max_depth),
        "--concurrency", str(concurrency),
    ]
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    assert proc.stdout is not None
    try:
        async for raw in proc.stdout:
            line = raw.decode(errors="replace").strip()
            if not line:
                continue
            try:
                yield json.loads(line)
            except json.JSONDecodeError:
                # Log-only — malformed lines shouldn't kill a running crawl.
                logger.warning("rust crawler emitted non-JSON line: %s", line[:200])
    finally:
        rc = await proc.wait()
        if rc != 0:
            # Surface a final failure event so callers know something went wrong.
            stderr_bytes = await proc.stderr.read() if proc.stderr else b""
            stderr = stderr_bytes.decode(errors="replace").strip()
            logger.error("rust crawler exited %d: %s", rc, stderr[:500])
            yield {
                "type": "page",
                "url": base_url,
                "status": "failed",
                "error": f"rust crawler exited with code {rc}",
            }


# ── Concurrent HTTP crawler ──────────────────────────────────────────────────

async def _crawl_with_httpx(
    base_url: str,
    max_pages: int,
    max_depth: int,
    concurrency: int = DEFAULT_CONCURRENCY,
    seeds: Optional[list[str]] = None,
) -> AsyncGenerator[dict, None]:
    """
    Concurrent BFS crawler:
      - Sitemap-first when available (fastest path for big sites).
      - Otherwise: N workers pull from a shared queue, semaphore caps in-flight
        HTTP requests, workers discover more URLs and push them back.
      - Content-hash dedup prevents processing the same page under different
        querystrings.

    Emits the same event shape as the serial version — no downstream changes.
    """
    # State shared across workers.
    visited: set[str] = set()               # normalized URLs we've queued
    content_hashes: set[str] = set()        # bodies we've already yielded
    visited_lock = asyncio.Lock()

    # Result & progress channel — workers push, generator drains + yields.
    events: asyncio.Queue[Optional[dict]] = asyncio.Queue()

    # Bounded semaphore controls HTTP concurrency without blocking discovery.
    sem = asyncio.Semaphore(concurrency)

    # BFS work queue: (url, depth). None-item is a shutdown sentinel.
    work: asyncio.Queue = asyncio.Queue()

    async with httpx.AsyncClient(
        follow_redirects=True,
        timeout=REQUEST_TIMEOUT,
        headers=FETCH_HEADERS,
        limits=httpx.Limits(max_connections=concurrency * 2, max_keepalive_connections=concurrency),
    ) as client:

        # Resolve the canonical base URL (handles augnovo.com → www.augnovo.com
        # redirects so domain checks later use the actual serving domain).
        try:
            probe = await fetch(client, base_url)
            base_url = str(probe.url).rstrip('/')
        except Exception:
            pass

        # ── Seed the queue ───────────────────────────────────────────────
        # An explicit list (owner-picked pages) seeds exactly those.
        # Otherwise try sitemap first — bypasses BFS discovery for well-structured sites.
        sitemap_urls = [] if seeds else await discover_sitemap_urls(base_url, max_pages)
        if seeds:
            for u in seeds[:max_pages]:
                norm = _normalize_url(u)
                if norm not in visited:
                    visited.add(norm)
                    work.put_nowait((u, 0))
        elif sitemap_urls:
            await events.put({"type": "status", "message": f"Sitemap found ({len(sitemap_urls)} URLs)…"})
            for u in sitemap_urls[:max_pages]:
                norm = _normalize_url(u)
                if norm not in visited and _is_indexable_url(u):
                    visited.add(norm)
                    work.put_nowait((u, 0))
        else:
            work.put_nowait((base_url, 0))
            visited.add(_normalize_url(base_url))

        completed = 0
        stop = asyncio.Event()

        async def worker(worker_id: int):
            nonlocal completed
            while not stop.is_set():
                try:
                    url, depth = await asyncio.wait_for(work.get(), timeout=0.5)
                except asyncio.TimeoutError:
                    # No work available right now. If every worker's idle AND
                    # the queue is empty, we're done.
                    if work.qsize() == 0:
                        return
                    continue

                if completed >= max_pages:
                    stop.set()
                    return

                async with sem:
                    result = await _fetch_and_parse(client, url, depth, max_depth, base_url)

                # Emit page result.
                if result["page_event"]["status"] == "crawled":
                    # Content-hash dedup + strict max_pages check under the lock
                    # so racing workers can't collectively overshoot the plan cap.
                    h = result["page_event"]["content_hash"]
                    async with visited_lock:
                        if h in content_hashes:
                            continue
                        if completed >= max_pages:
                            stop.set()
                            return
                        content_hashes.add(h)
                        completed += 1
                    await events.put(result["page_event"])
                else:
                    await events.put(result["page_event"])

                # Enqueue newly discovered links (respecting depth + dedup).
                for link in result["discovered_links"]:
                    if completed >= max_pages:
                        break
                    norm = _normalize_url(link)
                    async with visited_lock:
                        if norm in visited:
                            continue
                        visited.add(norm)
                    work.put_nowait((link, depth + 1))

                # Progress heartbeat.
                await events.put({
                    "type": "progress",
                    "crawled": completed,
                    "total": min(completed + work.qsize(), max_pages),
                })

        # Spin up the worker pool.
        workers = [asyncio.create_task(worker(i)) for i in range(concurrency)]

        # Drain events as workers produce them; stop when all workers finish.
        drain_task = asyncio.create_task(_await_all_and_close(workers, events))

        while True:
            item = await events.get()
            if item is None:
                break
            yield item

        await drain_task


async def _fetch_and_parse(
    client: httpx.AsyncClient,
    url: str,
    depth: int,
    max_depth: int,
    base_url: str,
) -> dict:
    """
    Single-page fetch + extract. Returns:
        {
          "page_event": {...},         # the dict we'll yield to callers
          "discovered_links": [...],   # only populated for successful HTML pages
        }
    """
    discovered: list[str] = []
    try:
        resp = await fetch(client, url)
        if resp.status_code != 200:
            return {
                "page_event": {"type": "page", "url": url, "status": "failed", "error": f"HTTP {resp.status_code}"},
                "discovered_links": discovered,
            }
        if "text/html" not in resp.headers.get("content-type", ""):
            return {
                "page_event": {"type": "page", "url": url, "status": "failed", "error": "not html"},
                "discovered_links": discovered,
            }

        html = resp.text
        title = _extract_title(html)
        markdown = _html_to_markdown(html)
        word_count = len(markdown.split())

        if word_count < MIN_WORD_COUNT:
            return {
                "page_event": {"type": "page", "url": url, "status": "failed", "error": f"too little content ({word_count} words)"},
                "discovered_links": discovered,
            }

        content_hash = hashlib.sha256(markdown.encode()).hexdigest()

        # Discover links for BFS (only if we're allowed to go deeper).
        if depth < max_depth:
            for link_url in _extract_links(html, url):
                if _is_same_domain(base_url, link_url) and _is_indexable_url(link_url):
                    discovered.append(link_url)

        return {
            "page_event": {
                "type": "page",
                "url": url,
                "title": title,
                "markdown": markdown,
                "word_count": word_count,
                "content_hash": content_hash,
                "status": "crawled",
            },
            "discovered_links": discovered,
        }
    except Exception as e:
        logger.warning(f"crawl fail {url}: {e}")
        return {
            "page_event": {"type": "page", "url": url, "status": "failed", "error": str(e)},
            "discovered_links": discovered,
        }


async def _await_all_and_close(workers: list[asyncio.Task], events: asyncio.Queue):
    """Wait for the worker pool to drain, then post the sentinel."""
    try:
        await asyncio.gather(*workers, return_exceptions=True)
    finally:
        await events.put(None)


# ── Playwright path (JS rendering for SPAs) ──────────────────────────────────

async def _crawl_with_playwright(
    base_url: str, max_pages: int, max_depth: int
) -> AsyncGenerator[dict, None]:
    """
    Browser-based BFS crawler using Playwright Chromium. Handles JS-rendered
    SPAs by waiting for the network to go idle before extracting content.
    Serial per-page — browser tabs are heavy; parallelising them causes OOM
    on the AI service host. Good enough: a 50-page site takes ~2-3 min.
    """
    from playwright.async_api import async_playwright

    visited: set[str] = set()
    content_hashes: set[str] = set()
    queue: list[tuple[str, int]] = [(base_url, 0)]
    visited.add(_normalize_url(base_url))
    crawled = 0

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent=UA_BROWSER,
            locale="en-GB",
            java_script_enabled=True,
        )
        page = await context.new_page()
        # Block images/fonts/media — not needed for text extraction, cuts load time.
        await page.route("**/*", lambda r: r.abort()
            if r.request.resource_type in ("image", "media", "font", "stylesheet")
            else r.continue_())

        try:
            while queue and crawled < max_pages:
                url, depth = queue.pop(0)
                try:
                    # domcontentloaded is reliable for WordPress/JS sites —
                    # networkidle never fires when GTM/analytics keep polling.
                    nav = await page.goto(url, wait_until="domcontentloaded", timeout=30000)
                    if nav is not None and nav.status >= 400:
                        # An error page is not content; let the plain-HTTP
                        # fallback below try the other identities.
                        raise RuntimeError(f"HTTP {nav.status}")
                    # Extra wait for JS-rendered content to appear in DOM
                    await page.wait_for_timeout(1500)
                    html = await page.content()
                    title = await page.title()
                except Exception as e:
                    # Fall back to plain HTTP for this page rather than skipping it
                    try:
                        async with httpx.AsyncClient(follow_redirects=True, timeout=REQUEST_TIMEOUT, headers=FETCH_HEADERS) as hclient:
                            resp = await fetch(hclient, url)
                            if resp.status_code >= 400:
                                raise RuntimeError(f"HTTP {resp.status_code}")
                            html = resp.text
                            title = _extract_title(html)
                    except Exception as e2:
                        yield {"type": "page", "url": url, "status": "failed", "error": str(e2)}
                        continue

                markdown = _html_to_markdown(html)
                word_count = len(markdown.split())
                if word_count < MIN_WORD_COUNT:
                    yield {"type": "page", "url": url, "status": "failed",
                           "error": f"too little content ({word_count} words)"}
                    continue

                content_hash = hashlib.sha256(markdown.encode()).hexdigest()
                if content_hash in content_hashes:
                    continue
                content_hashes.add(content_hash)
                crawled += 1

                yield {
                    "type": "page",
                    "url": url,
                    "title": title,
                    "markdown": markdown,
                    "word_count": word_count,
                    "content_hash": content_hash,
                    "status": "crawled",
                }

                if depth < max_depth:
                    hrefs = await page.eval_on_selector_all(
                        "a[href]", "els => els.map(e => e.href)"
                    )
                    for href in hrefs:
                        abs_url = urljoin(url, href)
                        norm = _normalize_url(abs_url)
                        if norm not in visited and _is_same_domain(base_url, abs_url) and _is_indexable_url(abs_url):
                            visited.add(norm)
                            queue.append((abs_url, depth + 1))

                yield {"type": "progress", "crawled": crawled,
                       "total": min(crawled + len(queue), max_pages)}
        finally:
            await browser.close()


# ── URL utilities (unchanged) ────────────────────────────────────────────────

def _normalize_url(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.rstrip("/") or "/"
    return f"{parsed.scheme}://{parsed.netloc}{path}".lower()


def _is_same_domain(base_url: str, url: str) -> bool:
    base_netloc = urlparse(base_url).netloc.removeprefix('www.')
    target_netloc = urlparse(url).netloc.removeprefix('www.')
    return base_netloc == target_netloc


def _is_indexable_url(url: str) -> bool:
    parsed = urlparse(url)
    skip_exts = {'.pdf', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.css', '.js', '.zip', '.mp4', '.mp3', '.webp'}
    skip_patterns = {'#', 'mailto:', 'tel:', 'javascript:'}
    if any(url.lower().startswith(p) or p in url for p in skip_patterns):
        return False
    if any(parsed.path.lower().endswith(ext) for ext in skip_exts):
        return False
    return True


def _extract_title(html: str) -> str:
    match = re.search(r'<title[^>]*>(.*?)</title>', html, re.IGNORECASE | re.DOTALL)
    return match.group(1).strip() if match else ""


def _extract_links(html: str, base_url: str) -> list[str]:
    links: list[str] = []
    for match in re.finditer(r'<a[^>]+href=["\']([^"\']+)["\']', html, re.IGNORECASE):
        href = match.group(1)
        abs_url = urljoin(base_url, href)
        links.append(abs_url)
    return links


def _html_to_markdown(html: str) -> str:
    """HTML → text with rough structure preserved. Cheap regex approach;
    good enough for crawl-time extraction. If quality becomes a problem,
    swap in `trafilatura` (~2ms/page)."""
    for tag in ['script', 'style', 'nav', 'footer', 'header', 'aside']:
        html = re.sub(rf'<{tag}[^>]*>.*?</{tag}>', '', html, flags=re.IGNORECASE | re.DOTALL)

    for i in range(1, 7):
        html = re.sub(rf'<h{i}[^>]*>(.*?)</h{i}>', rf'\n{"#" * i} \1\n', html, flags=re.IGNORECASE | re.DOTALL)

    html = re.sub(r'<br\s*/?>', '\n', html, flags=re.IGNORECASE)
    html = re.sub(r'<p[^>]*>(.*?)</p>', r'\n\1\n', html, flags=re.IGNORECASE | re.DOTALL)
    html = re.sub(r'<li[^>]*>(.*?)</li>', r'\n- \1', html, flags=re.IGNORECASE | re.DOTALL)

    text = re.sub(r'<[^>]+>', '', html)
    lines = [line.strip() for line in text.split('\n')]
    text = '\n'.join(line for line in lines if line)

    text = (
        text.replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
            .replace('&nbsp;', ' ').replace('&#39;', "'").replace('&quot;', '"')
    )
    return text.strip()
