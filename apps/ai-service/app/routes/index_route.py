import asyncio
import re
import shutil
import time
import uuid
from pathlib import Path
from typing import List
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from pydantic import BaseModel
from app.config import WORKSPACE_ROOT
from app.services.indexer import index_document, list_documents, delete_document, restore_document, get_client
from app.services.knowledge_base import list_kb_docs, list_kb_concepts, get_kb_context
from app.services.condb_store import store_tree, query_tree

router = APIRouter()

# In-memory indexing jobs — POST /index returns a job_id immediately and the
# backend polls GET /index/jobs/{job_id} until done/failed. Jobs live only in
# this process: a service restart loses them, and the backend's poller treats
# the resulting 404 as a failure so the doc can be reprocessed.
_jobs: dict = {}
_JOB_TTL_SECONDS = 3600


def _prune_jobs():
    cutoff = time.time() - _JOB_TTL_SECONDS
    for jid in [jid for jid, job in _jobs.items() if job["created_at"] < cutoff]:
        _jobs.pop(jid, None)


async def _run_index_job(job_id: str, bot_id: str, file_path: Path, filename: str):
    job = _jobs[job_id]
    try:
        result = await index_document(bot_id, str(file_path), filename)
        job["result"] = {
            "doc_id": result["doc_id"],
            "page_count": result.get("page_count", 0),
            "doc_title": result.get("doc_title", filename),
            "indexed_data": result.get("indexed_data"),
            "tokens_used": result.get("tokens_used"),
            "extracted_text": result.get("extracted_text", ""),
        }
        job["status"] = "done"
    except Exception as e:
        job["status"] = "failed"
        job["error"] = str(e)
    finally:
        job["task"] = None


@router.post("/index", status_code=202)
async def index_file(
    file: UploadFile = File(...),
    bot_id: str = Form(...),
):
    if not file.filename:
        raise HTTPException(400, "No file provided")

    # Both values steer filesystem paths — never trust them raw.
    # bot_id must be a plain id (Mongo ObjectId in practice)…
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", bot_id or ""):
        raise HTTPException(400, "Invalid bot_id")
    # …and the multipart filename is stripped to a basename with a safe charset
    # so "../../<victim>/conversations/default.json" can never be written.
    safe_name = re.sub(r"[^\w.\- ]", "_", Path(file.filename).name)[:120]
    if not safe_name or safe_name.startswith("."):
        safe_name = f"upload-{uuid.uuid4().hex[:8]}.md"

    # Save upload
    upload_dir = WORKSPACE_ROOT / bot_id / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_path = upload_dir / safe_name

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

    _prune_jobs()
    job_id = str(uuid.uuid4())
    _jobs[job_id] = {
        "status": "processing",
        "result": None,
        "error": None,
        "created_at": time.time(),
        "task": None,
    }
    # Keep the task reference on the job so it isn't garbage-collected mid-run
    _jobs[job_id]["task"] = asyncio.create_task(
        _run_index_job(job_id, bot_id, file_path, file.filename)
    )
    return {"job_id": job_id, "status": "processing"}


@router.get("/index/jobs/{job_id}")
async def get_index_job(job_id: str):
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    resp = {"job_id": job_id, "status": job["status"]}
    if job["status"] == "done":
        resp["result"] = job["result"]
    elif job["status"] == "failed":
        resp["error"] = job["error"]
    return resp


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
    Called by the backend before chat to ensure all docs are available.
    Also rebuilds ConDB trees for any restored doc that is missing one —
    this covers the case where the AI service restarted and SQLite is stale."""
    client = get_client(req.bot_id)
    restored = []
    condb_rebuilt = []

    for doc in req.documents:
        was_missing = doc.doc_id not in client.documents
        if was_missing:
            if restore_document(req.bot_id, doc.doc_id, doc.indexed_data):
                restored.append(doc.doc_id)

        # Rebuild ConDB tree if missing — a quick probe query returns [] on miss
        probe = query_tree(req.bot_id, doc.doc_id, "test")
        if probe is not None and len(probe) == 0:
            # ConDB mapping missing — rebuild from restored document data
            try:
                restored_doc = client.documents.get(doc.doc_id, {})
                import json as _json
                structure_raw = client.get_document_structure(doc.doc_id)
                structure = _json.loads(structure_raw)
                tree_dict = {
                    "doc_name": restored_doc.get("doc_name", doc.doc_id),
                    "doc_description": restored_doc.get("doc_description", ""),
                    "structure": structure.get("structure", []) if isinstance(structure, dict) else structure,
                }
                store_tree(req.bot_id, doc.doc_id, tree_dict)
                condb_rebuilt.append(doc.doc_id)
            except Exception as e:
                import logging
                logging.getLogger(__name__).warning(f"ConDB rebuild failed for {doc.doc_id}: {e}")

    return {
        "restored": restored,
        "condb_rebuilt": condb_rebuilt,
        "total_loaded": len(client.documents),
    }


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
