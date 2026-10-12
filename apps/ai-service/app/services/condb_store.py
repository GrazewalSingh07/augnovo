"""
ConDB storage backend for PageIndex trees.
Provides optimized LLM-driven tree retrieval with KV-cache reuse.
"""
import json
import logging
import threading
from pathlib import Path

from app.config import INDEXING_MODEL, OPENROUTER_API_KEY, WORKSPACE_ROOT

logger = logging.getLogger(__name__)

_dbs: dict = {}

# condb_mapping.json is updated read-modify-write; without a lock two
# concurrent store/delete calls can drop each other's entries.
_mapping_lock = threading.Lock()


def _mapping_path(bot_id: str) -> Path:
    return WORKSPACE_ROOT / bot_id / "condb_mapping.json"


def _read_mapping(bot_id: str) -> dict:
    path = _mapping_path(bot_id)
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text())
    except (json.JSONDecodeError, OSError) as e:
        logger.warning(f"Corrupt condb mapping for {bot_id}: {e}")
        return {}


def _get_db(bot_id: str):
    """Get or create a ConDB instance for a bot."""
    if bot_id not in _dbs:
        try:
            from contextdb import ConDB

            db_path = WORKSPACE_ROOT / bot_id / "condb.sqlite"
            db_path.parent.mkdir(parents=True, exist_ok=True)
            db = ConDB(str(db_path))
            # Pass the full litellm model string (e.g. "openrouter/google/gemini-2.5-flash")
            # so litellm routes correctly via OpenRouter. The old approach stripped
            # "openrouter/" which left "google/gemini-2.5-flash" — litellm treated
            # that as Google's direct API and failed without a GOOGLE_API_KEY.
            # GPT-5 reasoning for ConDB's own litellm calls is handled
            # process-wide in app/config.py.
            db.set_llm(
                provider="openai",
                model=INDEXING_MODEL,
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
        with _mapping_lock:
            mapping = _read_mapping(bot_id)
            mapping[doc_id] = tree_id
            _mapping_path(bot_id).write_text(json.dumps(mapping))
        logger.info(f"Stored tree {tree_id} in ConDB for doc {doc_id}")
        return tree_id
    except Exception as e:
        logger.warning(f"ConDB store failed: {e}")
        return ""


def has_tree(bot_id: str, doc_id: str) -> bool:
    """Whether a ConDB tree is recorded for this document — a file read,
    never a model call (sync_documents used to probe with a real query,
    which cost one ranking call per document on EVERY chat turn)."""
    with _mapping_lock:
        return bool(_read_mapping(bot_id).get(doc_id))


def query_tree(bot_id: str, doc_id: str, question: str) -> list:
    """
    Query a document tree using ConDB's optimized retrieval.
    Returns list of retrieved content chunks.
    """
    db = _get_db(bot_id)
    if db is None:
        return []

    # Look up ConDB tree_id from mapping
    with _mapping_lock:
        mapping = _read_mapping(bot_id)
    tree_id = mapping.get(doc_id)
    if not tree_id:
        return []

    try:
        result = db.query(tree_id, question, select_k=5)
        return result.contents if hasattr(result, 'contents') else []
    except Exception as e:
        logger.warning(f"ConDB query failed: {e}")
        return []


def forget_bot(bot_id: str):
    """Drop the cached ConDB handle so the bot's sqlite file can be removed."""
    db = _dbs.pop(bot_id, None)
    try:
        close = getattr(db, "close", None)
        if callable(close):
            close()
    except Exception:
        pass


def delete_tree(bot_id: str, doc_id: str):
    """Delete a tree from ConDB."""
    db = _get_db(bot_id)
    if db is None:
        return

    with _mapping_lock:
        mapping = _read_mapping(bot_id)
        tree_id = mapping.pop(doc_id, None)
        if tree_id:
            _mapping_path(bot_id).write_text(json.dumps(mapping))
    if tree_id:
        try:
            db.delete_tree(tree_id)
        except Exception:
            pass
