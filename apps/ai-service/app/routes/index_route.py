import shutil
from pathlib import Path
from typing import List
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from pydantic import BaseModel
from app.config import WORKSPACE_ROOT
from app.services.indexer import index_document, list_documents, delete_document, restore_document, get_client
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

    # Convert .txt to .md with proper markdown formatting
    if file_path.suffix == ".txt":
        md_path = file_path.with_suffix(".md")
        raw = file_path.read_text(encoding="utf-8", errors="replace")
        lines = raw.split("\n")
        formatted = []
        for line in lines:
            stripped = line.strip()
            # Detect section headers: all-caps lines (3+ chars, no punctuation at end)
            if (stripped
                and stripped == stripped.upper()
                and len(stripped) >= 3
                and stripped[-1] not in ".,:;!?-—"
                and any(c.isalpha() for c in stripped)):
                formatted.append(f"\n## {stripped.title()}\n")
            else:
                formatted.append(line)
        md_path.write_text("\n".join(formatted), encoding="utf-8")
        file_path.unlink(missing_ok=True)
        file_path = md_path

    try:
        result = await index_document(bot_id, str(file_path), file.filename)
        return {
            "doc_id": result["doc_id"],
            "status": "ready",
            "page_count": result.get("page_count", 0),
            "doc_title": result.get("doc_title", file.filename),
            "indexed_data": result.get("indexed_data"),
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


class DocSync(BaseModel):
    doc_id: str
    indexed_data: dict


class SyncRequest(BaseModel):
    bot_id: str
    documents: List[DocSync]


@router.post("/sync")
async def sync_documents(req: SyncRequest):
    """Restore indexed documents from MongoDB into the AI service memory.
    Called by the backend before chat to ensure all docs are available."""
    client = get_client(req.bot_id)
    restored = []
    for doc in req.documents:
        if doc.doc_id not in client.documents:
            if restore_document(req.bot_id, doc.doc_id, doc.indexed_data):
                restored.append(doc.doc_id)
    return {"restored": restored, "total_loaded": len(client.documents)}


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
