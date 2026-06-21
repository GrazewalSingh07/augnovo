import shutil
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from app.config import WORKSPACE_ROOT
from app.services.indexer import index_document, list_documents, delete_document
from app.services.knowledge_base import list_kb_docs, list_kb_concepts, get_kb_context

router = APIRouter()


@router.post("/index")
async def index_file(
    file: UploadFile = File(...),
    bot_id: str = Form(...),
):
    if not file.filename:
        raise HTTPException(400, "No file provided")

    # Save upload
    upload_dir = WORKSPACE_ROOT / bot_id / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_path = upload_dir / file.filename

    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        result = await index_document(bot_id, str(file_path), file.filename)
        return {
            "doc_id": result["doc_id"],
            "status": "ready",
            "page_count": result.get("page_count", 0),
            "doc_title": result.get("doc_title", file.filename),
        }
    except Exception as e:
        raise HTTPException(500, f"Indexing failed: {str(e)}")


@router.get("/documents/{bot_id}")
async def get_documents(bot_id: str):
    return list_documents(bot_id)


@router.delete("/documents/{bot_id}/{doc_id}")
async def remove_document(bot_id: str, doc_id: str):
    if delete_document(bot_id, doc_id):
        return {"status": "deleted"}
    raise HTTPException(404, "Document not found")


@router.get("/kb/{bot_id}")
async def get_knowledge_base(bot_id: str):
    """Get knowledge base info for a bot."""
    return {
        "documents": list_kb_docs(bot_id),
        "concepts": list_kb_concepts(bot_id),
    }


@router.get("/kb/{bot_id}/context")
async def get_kb_context_route(bot_id: str, question: str = ""):
    """Get knowledge base context relevant to a question."""
    return {"context": get_kb_context(bot_id, question)}
