from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Import config first to set up sys.path and env vars
import app.config  # noqa: F401

from app.middleware import BearerAuthMiddleware
from app.routes.index_route import router as index_router
from app.routes.chat_route import router as chat_router
from app.routes.crawl_route import router as crawl_router

app = FastAPI(title="Augnovo AI Service")

# Bearer-token gate BEFORE CORS so unauthenticated requests never reach the
# routes at all. `/health` and `/` are bypassed inside the middleware for ALB
# health checks and uptime monitors.
app.add_middleware(BearerAuthMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(index_router)
app.include_router(chat_router)
app.include_router(crawl_router)


@app.get("/")
async def root():
    return {"status": "ok"}

@app.get("/health")
async def health():
    return {"status": "ok"}
