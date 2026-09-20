import asyncio
import base64
import json
import logging
import shutil
from pathlib import Path
from app.config import INDEXING_MODEL, NAVIGATION_MODEL, WORKSPACE_ROOT

from pageindex import PageIndexClient

logger = logging.getLogger(__name__)
_clients = {}


def get_client(bot_id: str) -> PageIndexClient:
    if bot_id not in _clients:
        workspace = WORKSPACE_ROOT / bot_id
        workspace.mkdir(parents=True, exist_ok=True)
        _clients[bot_id] = PageIndexClient(
            model=INDEXING_MODEL,
            retrieve_model=NAVIGATION_MODEL,
            workspace=str(workspace),
        )
    return _clients[bot_id]


MIN_CHARS_PER_PAGE = 80  # below this we consider a page "image-only"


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


async def _pdf_to_markdown_via_vision(file_path: str, filename: str) -> str:
    """
    Render each page of an image-heavy PDF to a PNG and ask the LLM to
    transcribe it. Returns a single markdown string ready for indexing.
    """
    import pymupdf
    import litellm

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
            resp = await asyncio.get_event_loop().run_in_executor(None, lambda: litellm.completion(
                model=INDEXING_MODEL,
                messages=[{
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                    ],
                }],
                max_tokens=2048,
            ))
            page_md = resp.choices[0].message.content or ""
        except Exception as e:
            logger.warning(f"Vision extraction failed for page {i+1}: {e}")
            page_md = f"*[Page {i+1}: could not extract text]*"

        md_parts.append(f"\n## Page {i + 1}\n\n{page_md.strip()}\n")

    return "\n".join(md_parts)


async def index_document(bot_id: str, file_path: str, filename: str) -> dict:
    """Index a document with PageIndex, then store in ConDB and compile to KB."""
    import litellm

    # For image-heavy PDFs (design proposals, canvas-based docs) PyMuPDF still
    # returns near-empty text. Fall back to vision extraction → index as markdown.
    if file_path.lower().endswith(".pdf") and _is_image_heavy_pdf(file_path):
        logger.info(f"Image-heavy PDF detected: {filename} — using vision extraction")
        md_text = await _pdf_to_markdown_via_vision(file_path, filename)
        md_path = Path(file_path).with_suffix(".md")
        md_path.write_text(md_text, encoding="utf-8")
        logger.info(f"Vision-extracted markdown saved to {md_path}")
        file_path = str(md_path)
        filename = md_path.name

    # Track tokens used during indexing via litellm callback
    index_tokens = {"input": 0, "output": 0, "calls": 0}

    def token_tracker(kwargs, completion_response, start_time, end_time):
        try:
            usage = getattr(completion_response, 'usage', None)
            if usage:
                index_tokens["input"] += getattr(usage, 'prompt_tokens', 0) or 0
                index_tokens["output"] += getattr(usage, 'completion_tokens', 0) or 0
                index_tokens["calls"] += 1
                logger.info(f"Token callback: +{usage.prompt_tokens}in +{usage.completion_tokens}out (call #{index_tokens['calls']})")
        except Exception as e:
            logger.warning(f"Token tracker error: {e}")

    prev_callbacks = litellm.success_callback.copy() if isinstance(litellm.success_callback, list) else []
    litellm.success_callback = [token_tracker]

    client = get_client(bot_id)
    loop = asyncio.get_event_loop()
    doc_id = await loop.run_in_executor(None, client.index, file_path)

    litellm.success_callback = prev_callbacks
    logger.info(f"Indexing done. Total tokens: {index_tokens['input']}in + {index_tokens['output']}out from {index_tokens['calls']} calls")

    # Store tree in ConDB for optimized retrieval
    try:
        from app.services.condb_store import store_tree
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
        from app.services.knowledge_base import compile_document
        doc_data = json.loads(client.get_document(doc_id))
        doc_name = doc_data.get("doc_name", filename).replace(".pdf", "").replace(".md", "")
        num_pages = doc_data.get("num_pages", 0)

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
            doc_content=content_preview,
            is_long=(num_pages >= 20),
            doc_id=doc_id,
        )
    except Exception as e:
        logger.warning(f"KB compilation skipped: {e}")

    # Get page count and doc title from PageIndex
    page_count = 0
    doc_title = filename
    try:
        doc_meta = json.loads(client.get_document(doc_id))
        page_count = doc_meta.get("page_count", 0)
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
        extracted_text = extracted_text[:500_000]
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


def list_documents(bot_id: str) -> list:
    client = get_client(bot_id)
    docs = []
    for doc_id, doc in client.documents.items():
        docs.append({
            "doc_id": doc_id,
            "doc_name": doc.get("doc_name", ""),
            "doc_description": doc.get("doc_description", ""),
            "type": doc.get("type", ""),
            "num_pages": doc.get("num_pages", 0),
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


def check_missing_docs(bot_id: str, expected_doc_ids: list) -> list:
    """Return doc_ids that exist in MongoDB but not in the PageIndex workspace."""
    client = get_client(bot_id)
    return [doc_id for doc_id in expected_doc_ids if doc_id not in client.documents]


def delete_document(bot_id: str, doc_id: str) -> bool:
    client = get_client(bot_id)
    if doc_id in client.documents:
        del client.documents[doc_id]
        doc_dir = Path(client.workspace) / doc_id
        if doc_dir.exists():
            shutil.rmtree(doc_dir)

        # Also remove from ConDB
        try:
            from app.services.condb_store import delete_tree
            delete_tree(bot_id, doc_id)
        except Exception:
            pass

        return True
    return False
