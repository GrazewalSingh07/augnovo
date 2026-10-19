import asyncio
import base64
import json
import logging
import shutil
from pathlib import Path

import litellm
from pageindex import PageIndexClient

from app.config import INDEXING_MODEL, NAVIGATION_MODEL, WORKSPACE_ROOT
from app.constants import (
    EXTRACTED_TEXT_MAX_CHARS,
    KB_PREVIEW_INPUT_MAX_CHARS,
    LONG_DOC_PAGE_THRESHOLD,
    MIN_CHARS_PER_PAGE,
    VISION_PAGE_MAX_TOKENS,
)
from app.services.condb_store import delete_tree, forget_bot, query_tree, store_tree, has_tree
from app.services.knowledge_base import compile_document
from app.services.site_assembler import PageInput, build_site_markdown
from app.utils import model_kwargs, safe_slug

logger = logging.getLogger(__name__)
_clients = {}

# Serializes the token-tracked indexing window. PageIndex makes its LLM calls
# internally, so per-call attribution is impossible — without this lock two
# concurrent index jobs would count each other's tokens.
_index_lock = asyncio.Lock()


def get_client(bot_id: str) -> PageIndexClient:
    if bot_id not in _clients:
        workspace = WORKSPACE_ROOT / bot_id
        workspace.mkdir(parents=True, exist_ok=True)
        # No per-model kwargs here: this is a constructor, not a model call,
        # and GPT-5 reasoning is handled process-wide in app/config.py.
        _clients[bot_id] = PageIndexClient(
            model=INDEXING_MODEL,
            retrieve_model=NAVIGATION_MODEL,
            workspace=str(workspace),
        )
    return _clients[bot_id]


def _is_image_heavy_pdf(file_path: str) -> bool:
    """Return True if the PDF has very little extractable text (canvas/design PDF)."""
    try:
        import pymupdf
        doc = pymupdf.open(file_path)
        if not doc.page_count:
            return False
        total_chars = sum(len(page.get_text().strip()) for page in doc)
        avg = total_chars / doc.page_count
        return avg < MIN_CHARS_PER_PAGE
    except Exception:
        return False


async def _pdf_to_markdown_via_vision(file_path: str, filename: str, token_counter: dict) -> str:
    """
    Render each page of an image-heavy PDF to a PNG and ask the LLM to
    transcribe it. Returns a single markdown string ready for indexing.
    Token usage is added to `token_counter` ({"input": n, "output": n}).
    """
    import pymupdf

    doc = pymupdf.open(file_path)
    md_parts = [f"# {Path(filename).stem}\n"]

    for i, page in enumerate(doc):
        mat = pymupdf.Matrix(2.0, 2.0)  # 2× zoom for clarity
        pix = page.get_pixmap(matrix=mat)
        img_bytes = pix.tobytes("png")
        b64 = base64.b64encode(img_bytes).decode()

        prompt = (
            "You are transcribing a page from a PDF document. "
            "Extract ALL text content visible on this page and format it as clean Markdown. "
            "Preserve headings, bullet points, tables, and paragraph structure. "
            "Do not add commentary — output only the transcribed content."
        )
        try:
            resp = await litellm.acompletion(
                model=INDEXING_MODEL,
                **model_kwargs(INDEXING_MODEL),
                messages=[{
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                    ],
                }],
                max_tokens=VISION_PAGE_MAX_TOKENS,
                # Tagged so a concurrently running index job's tracker
                # (which only counts untagged PageIndex-internal calls)
                # doesn't absorb these tokens — we count them ourselves.
                metadata={"scope": "vision"},
            )
            page_md = resp.choices[0].message.content or ""
            usage = getattr(resp, "usage", None)
            if usage:
                token_counter["input"] += getattr(usage, "prompt_tokens", 0) or 0
                token_counter["output"] += getattr(usage, "completion_tokens", 0) or 0
        except Exception as e:
            logger.warning(f"Vision extraction failed for page {i+1}: {e}")
            page_md = f"*[Page {i+1}: could not extract text]*"

        md_parts.append(f"\n## Page {i + 1}\n\n{page_md.strip()}\n")

    return "\n".join(md_parts)


