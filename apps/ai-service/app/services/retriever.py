import asyncio
import json
import logging
import litellm
from app.config import NAVIGATION_MODEL, CHAT_MODEL_DEFAULT
from app.services.guard import validate_response
from app.services.indexer import get_client
from app.services.conversation import get_relevant_history, add_exchange
from app.services.condb_store import query_tree as condb_query
from app.services.knowledge_base import get_kb_context
from app.services.prompts import build_system_prompt

logger = logging.getLogger(__name__)

# ── Tool definitions for agentic retrieval ─────────────────────────────────
RETRIEVAL_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_document",
            "description": "Get metadata about a document: name, description, page count. Call this first to understand what documents are available.",
            "parameters": {
                "type": "object",
                "properties": {
                    "doc_id": {"type": "string", "description": "The document ID"},
                },
                "required": ["doc_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_document_structure",
            "description": "Get the hierarchical tree structure of a document — section titles, summaries, page ranges, and node IDs. No actual text content. Use this to understand the document layout and decide which pages to read.",
            "parameters": {
                "type": "object",
                "properties": {
                    "doc_id": {"type": "string", "description": "The document ID"},
                },
                "required": ["doc_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_page_content",
            "description": "Read the actual text content of specific pages from a document. Use targeted page ranges (e.g. '5-7' or '3,8,12'). Never request the entire document — only the pages you need based on the tree structure.",
            "parameters": {
                "type": "object",
                "properties": {
                    "doc_id": {"type": "string", "description": "The document ID"},
                    "pages": {"type": "string", "description": "Page range to fetch, e.g. '5-7' or '3,8,12'"},
                },
                "required": ["doc_id", "pages"],
            },
        },
    },
]


def _execute_tool(client, tool_name: str, args: dict) -> str:
    """Execute a PageIndex tool call and return the result as a string."""
    try:
        if tool_name == "get_document":
            return client.get_document(args["doc_id"])
        elif tool_name == "get_document_structure":
            result = client.get_document_structure(args["doc_id"])
            # Cap the structure to 80 sections — large docs return thousands of
            # tokens of tree data that buries the signal in noise.
            try:
                data = json.loads(result)
                if isinstance(data, dict) and "structure" in data:
                    data["structure"] = data["structure"][:80]
                    return json.dumps(data)
            except Exception:
                pass
            return result
        elif tool_name == "get_page_content":
            return client.get_page_content(args["doc_id"], args["pages"])
        else:
            return json.dumps({"error": f"Unknown tool: {tool_name}"})
    except Exception as e:
        return json.dumps({"error": str(e)})


async def chat_stream(
    question: str,
    bot_id: str,
    doc_ids: list,
    history: list = None,
    session_id: str = "default",
    bot_type: str = "general",
    custom_instructions: str = "",
    chat_model: str = None,
    bot_name: str = "",
):
    """
    Agentic retrieval: LLM autonomously navigates the document tree using tool calls,
    then streams the final answer. Uses ChatIndex CTree for conversation memory.
    """
    client = get_client(bot_id)

    # Token counters — exact from API responses
    total_input_tokens = 0
    total_output_tokens = 0

    if not client.documents:
        yield "I'm not set up with any knowledge yet. Please contact the site owner for assistance."
        return

    # Note: this used to yield `[STATUS]text` markers ("Looking through your
    # knowledge…", "Searching relevant content…") that the backend parser
    # surfaced to the widget. Removed — this widget is customer-facing (D2C
    # embedded on client sites), and leaking internal RAG steps looks wrong
    # to end visitors. The bouncing typing dots handle "we're working on it"
    # UX without exposing internals.

    target_docs = doc_ids if doc_ids else list(client.documents.keys())

    # Build available docs context — group large doc sets to save tokens
    doc_list = []
    for doc_id in target_docs:
        if doc_id in client.documents:
            doc = client.documents[doc_id]
            doc_list.append(f"- doc_id: {doc_id} | name: {doc.get('doc_name', 'Unknown')}")

    # If too many docs, summarize to avoid bloating the system prompt
    if len(doc_list) > 30:
        docs_context = f"You have access to {len(doc_list)} documents. Here are the first 30:\n"
        docs_context += "\n".join(doc_list[:30])
        docs_context += f"\n... and {len(doc_list) - 30} more. Use get_document_structure to explore any doc_id."
    else:
        docs_context = "\n".join(doc_list)

    # ── Step 1: Try ConDB optimized retrieval first ──────────────────────
    condb_results = []
    for doc_id in target_docs:
        chunks = condb_query(bot_id, doc_id, question)
        if chunks:
            condb_results.extend(chunks)

    # ── Step 2: Get knowledge base wiki context ──────────────────────────
    kb_context = get_kb_context(bot_id, question)

    # ── Step 3: Get conversation history from CTree ──────────────────────
    relevant_history = await get_relevant_history(bot_id, session_id, question)

    # ── Step 4: Build messages ───────────────────────────────────────────
    # Helper: build history messages (limit to 4, truncate long ones)
    def _build_history(history_list):
        msgs = []
        for h in history_list[-4:]:
            role = h.get("role", "user")
            if role in ("user", "assistant"):
                content = h.get("content", "")
                if len(content) > 500:
                    content = content[:500] + "..."
                msgs.append({"role": role, "content": content})
        return msgs

    if condb_results:
        # ConDB found results — skip agentic loop, answer from context
        logger.info(f"ConDB returned {len(condb_results)} chunks, skipping agentic loop")
        # Token budget: cap context at ~10000 chars (~2500 tokens)
        context_text = ""
        for c in condb_results:
            chunk = str(c)
            if len(context_text) + len(chunk) > 10000:
                remaining = 10000 - len(context_text)
                if remaining > 200:
                    context_text += chunk[:remaining] + "..."
                break
            context_text += chunk + "\n\n"

        system_content = build_system_prompt(
            bot_type=bot_type,
            bot_name=bot_name,
            custom_instructions=custom_instructions,
            docs_context=docs_context,
            kb_context=kb_context,
        )
        from app.services.prompts import wrap_untrusted
        system_content += "\n\n## Internal notes — additional context\n" + wrap_untrusted(context_text)

        messages = [{"role": "system", "content": system_content}]
        messages.extend(_build_history(relevant_history))
        messages.append({"role": "user", "content": question})
    else:
        # No ConDB results — use agentic PageIndex retrieval
        system_content = build_system_prompt(
            bot_type=bot_type,
            bot_name=bot_name,
            custom_instructions=custom_instructions,
            docs_context=docs_context,
            kb_context=kb_context,
            include_tool_instructions=True,
        )

        messages = [{"role": "system", "content": system_content}]
        messages.extend(_build_history(relevant_history))
        messages.append({"role": "user", "content": question})

        # Track token usage across all LLM calls
        total_input_tokens = 0
        total_output_tokens = 0

        # Agentic loop — LLM navigates PageIndex tree via tool calls
        max_iterations = 5  # was 10 — 99% of queries resolve in 3 iterations
        for _ in range(max_iterations):
            try:
                response = await litellm.acompletion(
                    model=NAVIGATION_MODEL,
                    messages=messages,
                    tools=RETRIEVAL_TOOLS,
                    temperature=0.2,
                )
            except Exception as e:
                logger.error("LLM retrieval call failed: %s", str(e))
                yield "I'm having trouble finding an answer right now. Please try again in a moment."
                return

            # Track retrieval tokens
            if hasattr(response, 'usage') and response.usage:
                total_input_tokens += response.usage.prompt_tokens or 0
                total_output_tokens += response.usage.completion_tokens or 0

            choice = response.choices[0]

            if choice.finish_reason == "tool_calls" and choice.message.tool_calls:
                messages.append(choice.message.model_dump())
                for tool_call in choice.message.tool_calls:
                    fn_name = tool_call.function.name
                    fn_args = json.loads(tool_call.function.arguments)
                    result = _execute_tool(client, fn_name, fn_args)
                    messages.append({
                        "role": "tool",
                        "tool_call_id": tool_call.id,
                        "content": result,
                    })
                continue
            break

    # Enable prompt caching on system message (Anthropic/OpenRouter)
    if messages and messages[0]["role"] == "system":
        messages[0] = {
            "role": "system",
            "content": [
                {"type": "text", "text": messages[0]["content"], "cache_control": {"type": "ephemeral"}}
            ],
        }

    # Generate the full answer first (non-streaming internally), then guard it,
    # then re-stream word-by-word to the caller. The customer sees a typing
    # indicator while we collect + validate, then words appear progressively.
    full_answer = ""
    answer_model = chat_model or CHAT_MODEL_DEFAULT
    try:
        stream_response = await litellm.acompletion(
            model=answer_model,
            messages=messages,
            temperature=0.3,
            stream=True,
            stream_options={"include_usage": True},
        )
        async for chunk in stream_response:
            if chunk.choices and chunk.choices[0].delta and chunk.choices[0].delta.content:
                full_answer += chunk.choices[0].delta.content
            if hasattr(chunk, 'usage') and chunk.usage:
                total_input_tokens += getattr(chunk.usage, 'prompt_tokens', 0) or 0
                total_output_tokens += getattr(chunk.usage, 'completion_tokens', 0) or 0
    except Exception as e:
        logger.error("LLM answer generation failed: %s", str(e))
        yield "I'm having trouble responding right now. Please try again in a moment."
        return

    # Run the guard on the buffered draft
    validated = await validate_response(full_answer, bot_name=bot_name if 'bot_name' in dir() else "")

    # Re-stream validated answer word-by-word so the client gets a typing effect
    words = validated.split(" ")
    for i, word in enumerate(words):
        yield word if i == len(words) - 1 else word + " "
        await asyncio.sleep(0)  # yield control to the event loop between words

    # Send exact token usage as final marker
    import json as _json
    yield f"\n[TOKENS]{_json.dumps({'input': total_input_tokens, 'output': total_output_tokens, 'total': total_input_tokens + total_output_tokens, 'model': answer_model})}"

    # Save the validated exchange to CTree for future conversation memory
    if validated:
        add_exchange(bot_id, session_id, question, validated)
