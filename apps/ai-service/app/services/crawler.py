"""
Website crawler service using Crawl4AI.
Crawls a website and returns clean markdown for each page.
"""
import asyncio
import hashlib
import logging
import re
from urllib.parse import urljoin, urlparse
from typing import AsyncGenerator
from pathlib import Path

import httpx

logger = logging.getLogger(__name__)


async def discover_sitemap_urls(base_url: str, max_pages: int = 50) -> list[str]:
    """Try to find URLs from sitemap.xml first."""
    parsed = urlparse(base_url)
    sitemap_urls_to_try = [
        f"{parsed.scheme}://{parsed.netloc}/sitemap.xml",
        f"{parsed.scheme}://{parsed.netloc}/sitemap_index.xml",
    ]

    urls = []
    async with httpx.AsyncClient(follow_redirects=True, timeout=15) as client:
        for sitemap_url in sitemap_urls_to_try:
            try:
                resp = await client.get(sitemap_url)
                if resp.status_code == 200 and '<url>' in resp.text:
                    # Extract URLs from sitemap XML
                    locs = re.findall(r'<loc>\s*(.*?)\s*</loc>', resp.text)
                    urls.extend(locs[:max_pages])
                    if urls:
                        logger.info(f"Found {len(urls)} URLs from sitemap: {sitemap_url}")
                        return urls[:max_pages]
            except Exception as e:
                logger.debug(f"Sitemap fetch failed for {sitemap_url}: {e}")

    return urls


async def crawl_website(
    base_url: str,
    max_pages: int = 50,
    max_depth: int = 3,
) -> AsyncGenerator[dict, None]:
    """
    Crawl a website and yield page results as they're crawled.
    Each yielded dict has: url, title, markdown, word_count, content_hash, status
    Falls back to simple HTTP crawling if crawl4ai is not available.
    """
    try:
        from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig
        yield {"type": "status", "message": "Starting browser-based crawl..."}
        async for result in _crawl_with_crawl4ai(base_url, max_pages, max_depth):
            yield result
    except ImportError:
        logger.info("crawl4ai not available, falling back to HTTP crawler")
        yield {"type": "status", "message": "Starting HTTP crawl..."}
        async for result in _crawl_with_httpx(base_url, max_pages, max_depth):
            yield result


async def _crawl_with_crawl4ai(
    base_url: str, max_pages: int, max_depth: int
) -> AsyncGenerator[dict, None]:
    """Crawl using crawl4ai with full JS rendering."""
    from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig

    browser_config = BrowserConfig(headless=True)
    crawl_config = CrawlerRunConfig(
        word_count_threshold=50,
        excluded_tags=["nav", "footer", "header", "aside", "script", "style"],
        exclude_external_links=True,
    )

    visited = set()
    queue = [(base_url, 0)]  # (url, depth)

    async with AsyncWebCrawler(config=browser_config) as crawler:
        while queue and len(visited) < max_pages:
            url, depth = queue.pop(0)
            normalized = _normalize_url(url)

            if normalized in visited:
                continue
            visited.add(normalized)

            try:
                result = await crawler.arun(url=url, config=crawl_config)

                if not result.success:
                    yield {"type": "page", "url": url, "status": "failed", "error": "Crawl failed"}
                    continue

                markdown = result.markdown_v2.fit_markdown if hasattr(result, 'markdown_v2') and result.markdown_v2 else result.markdown or ""
                title = result.metadata.get("title", "") if result.metadata else ""

                content_hash = hashlib.md5(markdown.encode()).hexdigest()
                word_count = len(markdown.split())

                yield {
                    "type": "page",
                    "url": url,
                    "title": title,
                    "markdown": markdown,
                    "word_count": word_count,
                    "content_hash": content_hash,
                    "status": "crawled",
                }

                # Discover new links
                if depth < max_depth and result.links:
                    internal_links = result.links.get("internal", [])
                    for link in internal_links:
                        link_url = link.get("href", "") if isinstance(link, dict) else str(link)
                        abs_url = urljoin(url, link_url)
                        norm = _normalize_url(abs_url)
                        if norm not in visited and _is_same_domain(base_url, abs_url) and _is_indexable_url(abs_url):
                            queue.append((abs_url, depth + 1))

            except Exception as e:
                logger.error(f"Error crawling {url}: {e}")
                yield {"type": "page", "url": url, "status": "failed", "error": str(e)}

            yield {"type": "progress", "crawled": len(visited), "total": len(visited) + len(queue)}


