"""Request/response models for all routes. Keep every route schema here —
duplicating them inline in a route file is how the old drifted ChatRequest
copies happened."""
from typing import Optional

from pydantic import BaseModel


# ── /chat ────────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    question: str
    bot_id: str
    doc_ids: list[str] = []
    history: list[dict] = []
    session_id: str = "default"
    bot_type: str = "general"
    custom_instructions: str = ""
    # Optional per-request override for the answer-generation model.
    # Backend selects this based on the user's plan tier (Plan.features.model).
    chat_model: Optional[str] = None
    # The display name of the bot / site the assistant represents. Used to
    # brand the system prompt ("You are the assistant for {bot_name}").
    bot_name: str = ""
    # Live data connectors the agentic loop may query via tool calls.
    # Shape per item: {id, name, description, type, spreadsheet_id, tab_name}
    connectors: list[dict] = []
    # Hard spend ceiling for this request, in tokens (remaining credits x
    # tokens-per-credit, computed by the backend). None = no ceiling. The
    # prompt is counted BEFORE every model call and the request is refused
    # when it can't fit, so usage never overshoots the plan cap.
    token_budget: Optional[int] = None


class SummarizeRequest(BaseModel):
    conversation: str


# ── /index, /sync ────────────────────────────────────────────────────────

class DocSync(BaseModel):
    doc_id: str
    # Omitted on the cheap probe the backend sends before every chat: the
    # service answers with the ids it does not hold, and only those are
    # re-sent with their data. A site index is half a megabyte.
    indexed_data: Optional[dict] = None


class SyncRequest(BaseModel):
    bot_id: str
    documents: list[DocSync]


# ── /crawl ───────────────────────────────────────────────────────────────

class CrawlRequest(BaseModel):
    url: str
    bot_id: str
    max_pages: int = 50
    max_depth: int = 3
    urls: list[str] = []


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
