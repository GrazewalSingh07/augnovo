"""
ConDB storage backend for PageIndex trees.
Provides optimized LLM-driven tree retrieval with KV-cache reuse.
"""
import json
import logging
from pathlib import Path

from app.config import INDEXING_MODEL, OPENROUTER_API_KEY, WORKSPACE_ROOT

logger = logging.getLogger(__name__)

_dbs: dict = {}


def _get_db(bot_id: str):
    """Get or create a ConDB instance for a bot."""
    if bot_id not in _dbs:
        try:
            from contextdb import ConDB

            db_path = WORKSPACE_ROOT / bot_id / "condb.sqlite"
            db_path.parent.mkdir(parents=True, exist_ok=True)
            db = ConDB(str(db_path))
            # ConDB talks to OpenRouter via the raw OpenAI-compatible API —
            # it needs the bare model ID (e.g. "google/gemini-2.5-flash"),
            # not litellm's routing prefix ("openrouter/google/gemini-2.5-flash").
            raw_model = INDEXING_MODEL.removeprefix("openrouter/")
            db.set_llm(
                provider="openai",
                model=raw_model,
                api_key=OPENROUTER_API_KEY,
            )
            _dbs[bot_id] = db
            logger.info(f"ConDB initialized for bot {bot_id}")
        except Exception as e:
            logger.warning(f"ConDB init failed for {bot_id}: {e}. Falling back to PageIndex direct.")
            _dbs[bot_id] = None
    return _dbs[bot_id]


def store_tree(bot_id: str, doc_id: str, tree_dict: dict) -> str:
    """Store a PageIndex tree in ConDB. Returns the ConDB tree_id."""
    db = _get_db(bot_id)
    if db is None:
        return ""
    try:
        tree_id = db.store(tree_dict, format="pageindex")
        # Save mapping doc_id -> tree_id
        mapping_path = WORKSPACE_ROOT / bot_id / "condb_mapping.json"
        mapping = {}
        if mapping_path.exists():
            mapping = json.loads(mapping_path.read_text())
        mapping[doc_id] = tree_id
        mapping_path.write_text(json.dumps(mapping))
        logger.info(f"Stored tree {tree_id} in ConDB for doc {doc_id}")
        return tree_id
    except Exception as e:
        logger.warning(f"ConDB store failed: {e}")
        return ""


def query_tree(bot_id: str, doc_id: str, question: str) -> list:
    """
    Query a document tree using ConDB's optimized retrieval.
    Returns list of retrieved content chunks.
    """
    db = _get_db(bot_id)
    if db is None:
        return []

    # Look up ConDB tree_id from mapping
    mapping_path = WORKSPACE_ROOT / bot_id / "condb_mapping.json"
    if not mapping_path.exists():
        return []

    mapping = json.loads(mapping_path.read_text())
    tree_id = mapping.get(doc_id)
    if not tree_id:
        return []

    try:
        result = db.query(tree_id, question)
        return result.contents if hasattr(result, 'contents') else []
    except Exception as e:
        logger.warning(f"ConDB query failed: {e}")
        return []


def delete_tree(bot_id: str, doc_id: str):
    """Delete a tree from ConDB."""
    db = _get_db(bot_id)
    if db is None:
        return

    mapping_path = WORKSPACE_ROOT / bot_id / "condb_mapping.json"
    if not mapping_path.exists():
        return

    mapping = json.loads(mapping_path.read_text())
    tree_id = mapping.pop(doc_id, None)
    if tree_id:
        try:
            db.delete_tree(tree_id)
        except Exception:
            pass
        mapping_path.write_text(json.dumps(mapping))
