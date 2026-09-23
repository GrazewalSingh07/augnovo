import json
import logging

import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.config import CRAWLER_TOKEN, CRAWLER_URL
from app.models.schemas import CrawlRequest, IndexPageRequest, IndexSiteRequest
from app.services.indexer import index_crawled_page, index_crawled_site
from app.services.site_assembler import PageInput
from app.utils import is_valid_bot_id

router = APIRouter()
logger = logging.getLogger(__name__)

CRAWLER_HEADERS = {"Authorization": f"Bearer {CRAWLER_TOKEN}"} if CRAWLER_TOKEN else {}


def _require_valid_bot_id(bot_id: str):
    if not is_valid_bot_id(bot_id):
        raise HTTPException(400, "Invalid bot_id")


@router.post("/crawl")
async def crawl_site(req: CrawlRequest):
    """Proxy to the crawler service which runs Playwright/httpx."""
    _require_valid_bot_id(req.bot_id)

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
    _require_valid_bot_id(req.bot_id)
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(f"{CRAWLER_URL}/crawl/discover", json=req.model_dump(), headers=CRAWLER_HEADERS)
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        logger.error(f"Crawler service error: {e}")
        return {"urls": [], "source": "none"}


@router.post("/crawl/index-page")
async def index_crawled_page_route(req: IndexPageRequest):
    """Index a single crawled page's markdown content."""
    _require_valid_bot_id(req.bot_id)
    try:
        return await index_crawled_page(req.bot_id, req.url, req.title, req.markdown)
    except Exception as e:
        raise HTTPException(500, f"Indexing failed: {str(e)}")


@router.post("/crawl/index-site")
async def index_crawled_site_route(req: IndexSiteRequest):
    """Assemble crawled pages into one document and index it."""
    _require_valid_bot_id(req.bot_id)
    if not req.pages:
        raise HTTPException(400, "No pages provided")

    page_inputs = [
        PageInput(url=p.url, title=p.title, markdown=p.markdown)
        for p in req.pages
        if p.markdown.strip()
    ]
    if not page_inputs:
        raise HTTPException(400, "All provided pages have empty markdown")

    try:
        result = await index_crawled_site(req.bot_id, req.site_url, page_inputs)
        result["pages_indexed"] = len(page_inputs)
        result["pages_skipped"] = len(req.pages) - len(page_inputs)
        return result
    except Exception as e:
        raise HTTPException(500, f"Site indexing failed: {str(e)}")
