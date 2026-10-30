import hmac
import json
import logging
import os
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel
from starlette.middleware.base import BaseHTTPMiddleware

from crawler import crawl_website, discover_sitemap_urls, discover_page_links, SiteRefused

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="Augnovo Crawler Service")


# The crawler is an SSRF proxy by nature — it must only accept requests from
# the AI service, never from anything else that can reach the container.
class BearerAuthMiddleware(BaseHTTPMiddleware):
    def __init__(self, application):
        super().__init__(application)
        self.token = (os.getenv("CRAWLER_TOKEN") or os.getenv("AI_SERVICE_TOKEN") or "").strip()
        if not self.token:
            logging.warning(
                "CRAWLER_TOKEN not set — crawler is unauthenticated. "
                "Do not run this way in production."
            )

    async def dispatch(self, request: Request, call_next):
        if not self.token or request.url.path == "/":
            return await call_next(request)
        header = request.headers.get("authorization", "")
        if not header.lower().startswith("bearer "):
            return JSONResponse({"detail": "Unauthorized"}, status_code=401)
        if not hmac.compare_digest(header[7:].strip(), self.token):
            return JSONResponse({"detail": "Unauthorized"}, status_code=401)
        return await call_next(request)


app.add_middleware(BearerAuthMiddleware)


class CrawlRequest(BaseModel):
    url: str
    bot_id: str = ""
    max_pages: int = 50
    max_depth: int = 3
    # Exact pages to fetch (chosen by the owner after discovery). When set,
    # nothing else is crawled and no links are followed.
    urls: list[str] = []


@app.get("/")
def health():
    return {"status": "ok", "service": "crawler"}


@app.post("/crawl")
async def crawl_site(req: CrawlRequest):
    async def stream():
        async for result in crawl_website(req.url, req.max_pages, req.max_depth, req.urls or None):
            yield json.dumps(result) + "\n"
        yield json.dumps({"type": "done"}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@app.post("/crawl/discover")
async def discover_pages(req: CrawlRequest):
    urls = await discover_sitemap_urls(req.url, req.max_pages)
    if urls:
        return {"urls": urls, "source": "sitemap"}
    # No sitemap: the links on the start page are the next best page list.
    try:
        urls = await discover_page_links(req.url, req.max_pages)
    except SiteRefused as e:
        # Tell the owner the site turned us away, with the status, instead of
        # an empty list that reads as "nothing to crawl".
        return {"urls": [], "source": "none", "error": f"The website refused our request (HTTP {e.status}). Its firewall may be blocking automated visitors; ask the site owner to allow AugnovoBot."}
    return {"urls": urls, "source": "links" if urls else "none"}
