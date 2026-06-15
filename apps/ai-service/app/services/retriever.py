import json
import logging
import litellm
from app.config import LLM_MODEL
from app.services.indexer import get_client
from app.services.conversation import get_relevant_history, add_exchange
from app.services.condb_store import query_tree as condb_query
from app.services.knowledge_base import get_kb_context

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

SYSTEM_PROMPT = """You are a knowledgeable AI assistant with access to indexed documents.
To answer questions, you MUST use the provided tools to search through documents:

1. First call get_document() to see document metadata
2. Then call get_document_structure() to see the document tree (sections, summaries, page ranges)
3. Based on the tree, call get_page_content() with targeted page ranges to read relevant sections
4. Synthesize your answer based ONLY on the retrieved content

Rules:
- Always search documents before answering — do not guess
- Be selective with page ranges (max ~15 pages total)
- Cite the document name and page numbers in your answer
- If no relevant content is found, say so honestly
- Be clear, well-structured, and helpful"""


def _execute_tool(client, tool_name: str, args: dict) -> str:
    """Execute a PageIndex tool call and return the result as a string."""
    try:
        if tool_name == "get_document":
            return client.get_document(args["doc_id"])
        elif tool_name == "get_document_structure":
            return client.get_document_structure(args["doc_id"])
        elif tool_name == "get_page_content":
            return client.get_page_content(args["doc_id"], args["pages"])
        else:
            return json.dumps({"error": f"Unknown tool: {tool_name}"})
    except Exception as e:
        return json.dumps({"error": str(e)})


async def chat_stream(question: str, bot_id: str, doc_ids: list, history: list = None, session_id: str = "default"):
    """
    Agentic retrieval: LLM autonomously navigates the document tree using tool calls,
    then streams the final answer. Uses ChatIndex CTree for conversation memory.
    """
    client = get_client(bot_id)

    if not client.documents:
        yield "No documents have been indexed for this bot yet. Please upload documents first."
        return

    target_docs = doc_ids if doc_ids else list(client.documents.keys())

    # Build available docs context
    doc_list = []
    for doc_id in target_docs:
        if doc_id in client.documents:
            doc = client.documents[doc_id]
            doc_list.append(f"- doc_id: {doc_id} | name: {doc.get('doc_name', 'Unknown')}")
    docs_context = "Available documents:\n" + "\n".join(doc_list)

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
    if condb_results:
        # ConDB found results — skip agentic loop, go straight to answer
        logger.info(f"ConDB returned {len(condb_results)} chunks, skipping agentic loop")
        context_text = "\n\n".join(str(c) for c in condb_results)
        extra_context = f"\n\nKnowledge Base Context:\n{kb_context}" if kb_context else ""
        system_content = f"""You are a helpful AI assistant. Answer based on the document context below.
Cite document names and page numbers when possible.

Document Context:
{context_text}{extra_context}"""

        messages = [{"role": "system", "content": system_content}]
        for h in relevant_history:
            role = h.get("role", "user")
            if role in ("user", "assistant"):
                messages.append({"role": role, "content": h.get("content", "")})
        messages.append({"role": "user", "content": question})
    else:
        # No ConDB results — use agentic PageIndex retrieval
        extra_context = f"\n\nKnowledge Base Context:\n{kb_context}" if kb_context else ""
        messages = [{"role": "system", "content": SYSTEM_PROMPT + "\n\n" + docs_context + extra_context}]
        for h in relevant_history:
            role = h.get("role", "user")
            if role in ("user", "assistant"):
                messages.append({"role": role, "content": h.get("content", "")})
        messages.append({"role": "user", "content": question})

        # Agentic loop — LLM navigates PageIndex tree via tool calls
        max_iterations = 10
        for _ in range(max_iterations):
            try:
                response = await litellm.acompletion(
                    model=LLM_MODEL,
                    messages=messages,
                    tools=RETRIEVAL_TOOLS,
                    temperature=0.2,
                )
            except Exception as e:
                yield f"Error calling LLM: {str(e)}"
                return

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

    # Stream the final answer and capture full text for CTree
    full_answer = ""
    try:
        stream_response = await litellm.acompletion(
            model=LLM_MODEL,
            messages=messages,
            temperature=0.3,
            stream=True,
        )
        async for chunk in stream_response:
            delta = chunk.choices[0].delta
            if delta.content:
                full_answer += delta.content
                yield delta.content
    except Exception as e:
        yield f"Error generating response: {str(e)}"
        return

    # Save the exchange to CTree for future conversation memory
    if full_answer:
        add_exchange(bot_id, session_id, question, full_answer)
