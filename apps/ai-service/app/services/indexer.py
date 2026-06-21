import asyncio
import json
import logging
import shutil
from pathlib import Path
from app.config import LLM_MODEL, WORKSPACE_ROOT

from pageindex import PageIndexClient

logger = logging.getLogger(__name__)
_clients = {}


def get_client(bot_id: str) -> PageIndexClient:
    if bot_id not in _clients:
        workspace = WORKSPACE_ROOT / bot_id
        workspace.mkdir(parents=True, exist_ok=True)
        _clients[bot_id] = PageIndexClient(
            model=LLM_MODEL,
            retrieve_model=LLM_MODEL,
            workspace=str(workspace),
        )
    return _clients[bot_id]


async def index_document(bot_id: str, file_path: str, filename: str) -> dict:
    """Index a document with PageIndex, then store in ConDB and compile to KB."""
    client = get_client(bot_id)
    loop = asyncio.get_event_loop()
    doc_id = await loop.run_in_executor(None, client.index, file_path)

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
        page_count = doc_meta.get("num_pages", 0)
        doc_title = doc_meta.get("doc_name", filename)
    except Exception:
        pass

    return {
        "doc_id": doc_id,
        "bot_id": bot_id,
        "filename": filename,
        "page_count": page_count,
        "doc_title": doc_title,
        "status": "indexed",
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
