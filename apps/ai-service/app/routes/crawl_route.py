import json
import logging
import os
import re
from pathlib import Path
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

import httpx

from app.config import WORKSPACE_ROOT
from app.services.indexer import index_document
from app.services.site_assembler import PageInput, build_site_markdown

router = APIRouter()
logger = logging.getLogger(__name__)

CRAWLER_URL = os.getenv("CRAWLER_URL", "http://augnovo-crawler:80")
_CRAWLER_TOKEN = (os.getenv("CRAWLER_TOKEN") or os.getenv("AI_SERVICE_TOKEN") or "").strip()
CRAWLER_HEADERS = {"Authorization": f"Bearer {_CRAWLER_TOKEN}"} if _CRAWLER_TOKEN else {}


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
    """Proxy to the crawler service which runs Playwright/httpx."""
    async def stream():
        try:
            async with httpx.AsyncClient(timeout=300) as client:
                async with client.stream("POST", f"{CRAWLER_URL}/crawl", json=req.model_dump(), headers=CRAWLER_HEADERS) as resp:
                    async for line in resp.aiter_lines():
                        if line:
                            yield line + "\n"
        except Exception as e:
            logger.error(f"Crawler service error: {e}")
            yield json.dumps({"type": "error", "message": "Crawler service unavailable"}) + "\n"
        yield json.dumps({"type": "done"}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@router.post("/crawl/discover")
async def discover_pages(req: CrawlRequest):
    """Proxy to the crawler service for sitemap discovery."""
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(f"{CRAWLER_URL}/crawl/discover", json=req.model_dump(), headers=CRAWLER_HEADERS)
            return resp.json()
    except Exception as e:
        logger.error(f"Crawler service error: {e}")
        return {"urls": [], "source": "none"}


@router.post("/crawl/index-page")
async def index_crawled_page(req: IndexPageRequest):
    """Index a single crawled page's markdown content."""
    upload_dir = WORKSPACE_ROOT / req.bot_id / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)

    safe_name = req.url.replace("https://", "").replace("http://", "").replace("/", "_").replace("?", "_")[:80]
    file_path = upload_dir / f"{safe_name}.md"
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
    """Assemble crawled pages into one document and index it."""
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