async def _run_tracked_index(client: PageIndexClient, file_path: str, index_tokens: dict) -> str:
    """Run client.index() while counting the tokens of its internal LLM calls.

    PageIndex calls litellm itself, so the only hook is a global success
    callback. To keep attribution correct despite that:
    - the callback is APPENDED and removed in a finally block, never assigned
      over litellm.success_callback (the old code clobbered other callbacks);
    - calls the app makes directly (chat, guard, vision, KB…) carry a
      metadata "scope" tag and are skipped here;
    - _index_lock serializes tracked windows so two index jobs can't count
      each other's untagged calls.
    """
    def token_tracker(kwargs, completion_response, start_time, end_time):
        try:
            meta = (kwargs.get("litellm_params") or {}).get("metadata") or {}
            if meta.get("scope"):
                return  # app-level call, not part of this indexing run
            usage = getattr(completion_response, "usage", None)
            if usage:
                index_tokens["input"] += getattr(usage, "prompt_tokens", 0) or 0
                index_tokens["output"] += getattr(usage, "completion_tokens", 0) or 0
                index_tokens["calls"] += 1
        except Exception as e:
            logger.warning(f"Token tracker error: {e}")

    async with _index_lock:
        litellm.success_callback.append(token_tracker)
        try:
            loop = asyncio.get_running_loop()
            return await loop.run_in_executor(None, client.index, file_path)
        finally:
            try:
                litellm.success_callback.remove(token_tracker)
            except ValueError:
                pass


async def index_document(bot_id: str, file_path: str, filename: str) -> dict:
    """Index a document with PageIndex, then store in ConDB and compile to KB."""
    index_tokens = {"input": 0, "output": 0, "calls": 0}

    # For image-heavy PDFs (design proposals, canvas-based docs) PyMuPDF still
    # returns near-empty text. Fall back to vision extraction → index as markdown.
    if file_path.lower().endswith(".pdf") and _is_image_heavy_pdf(file_path):
        logger.info(f"Image-heavy PDF detected: {filename} — using vision extraction")
        md_text = await _pdf_to_markdown_via_vision(file_path, filename, index_tokens)
        md_path = Path(file_path).with_suffix(".md")
        md_path.write_text(md_text, encoding="utf-8")
        logger.info(f"Vision-extracted markdown saved to {md_path}")
        file_path = str(md_path)
        filename = md_path.name

    client = get_client(bot_id)
    doc_id = await _run_tracked_index(client, file_path, index_tokens)
    logger.info(
        f"Indexing done. Total tokens: {index_tokens['input']}in + "
        f"{index_tokens['output']}out from {index_tokens['calls']} calls"
    )

    # Store tree in ConDB for optimized retrieval
    try:
        doc_data = json.loads(client.get_document(doc_id))
        structure = json.loads(client.get_document_structure(doc_id))
        tree_dict = {
            "doc_name": doc_data.get("doc_name", filename),
            "doc_description": doc_data.get("doc_description", ""),
            "structure": structure.get("structure", []) if isinstance(structure, dict) else structure,
        }
        store_tree(bot_id, doc_id, tree_dict)
    except Exception as e:
        logger.warning(f"ConDB store skipped: {e}")

    # Compile into knowledge base wiki
    try:
        doc_data = json.loads(client.get_document(doc_id))
        doc_name = doc_data.get("doc_name", filename).replace(".pdf", "").replace(".md", "")
        # get_document reports page_count for PDFs and line_count for markdown.
        page_count = doc_data.get("page_count", 0)

        # Get a preview of content for summary generation
        content_preview = ""
        try:
            preview = json.loads(client.get_page_content(doc_id, "1-3"))
            if isinstance(preview, dict):
                content_preview = json.dumps(preview)
            elif isinstance(preview, list):
                content_preview = "\n".join(str(p) for p in preview)
        except Exception:
            pass

        await compile_document(
            bot_id=bot_id,
            doc_name=doc_name,
            doc_content=content_preview[:KB_PREVIEW_INPUT_MAX_CHARS],
            is_long=(page_count >= LONG_DOC_PAGE_THRESHOLD),
            doc_id=doc_id,
            usage=index_tokens,  # the wiki compile is part of indexing — billed with it
        )
    except Exception as e:
        logger.warning(f"KB compilation skipped: {e}")

    # Get page count and doc title from PageIndex
    page_count = 0
    doc_title = filename
    try:
        doc_meta = json.loads(client.get_document(doc_id))
        page_count = doc_meta.get("page_count") or doc_meta.get("line_count") or 0
        doc_title = doc_meta.get("doc_name", filename)
    except Exception:
        pass

    # Read the full indexed JSON to persist in MongoDB
    indexed_data = None
    try:
        doc_json_path = WORKSPACE_ROOT / bot_id / f"{doc_id}.json"
        if doc_json_path.exists():
            with open(doc_json_path, "r", encoding="utf-8") as f:
                indexed_data = json.load(f)
    except Exception as e:
        logger.warning(f"Could not read indexed data for persistence: {e}")

    # Full raw text so the backend can scan the DOCUMENT BODY for prompt
    # injection before the doc goes live (capped to keep the payload sane).
    extracted_text = ""
    try:
        if file_path.lower().endswith(".pdf"):
            import pymupdf
            with pymupdf.open(file_path) as pdf:
                extracted_text = "\n".join(page.get_text() for page in pdf)
        else:
            extracted_text = Path(file_path).read_text(encoding="utf-8", errors="replace")
        extracted_text = extracted_text[:EXTRACTED_TEXT_MAX_CHARS]
    except Exception as e:
        logger.warning(f"Could not extract raw text for scanning: {e}")

    return {
        "doc_id": doc_id,
        "bot_id": bot_id,
        "filename": filename,
        "extracted_text": extracted_text,
        "page_count": page_count,
        "doc_title": doc_title,
        "status": "indexed",
        "indexed_data": indexed_data,
        "tokens_used": {
            "input": index_tokens["input"],
            "output": index_tokens["output"],
            "total": index_tokens["input"] + index_tokens["output"],
        },
    }


