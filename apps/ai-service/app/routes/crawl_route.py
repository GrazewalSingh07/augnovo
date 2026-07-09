import json
import logging
import re
from pathlib import Path
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import Optional

from app.config import WORKSPACE_ROOT
from app.services.crawler import crawl_website, discover_sitemap_urls
from app.services.indexer import index_document
from app.services.site_assembler import PageInput, build_site_markdown

router = APIRouter()
logger = logging.getLogger(__name__)


class CrawlRequest(BaseModel):
    url: str
    bot_id: str
    max_pages: int = 50
    max_depth: int = 3


class IndexPageRequest(BaseModel):
    bot_id: str
    url: str
    title: str = ""
    markdown: str


class SitePage(BaseModel):
    url: str
    title: str = ""
    markdown: str = ""


class IndexSiteRequest(BaseModel):
    bot_id: str
    site_url: str
    pages: list[SitePage]


@router.post("/crawl")
async def crawl_site(req: CrawlRequest):
    """
    Crawl a website and stream results as NDJSON (newline-delimited JSON).
    Each line is a JSON object with type: status | progress | page.
    """
    async def stream():
        async for result in crawl_website(req.url, req.max_pages, req.max_depth):
            yield json.dumps(result) + "\n"
        yield json.dumps({"type": "done"}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@router.post("/crawl/discover")
async def discover_pages(req: CrawlRequest):
    """Quick sitemap-based discovery without full crawl."""
    urls = await discover_sitemap_urls(req.url, req.max_pages)
    return {"urls": urls, "source": "sitemap" if urls else "none"}


@router.post("/crawl/index-page")
async def index_crawled_page(req: IndexPageRequest):
    """Index a single crawled page's markdown content."""
    # Save markdown as .md file
    upload_dir = WORKSPACE_ROOT / req.bot_id / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)

    # Create a clean filename from URL
    safe_name = req.url.replace("https://", "").replace("http://", "").replace("/", "_").replace("?", "_")[:80]
    file_path = upload_dir / f"{safe_name}.md"

    # Write markdown with title as heading
    content = f"# {req.title}\n\nSource: {req.url}\n\n{req.markdown}"
    file_path.write_text(content, encoding="utf-8")

    try:
        result = await index_document(req.bot_id, str(file_path), f"{req.title or safe_name}.md")
        return {
            "doc_id": result["doc_id"],
            "status": "ready",
            "page_count": result.get("page_count", 0),
            "doc_title": result.get("doc_title", req.title),
            "indexed_data": result.get("indexed_data"),
            "tokens_used": result.get("tokens_used"),
        }
    except Exception as e:
        raise HTTPException(500, f"Indexing failed: {str(e)}")


@router.post("/crawl/index-site")
async def index_crawled_site(req: IndexSiteRequest):
    """
    Assemble N crawled pages into a single structured markdown document
    (URL-derived hierarchy), then hand it to PageIndex as one document
    so the whole site is navigable as one tree instead of N flat docs.
    """
    if not req.pages:
        raise HTTPException(400, "No pages provided")

    page_inputs = [
        PageInput(url=p.url, title=p.title, markdown=p.markdown)
        for p in req.pages
        if p.markdown.strip()
    ]
    if not page_inputs:
        raise HTTPException(400, "All provided pages have empty markdown")

    site_title, assembled = build_site_markdown(req.site_url, page_inputs)

    upload_dir = WORKSPACE_ROOT / req.bot_id / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    safe_host = re.sub(r"[^a-zA-Z0-9.-]+", "_", site_title)[:80] or "site"
    filename = f"site-{safe_host}.md"
    file_path = upload_dir / filename
    file_path.write_text(assembled, encoding="utf-8")

    try:
        result = await index_document(req.bot_id, str(file_path), filename)
        return {
            "doc_id": result["doc_id"],
            "status": "ready",
            "page_count": result.get("page_count", 0),
            "doc_title": result.get("doc_title", site_title),
            "indexed_data": result.get("indexed_data"),
            "tokens_used": result.get("tokens_used"),
            "pages_indexed": len(page_inputs),
            "pages_skipped": len(req.pages) - len(page_inputs),
        }
    except Exception as e:
        raise HTTPException(500, f"Site indexing failed: {str(e)}")
