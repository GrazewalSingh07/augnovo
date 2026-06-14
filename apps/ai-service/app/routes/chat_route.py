from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from ..models.schemas import ChatRequest
from ..services.retriever import chat_stream

router = APIRouter()

@router.post("/chat")
async def chat(req: ChatRequest):
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty")
    if not req.doc_ids:
        raise HTTPException(status_code=400, detail="At least one doc_id required")

    history = [{"role": m.role, "content": m.content} for m in (req.history or [])]

    async def generate():
        async for chunk in chat_stream(req.question, req.doc_ids, history):
            yield chunk

    return StreamingResponse(generate(), media_type="text/plain")