async def _crawl_with_httpx(
    base_url: str, max_pages: int, max_depth: int
) -> AsyncGenerator[dict, None]:
    """Lightweight HTTP-only crawler (no JS rendering). Good fallback."""
    visited = set()
    queue = [(base_url, 0)]

    async with httpx.AsyncClient(follow_redirects=True, timeout=30, headers={
        "User-Agent": "AugnovoBot/1.0 (website indexing)"
    }) as client:
        while queue and len(visited) < max_pages:
            url, depth = queue.pop(0)
            normalized = _normalize_url(url)

            if normalized in visited:
                continue
            visited.add(normalized)

            try:
                resp = await client.get(url)
                if resp.status_code != 200:
                    yield {"type": "page", "url": url, "status": "failed", "error": f"HTTP {resp.status_code}"}
                    continue

                content_type = resp.headers.get("content-type", "")
                if "text/html" not in content_type:
                    continue

                html = resp.text
                title = _extract_title(html)
                markdown = _html_to_markdown(html)
                content_hash = hashlib.md5(markdown.encode()).hexdigest()
                word_count = len(markdown.split())

                if word_count < 30:
                    continue

                yield {
                    "type": "page",
                    "url": url,
                    "title": title,
                    "markdown": markdown,
                    "word_count": word_count,
                    "content_hash": content_hash,
                    "status": "crawled",
                }

                # Discover links
                if depth < max_depth:
                    for link_url in _extract_links(html, url):
                        norm = _normalize_url(link_url)
                        if norm not in visited and _is_same_domain(base_url, link_url) and _is_indexable_url(link_url):
                            queue.append((link_url, depth + 1))

            except Exception as e:
                logger.error(f"Error crawling {url}: {e}")
                yield {"type": "page", "url": url, "status": "failed", "error": str(e)}

            yield {"type": "progress", "crawled": len(visited), "total": len(visited) + len(queue)}

            # Polite delay
            await asyncio.sleep(1)


def _normalize_url(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.rstrip("/") or "/"
    return f"{parsed.scheme}://{parsed.netloc}{path}".lower()


def _is_same_domain(base_url: str, url: str) -> bool:
    return urlparse(base_url).netloc == urlparse(url).netloc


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
    links = []
    for match in re.finditer(r'<a[^>]+href=["\']([^"\']+)["\']', html, re.IGNORECASE):
        href = match.group(1)
        abs_url = urljoin(base_url, href)
        links.append(abs_url)
    return links


def _html_to_markdown(html: str) -> str:
    """Basic HTML to text extraction — strips tags, keeps text structure."""
    # Remove script, style, nav, footer, header
    for tag in ['script', 'style', 'nav', 'footer', 'header', 'aside']:
        html = re.sub(rf'<{tag}[^>]*>.*?</{tag}>', '', html, flags=re.IGNORECASE | re.DOTALL)

    # Convert headings
    for i in range(1, 7):
        html = re.sub(rf'<h{i}[^>]*>(.*?)</h{i}>', rf'\n{"#" * i} \1\n', html, flags=re.IGNORECASE | re.DOTALL)

    # Convert paragraphs and line breaks
    html = re.sub(r'<br\s*/?>', '\n', html, flags=re.IGNORECASE)
    html = re.sub(r'<p[^>]*>(.*?)</p>', r'\n\1\n', html, flags=re.IGNORECASE | re.DOTALL)
    html = re.sub(r'<li[^>]*>(.*?)</li>', r'\n- \1', html, flags=re.IGNORECASE | re.DOTALL)

    # Strip all remaining tags
    text = re.sub(r'<[^>]+>', '', html)

    # Clean up whitespace
    lines = [line.strip() for line in text.split('\n')]
    text = '\n'.join(line for line in lines if line)

    # Decode entities
    text = text.replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&nbsp;', ' ').replace('&#39;', "'").replace('&quot;', '"')

    return text.strip()
