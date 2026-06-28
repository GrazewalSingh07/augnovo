from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import litellm
from app.config import LLM_MODEL
from app.services.retriever import chat_stream

router = APIRouter()


class ChatRequest(BaseModel):
    question: str
    bot_id: str
    doc_ids: list = []
    history: list = []
    session_id: str = "default"
    bot_type: str = "general"
    custom_instructions: str = ""


@router.post("/chat")
async def chat(req: ChatRequest):
    async def generate():
        async for chunk in chat_stream(
            question=req.question,
            bot_id=req.bot_id,
            doc_ids=req.doc_ids,
            history=req.history,
            session_id=req.session_id,
            bot_type=req.bot_type,
            custom_instructions=req.custom_instructions,
        ):
            yield chunk

    return StreamingResponse(generate(), media_type="text/plain")


class SummarizeRequest(BaseModel):
    conversation: str


@router.post("/summarize")
async def summarize(req: SummarizeRequest):
    response = await litellm.acompletion(
        model=LLM_MODEL,
        messages=[{
            "role": "user",
            "content": f"Summarize this conversation in 1-2 sentences. Focus on what the user asked about and whether they got help.\n\n{req.conversation[:4000]}",
        }],
        temperature=0.2,
    )
    return {"summary": response.choices[0].message.content.strip()}
