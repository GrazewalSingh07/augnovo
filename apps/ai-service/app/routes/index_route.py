import asyncio
import shutil
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, UploadFile, File, Form, HTTPException

from app.config import WORKSPACE_ROOT
from app.constants import FINISHED_JOB_TTL_SECONDS, JOB_TTL_SECONDS
from app.models.schemas import SyncRequest
from app.services.indexer import (
    delete_document,
    index_document,
    list_documents,
    purge_bot,
    sync_documents,
)
from app.services.knowledge_base import get_kb_context, list_kb_concepts, list_kb_docs
from app.utils import csv_to_markdown, ensure_markdown_structure, is_valid_bot_id, sanitize_filename, txt_to_markdown

router = APIRouter()

# In-memory indexing jobs — POST /index returns a job_id immediately and the
# backend polls GET /index/jobs/{job_id} until done/failed. Jobs live only in
# this process: a service restart loses them, and the backend's poller treats
# the resulting 404 as a failure so the doc can be reprocessed.
_jobs: dict = {}


def _prune_jobs():
    now = time.time()
    for jid, job in list(_jobs.items()):
        # Finished jobs hold big payloads (indexed_data, extracted_text) —
        # drop them quickly once the backend has had time to poll.
        ttl = JOB_TTL_SECONDS if job["status"] == "processing" else FINISHED_JOB_TTL_SECONDS
        anchor = job.get("finished_at") or job["created_at"]
        if anchor < now - ttl:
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
        job["finished_at"] = time.time()
        job["task"] = None


@router.post("/index", status_code=202)
async def index_file(
    file: UploadFile = File(...),
    bot_id: str = Form(...),
):
    if not file.filename:
        raise HTTPException(400, "No file provided")

    # Both values steer filesystem paths — never trust them raw.
    if not is_valid_bot_id(bot_id):
        raise HTTPException(400, "Invalid bot_id")
    safe_name = sanitize_filename(file.filename)

    # Save upload
    upload_dir = WORKSPACE_ROOT / bot_id / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_path = upload_dir / safe_name

    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    # PageIndex reads PDF and Markdown only, so text-ish uploads are converted
    # first: .txt gets headings promoted, .csv becomes a Markdown table.
    if file_path.suffix == ".txt":
        md_path = file_path.with_suffix(".md")
        raw = file_path.read_text(encoding="utf-8", errors="replace")
        md_path.write_text(txt_to_markdown(raw), encoding="utf-8")
        file_path.unlink(missing_ok=True)
        file_path = md_path
    elif file_path.suffix in (".csv", ".tsv"):
        md_path = file_path.with_suffix(".md")
        title = Path(file.filename).stem
        md_path.write_text(csv_to_markdown(file_path.read_bytes(), title), encoding="utf-8")
        file_path.unlink(missing_ok=True)
        file_path = md_path

    # Whatever produced the Markdown (upload, Google Doc, the conversions
    # above), it must have headings or the tree comes out empty.
    if file_path.suffix == ".md":
        raw = file_path.read_text(encoding="utf-8", errors="replace")
        file_path.write_text(ensure_markdown_structure(raw), encoding="utf-8")

    _prune_jobs()
    job_id = str(uuid.uuid4())
    _jobs[job_id] = {
        "status": "processing",
        "result": None,
        "error": None,
        "created_at": time.time(),
        "finished_at": None,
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


def _require_valid_bot_id(bot_id: str):
    if not is_valid_bot_id(bot_id):
        raise HTTPException(400, "Invalid bot_id")


@router.get("/documents/{bot_id}")
async def get_documents(bot_id: str):
    _require_valid_bot_id(bot_id)
    return list_documents(bot_id)


@router.delete("/documents/{bot_id}/{doc_id}")
async def remove_document(bot_id: str, doc_id: str):
    _require_valid_bot_id(bot_id)
    if delete_document(bot_id, doc_id):
        return {"status": "deleted"}
    raise HTTPException(404, "Document not found")


@router.delete("/bots/{bot_id}")
async def remove_bot(bot_id: str):
    """The bot is gone from the backend: drop every indexed document, the
    ConDB store, the knowledge-base wiki and all conversation memory."""
    _require_valid_bot_id(bot_id)
    return {"status": "purged", "existed": purge_bot(bot_id)}


@router.post("/sync")
async def sync_documents_route(req: SyncRequest):
    """Restore indexed documents from MongoDB into the AI service memory.
    Called by the backend before chat to ensure all docs are available."""
    _require_valid_bot_id(req.bot_id)
    return sync_documents(req.bot_id, req.documents)


@router.get("/kb/{bot_id}")
async def get_knowledge_base(bot_id: str):
    """Get knowledge base info for a bot."""
    _require_valid_bot_id(bot_id)
    return {
        "documents": list_kb_docs(bot_id),
        "concepts": list_kb_concepts(bot_id),
    }


@router.get("/kb/{bot_id}/context")
async def get_kb_context_route(bot_id: str, question: str = ""):
    """Get knowledge base context relevant to a question."""
    _require_valid_bot_id(bot_id)
    return {"context": get_kb_context(bot_id, question)}
