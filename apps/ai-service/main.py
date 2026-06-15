from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Import config first to set up sys.path and env vars
import app.config  # noqa: F401

from app.routes.index_route import router as index_router
from app.routes.chat_route import router as chat_router

app = FastAPI(title="Augnovo AI Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(index_router)
app.include_router(chat_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
