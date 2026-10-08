"""
Conversation memory manager using ChatIndex CTree.
Each bot+session pair gets its own CTree that grows over time.
"""
import json
import logging
from pathlib import Path
from typing import List, Dict

from app.config import INDEXING_MODEL, WORKSPACE_ROOT
from app.constants import CTREE_MAX_HISTORY_MESSAGES, CTREE_MAX_NAV_TURNS
from ctree import CTree
from retrieval.llm_tools import ChatIndexTools

import litellm
from app.utils import model_kwargs

logger = logging.getLogger(__name__)

# Tagged so the indexing token tracker (see indexer.py) ignores these calls.
_LLM_SCOPE = {"scope": "chat"}

_trees: Dict[str, CTree] = {}


def _tree_key(bot_id: str, session_id: str) -> str:
    return f"{bot_id}:{session_id}"


def _tree_path(bot_id: str, session_id: str) -> str:
    path = WORKSPACE_ROOT / bot_id / "conversations"
    path.mkdir(parents=True, exist_ok=True)
    return str(path / f"{session_id}.json")


def get_tree(bot_id: str, session_id: str) -> CTree:
    """Get or create a CTree for a bot+session pair."""
    key = _tree_key(bot_id, session_id)
    if key not in _trees:
        save_path = _tree_path(bot_id, session_id)
        tree = CTree(
            max_children=8,
            api_key="dummy",  # not used, LiteLLM handles auth
            model=INDEXING_MODEL,
            **model_kwargs(INDEXING_MODEL),
            auto_save_path=save_path,
        )
        # Load existing tree if it exists
        if Path(save_path).exists():
            try:
                tree.load(save_path)
                logger.info(f"Loaded conversation tree: {key} ({len(tree.conversation)} messages)")
            except Exception as e:
                logger.warning(f"Failed to load tree {key}: {e}")
        _trees[key] = tree
    return _trees[key]


def clear_bot_conversations(bot_id: str) -> int:
    """Drop every session's memory for a bot. Called when a document is
    removed: earlier answers quoted the document, and history is fed back
    into the prompt, so without this the bot keeps 'knowing' deleted content."""
    prefix = f"{bot_id}:"
    for key in [k for k in _trees if k.startswith(prefix)]:
        del _trees[key]
    folder = WORKSPACE_ROOT / bot_id / "conversations"
    removed = 0
    if folder.exists():
        for f in folder.glob("*.json"):
            try:
                f.unlink()
                removed += 1
            except OSError as e:
                logger.warning(f"Could not remove conversation file {f}: {e}")
    logger.info(f"Cleared {removed} conversation(s) for bot {bot_id}")
    return removed


def _count(usage: dict, response_usage) -> None:
    """Fold an LLM response's usage into a {"input","output"} accumulator."""
    if usage is None or response_usage is None:
        return
    usage["input"] += getattr(response_usage, "prompt_tokens", 0) or 0
    usage["output"] += getattr(response_usage, "completion_tokens", 0) or 0


def add_exchange(bot_id: str, session_id: str, user_msg: str, assistant_msg: str, usage: dict = None):
    """Add a user+assistant message pair to the conversation tree. The
    tree's own LLM calls (summaries, re-balancing) are counted into `usage`
    so the customer is billed for them."""
    from chatindex_lib.ctree import utils as ctree_utils
    tree = get_tree(bot_id, session_id)
    messages = [
        {"role": "user", "content": user_msg},
        {"role": "assistant", "content": assistant_msg},
    ]
    listener = (lambda u: _count(usage, u)) if usage is not None else None
    if listener:
        ctree_utils.usage_listeners.append(listener)
    try:
        tree.add(messages)
        logger.info(f"Added exchange to tree {bot_id}:{session_id} (now {len(tree.conversation)} messages)")
    except Exception as e:
        logger.warning(f"Failed to add exchange to tree: {e}")
        # Fallback: just append to conversation list without tree indexing
        tree.conversation.extend(messages)
    finally:
        if listener:
            try:
                ctree_utils.usage_listeners.remove(listener)
            except ValueError:
                pass


async def get_relevant_history(
    bot_id: str, session_id: str, question: str, max_messages: int = CTREE_MAX_HISTORY_MESSAGES,
    usage: dict = None,
) -> List[Dict]:
    """
    Retrieve relevant conversation history using CTree agentic navigation.
    Falls back to recent messages if tree is small or retrieval fails.
    """
    tree = get_tree(bot_id, session_id)

    # If conversation is short, just return all of it
    if len(tree.conversation) <= max_messages:
        return tree.conversation

    # If no tree structure built yet, return recent messages
    if not tree.root.children:
        return tree.conversation[-max_messages:]

    # Use agentic retrieval via LiteLLM tool calling
    tools_handler = ChatIndexTools(tree)

    # Convert ChatIndex tools to OpenAI format for LiteLLM
    litellm_tools = [
        {
            "type": "function",
            "function": {
                "name": "view_node_and_children",
                "description": "View a node in the conversation tree and its children. Use path [] for root, [0] for first child, [0,1] for second child of first child, etc.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "node_path": {
                            "type": "array",
                            "items": {"type": "integer"},
                            "description": "Path to node as list of child indices from root",
                        }
                    },
                    "required": ["node_path"],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "get_node_messages",
                "description": "Get actual conversation messages for a range of indices [start, end).",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "start_index": {"type": "integer", "description": "Start index (inclusive)"},
                        "end_index": {"type": "integer", "description": "End index (exclusive)"},
                    },
                    "required": ["start_index", "end_index"],
                },
            },
        },
    ]

    messages = [
        {
            "role": "system",
            "content": f"""You have access to a conversation tree with {len(tree.conversation)} messages organized by topic.
Navigate the tree to find messages relevant to the user's new question.
Return the most relevant conversation context (up to {max_messages} messages).
Start by viewing the root node, drill into relevant topics, then retrieve messages.""",
        },
        {"role": "user", "content": f"Find conversation context relevant to this question: {question}"},
    ]

    retrieved_messages = []
    for _ in range(CTREE_MAX_NAV_TURNS):
        try:
            response = await litellm.acompletion(
                model=INDEXING_MODEL,
                **model_kwargs(INDEXING_MODEL),
                messages=messages,
                tools=litellm_tools,
                temperature=0,
                metadata=_LLM_SCOPE,
            )
        except Exception as e:
            logger.warning(f"CTree retrieval LLM error: {e}")
            break
        _count(usage, getattr(response, "usage", None))

        choice = response.choices[0]

        if choice.finish_reason == "tool_calls" and choice.message.tool_calls:
            messages.append(choice.message.model_dump())
            for tool_call in choice.message.tool_calls:
                fn_name = tool_call.function.name
                fn_args = json.loads(tool_call.function.arguments)
                result = tools_handler.process_tool_call(fn_name, fn_args)

                # Capture retrieved messages
                if fn_name == "get_node_messages" and "messages" in result:
                    retrieved_messages.extend(result["messages"])

                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": json.dumps(result),
                })
            continue

        # Agent done navigating
        break

    if retrieved_messages:
        # Deduplicate and limit
        seen = set()
        unique = []
        for msg in retrieved_messages:
            key = (msg.get("role"), msg.get("content", "")[:100])
            if key not in seen:
                seen.add(key)
                unique.append(msg)
        return unique[-max_messages:]

    # Fallback to recent messages
    return tree.conversation[-max_messages:]