async def index_crawled_page(bot_id: str, url: str, title: str, markdown: str) -> dict:
    """Write a single crawled page's markdown to the workspace and index it."""
    upload_dir = WORKSPACE_ROOT / bot_id / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)

    safe_name = safe_slug(
        url.replace("https://", "").replace("http://", "").replace("/", "_").replace("?", "_"),
        fallback="page",
    )
    file_path = upload_dir / f"{safe_name}.md"
    content = f"# {title}\n\nSource: {url}\n\n{markdown}"
    file_path.write_text(content, encoding="utf-8")

    result = await index_document(bot_id, str(file_path), f"{title or safe_name}.md")
    return {
        "doc_id": result["doc_id"],
        "status": "ready",
        "page_count": result.get("page_count", 0),
        "doc_title": result.get("doc_title", title),
        "indexed_data": result.get("indexed_data"),
        "tokens_used": result.get("tokens_used"),
    }


async def index_crawled_site(bot_id: str, site_url: str, pages: list[PageInput]) -> dict:
    """Assemble crawled pages into one site-wide document and index it."""
    site_title, assembled = build_site_markdown(site_url, pages)

    upload_dir = WORKSPACE_ROOT / bot_id / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    filename = f"site-{safe_slug(site_title, fallback='site')}.md"
    file_path = upload_dir / filename
    file_path.write_text(assembled, encoding="utf-8")

    result = await index_document(bot_id, str(file_path), filename)
    return {
        "doc_id": result["doc_id"],
        "status": "ready",
        "page_count": result.get("page_count", 0),
        "doc_title": result.get("doc_title", site_title),
        "indexed_data": result.get("indexed_data"),
        "tokens_used": result.get("tokens_used"),
    }


def list_documents(bot_id: str) -> list:
    client = get_client(bot_id)
    docs = []
    for doc_id, doc in client.documents.items():
        docs.append({
            "doc_id": doc_id,
            "doc_name": doc.get("doc_name", ""),
            "doc_description": doc.get("doc_description", ""),
            "type": doc.get("type", ""),
            # Response key kept as num_pages for backend compat; PageIndex
            # stores page_count (PDF) / line_count (markdown) internally.
            "num_pages": doc.get("page_count") or doc.get("line_count") or 0,
        })
    return docs


def restore_document(bot_id: str, doc_id: str, indexed_data: dict) -> bool:
    """Restore a previously indexed document from its persisted JSON data."""
    client = get_client(bot_id)
    if doc_id in client.documents:
        return True  # Already loaded

    try:
        # Write the JSON file back to workspace
        doc_json_path = WORKSPACE_ROOT / bot_id / f"{doc_id}.json"
        with open(doc_json_path, "w", encoding="utf-8") as f:
            json.dump(indexed_data, f, ensure_ascii=False, indent=2)

        # Update _meta.json
        client._save_meta(doc_id, client._make_meta_entry(indexed_data))

        # Load into memory
        doc = dict(indexed_data, id=doc_id)
        client.documents[doc_id] = doc

        logger.info(f"Restored document {doc_id} for bot {bot_id}")
        return True
    except Exception as e:
        logger.error(f"Failed to restore document {doc_id}: {e}")
        return False


