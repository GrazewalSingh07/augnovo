from pydantic import BaseModel
from typing import Optional

class IndexResponse(BaseModel):
    doc_id: str
    page_count: int
    doc_title: str
    status: str = "ready"

class ChatMessage(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    question: str
    doc_ids: list[str]
    history: Optional[list[ChatMessage]] = []
    bot_id: Optional[str] = None
