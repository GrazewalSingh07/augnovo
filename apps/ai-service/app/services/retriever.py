import json
import re
import litellm
from ..config import LLM_MODEL
from ..database import get_db

RELEVANCE_PROMPT = """Given a document's table of contents and a user question, identify which section IDs are most relevant to answer the question.

Document: {doc_title}

Table of Contents:
{toc}

Question: {question}
Conversation context: {context}

Return ONLY a JSON array of relevant section IDs (e.g. ["1", "1.2", "3.1"]).
Include parent sections if their children are relevant.
Return at most 5 section IDs."""

ANSWER_PROMPT = """You are a helpful assistant answering questions based on document content.

{context_block}

Question: {question}

Answer clearly and accurately based only on the provided context.
If the answer isn't in the context, say so honestly.
Be concise but complete."""


def format_toc(sections: list, depth: int = 0) -> str:
    result = ""
    indent = "  " * depth
    for s in sections:
        result += f"{indent}[{s['id']}] {s['title']} (pages {s['page_start']}-{s['page_end']})\n"
        result += f"{indent}    {s.get('summary', '')}\n"
        if s.get("children"):
            result += format_toc(s["children"], depth + 1)
    return result


def get_section_page_range(sections: list, target_id: str) -> tuple[int, int] | None:
    for s in sections:
        if s["id"] == target_id:
            return s["page_start"], s["page_end"]
        if s.get("children"):
            result = get_section_page_range(s["children"], target_id)
            if result:
                return result
    return None


def collect_pages_for_sections(doc: dict, section_ids: list[str]) -> str:
    pages_map = {p["page"]: p["content"] for p in doc.get("pages", [])}
    sections = doc.get("tree", {}).get("sections", [])

    page_nums = set()
    for sid in section_ids:
        result = get_section_page_range(sections, sid)
        if result:
            start, end = result
            for p in range(start, min(end + 1, start + 8)):  # cap at 8 pages per section
                page_nums.add(p)

    if not page_nums:
        # fallback: first 5 pages
        page_nums = set(range(1, 6))

    context = ""
    for pnum in sorted(page_nums):
        if pnum in pages_map:
            context += f"\n[Page {pnum}]\n{pages_map[pnum]}\n"

    return context[:12000]  # cap total context


def parse_json_array(text: str) -> list:
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    return json.loads(text.strip())


async def find_relevant_sections(question: str, doc: dict, history: list) -> list[str]:
    tree = doc.get("tree", {})
    toc_text = format_toc(tree.get("sections", []))
    context = " ".join([m["content"] for m in history[-4:]]) if history else ""

    prompt = RELEVANCE_PROMPT.format(
        doc_title=tree.get("doc_title", "Document"),
        toc=toc_text,
        question=question,
        context=context,
    )

    try:
        response = litellm.completion(
            model=LLM_MODEL,
            messages=[{"role": "user", "content": prompt}],
            temperature=0,
        )
        raw = response.choices[0].message.content
        return parse_json_array(raw)
    except Exception:
        # Fallback: return first-level sections
        return [s["id"] for s in tree.get("sections", [])[:3]]


async def chat_stream(question: str, doc_ids: list[str], history: list):
    db = get_db()

    # Load all docs
    docs = []
    for doc_id in doc_ids:
        doc = await db.ai_documents.find_one({"_id": doc_id})
        if doc:
            docs.append(doc)

    if not docs:
        yield "I couldn't find any documents to reference. Please make sure documents are uploaded and processed."
        return

    # Build context from all docs
    full_context = ""
    for doc in docs:
        section_ids = await find_relevant_sections(question, doc, history)
        pages_text = collect_pages_for_sections(doc, section_ids)
        doc_title = doc.get("tree", {}).get("doc_title", doc.get("filename", "Document"))
        full_context += f"\n\n=== From: {doc_title} ===\n{pages_text}"

    full_context = full_context[:15000]

    context_block = f"Document context:\n{full_context}" if full_context else "No relevant context found."

    messages = [{"role": m["role"], "content": m["content"]} for m in history[-8:]]
    messages.append({
        "role": "user",
        "content": ANSWER_PROMPT.format(context_block=context_block, question=question),
    })

    response = litellm.completion(
        model=LLM_MODEL,
        messages=messages,
        temperature=0.1,
        stream=True,
    )

    for chunk in response:
        delta = chunk.choices[0].delta.content
        if delta:
            yield delta