def sync_documents(bot_id: str, documents: list) -> dict:
    """Restore indexed documents from persisted MongoDB data into this
    instance's PageIndex workspace, and rebuild any missing ConDB trees —
    covers the case where the AI service restarted and SQLite is stale.

    `documents` is a list of objects with .doc_id and .indexed_data.
    """
    client = get_client(bot_id)
    restored = []
    condb_rebuilt = []
    missing = []

    for doc in documents:
        if doc.doc_id not in client.documents:
            if doc.indexed_data is None:
                missing.append(doc.doc_id)
                continue
            if restore_document(bot_id, doc.doc_id, doc.indexed_data):
                restored.append(doc.doc_id)

        # Rebuild ConDB tree if missing — a mapping lookup, not a model call
        if not has_tree(bot_id, doc.doc_id):
            try:
                restored_doc = client.documents.get(doc.doc_id, {})
                structure_raw = client.get_document_structure(doc.doc_id)
                structure = json.loads(structure_raw)
                tree_dict = {
                    "doc_name": restored_doc.get("doc_name", doc.doc_id),
                    "doc_description": restored_doc.get("doc_description", ""),
                    "structure": structure.get("structure", []) if isinstance(structure, dict) else structure,
                }
                store_tree(bot_id, doc.doc_id, tree_dict)
                condb_rebuilt.append(doc.doc_id)
            except Exception as e:
                logger.warning(f"ConDB rebuild failed for {doc.doc_id}: {e}")

    return {
        "restored": restored,
        "missing": missing,
        "condb_rebuilt": condb_rebuilt,
        "total_loaded": len(client.documents),
    }


def check_missing_docs(bot_id: str, expected_doc_ids: list) -> list:
    """Return doc_ids that exist in MongoDB but not in the PageIndex workspace."""
    client = get_client(bot_id)
    return [doc_id for doc_id in expected_doc_ids if doc_id not in client.documents]


def delete_document(bot_id: str, doc_id: str) -> bool:
    """Remove every trace of a document from this bot: the in-memory
    registry, the workspace JSON, the _meta.json entry, the uploaded file,
    the ConDB tree, the compiled wiki pages, and all conversation memory."""
    client = get_client(bot_id)
    names = []
    found = doc_id in client.documents
    if found:
        names.append(str(client.documents[doc_id].get("doc_name") or ""))
        del client.documents[doc_id]
    # _meta.json is the on-disk registry (survives restarts) — drop the entry
    # and the files it points at
    try:
        meta = client._read_meta() or {}
        entry = meta.pop(doc_id, None)
        if entry:
            found = True
            names.append(str(entry.get("doc_name") or ""))
            upload = entry.get("path")
            if upload and Path(upload).exists():
                Path(upload).unlink()
            with open(Path(client.workspace) / "_meta.json", "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.warning(f"_meta.json cleanup failed for {doc_id}: {e}")
    for path in [Path(client.workspace) / f"{doc_id}.json", Path(client.workspace) / doc_id]:
        if path.is_dir():
            shutil.rmtree(path)
            found = True
        elif path.exists():
            path.unlink()
            found = True
    try:
        delete_tree(bot_id, doc_id)
    except Exception:
        pass
    try:
        from app.services.knowledge_base import remove_document_from_kb
        remove_document_from_kb(bot_id, names)
    except Exception as e:
        logger.warning(f"KB cleanup after delete failed for {doc_id}: {e}")
    # Conversation memory quoted the document; a bot must not keep answering
    # from knowledge the owner removed.
    try:
        from app.services.conversation import clear_bot_conversations
        clear_bot_conversations(bot_id)
    except Exception as e:
        logger.warning(f"conversation reset after delete failed for {bot_id}: {e}")
    return found


def purge_bot(bot_id: str) -> bool:
    """Remove EVERYTHING this service holds for a bot: every indexed document,
    the ConDB sqlite store, the compiled knowledge-base wiki, uploaded files
    and all conversation memory. Called when the bot (or its project) is
    deleted — the per-document delete only reaches documents the backend
    still has a record of, and a half-indexed or orphaned copy would otherwise
    stay on disk forever."""
    found = False
    _clients.pop(bot_id, None)
    forget_bot(bot_id)
    try:
        from app.services.conversation import clear_bot_conversations
        clear_bot_conversations(bot_id)
    except Exception as e:
        logger.warning(f"conversation reset during purge failed for {bot_id}: {e}")
    workspace = WORKSPACE_ROOT / bot_id
    if workspace.exists():
        shutil.rmtree(workspace, ignore_errors=True)
        found = True
    logger.info(f"Purged bot workspace {bot_id} (existed={found})")
    return found
