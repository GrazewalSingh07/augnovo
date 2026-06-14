import uuid
import json
import re
import pymupdf
import litellm
from datetime import datetime, timezone
from ..config import LLM_MODEL
from ..database import get_db

TREE_PROMPT = """You are analyzing a document to create a hierarchical table of contents index.

Document text (first ~25 pages):
{content}

Create a structured JSON tree index of this document's sections. Use the actual headings/sections you see in the text.

Return ONLY this JSON (no markdown, no explanation):
{{
  "doc_title": "The actual document title",
  "sections": [
    {{
      "id": "1",
      "title": "Section Title",
      "level": 1,
      "page_start": 1,
      "page_end": 5,
      "summary": "What this section covers in one sentence",
      "children": [
        {{
          "id": "1.1",
          "title": "Subsection Title",
          "level": 2,
          "page_start": 2,
          "page_end": 3,
          "summary": "What this subsection covers",
          "children": []
        }}
      ]
    }}
  ]
}}"""


def extract_pages(file_bytes: bytes) -> list[dict]:
    doc = pymupdf.open(stream=file_bytes, filetype="pdf")
    pages = []
    for i, page in enumerate(doc):
        text = page.get_text().strip()
        if text:
            pages.append({"page": i + 1, "content": text})
    doc.close()
    return pages


def build_content_preview(pages: list[dict], max_pages: int = 25, max_chars_per_page: int = 800) -> str:
    preview = ""
    for p in pages[:max_pages]:
        preview += f"\n--- Page {p['page']} ---\n{p['content'][:max_chars_per_page]}"
    return preview


def parse_llm_json(text: str) -> dict:
    text = text.strip()
    # Strip markdown code fences
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    return json.loads(text.strip())


async def generate_tree(pages: list[dict]) -> dict:
    content = build_content_preview(pages)
    prompt = TREE_PROMPT.format(content=content)

    response = litellm.completion(
        model=LLM_MODEL,
        messages=[{"role": "user", "content": prompt}],
        temperature=0,
    )
    raw = response.choices[0].message.content
    try:
        return parse_llm_json(raw)
    except Exception:
        # Fallback: flat structure based on page count
        return {
            "doc_title": "Document",
            "sections": [
                {
                    "id": "1",
                    "title": "Full Document",
                    "level": 1,
                    "page_start": 1,
                    "page_end": len(pages),
                    "summary": "Complete document content",
                    "children": [],
                }
            ],
        }


async def index_document(file_bytes: bytes, filename: str, bot_id: str) -> dict:
    doc_id = str(uuid.uuid4())
    pages = extract_pages(file_bytes)

    if not pages:
        raise ValueError("Could not extract text from PDF")

    tree = await generate_tree(pages)

    db = get_db()
    await db.ai_documents.insert_one({
        "_id": doc_id,
        "bot_id": bot_id,
        "filename": filename,
        "pages": pages,
        "tree": tree,
        "page_count": len(pages),
        "created_at": datetime.now(timezone.utc),
    })

    return {
        "doc_id": doc_id,
        "page_count": len(pages),
        "doc_title": tree.get("doc_title", filename),
    }
