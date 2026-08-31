import json
import logging
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from crawler import crawl_website, discover_sitemap_urls

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="Augnovo Crawler Service")


class CrawlRequest(BaseModel):
    url: str
    bot_id: str = ""
    max_pages: int = 50
    max_depth: int = 3


@app.get("/")
def health():
    return {"status": "ok", "service": "crawler"}


@app.post("/crawl")
async def crawl_site(req: CrawlRequest):
    async def stream():
        async for result in crawl_website(req.url, req.max_pages, req.max_depth):
            yield json.dumps(result) + "\n"
        yield json.dumps({"type": "done"}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@app.post("/crawl/discover")
async def discover_pages(req: CrawlRequest):
    urls = await discover_sitemap_urls(req.url, req.max_pages)
    return {"urls": urls, "source": "sitemap" if urls else "none"}
