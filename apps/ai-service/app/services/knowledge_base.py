"""
OpenKB integration for cross-document wiki synthesis.
Compiles multiple documents into an interlinked knowledge base
with summaries, concepts, and entities.
"""
import json
import re
import logging
from pathlib import Path

import litellm
import yaml

from app.config import INDEXING_MODEL, WORKSPACE_ROOT
from app.constants import KB_CONTEXT_MAX_CHARS, KB_SUMMARY_INPUT_MAX_CHARS
from app.utils import model_kwargs, safe_slug

logger = logging.getLogger(__name__)

# All LLM calls here are tagged so the indexing token tracker (which counts
# only untagged PageIndex-internal calls) doesn't absorb them. See indexer.py.
_LLM_SCOPE = {"scope": "kb_compile"}


def _kb_dir(bot_id: str) -> Path:
    return WORKSPACE_ROOT / bot_id / "knowledge_base"


def _ensure_kb_structure(bot_id: str) -> Path:
    """Create the KB directory structure if it doesn't exist."""
    kb = _kb_dir(bot_id)
    openkb_dir = kb / ".openkb"
    wiki_dir = kb / "wiki"

    for d in [openkb_dir, wiki_dir / "sources", wiki_dir / "summaries",
              wiki_dir / "concepts", wiki_dir / "entities", wiki_dir / "explorations"]:
        d.mkdir(parents=True, exist_ok=True)

    # Write config if not exists
    config_path = openkb_dir / "config.yaml"
    if not config_path.exists():
        config = {
            "model": INDEXING_MODEL,
            "language": "en",
            "pageindex_threshold": 20,
        }
        config_path.write_text(yaml.dump(config))

    # Write index if not exists
    index_path = wiki_dir / "index.md"
    if not index_path.exists():
        index_path.write_text("# Knowledge Base Index\n\nNo documents compiled yet.\n")

    return kb


def _count_kb(usage: dict, response) -> None:
    ru = getattr(response, "usage", None)
    if usage is None or ru is None:
        return
    usage["input"] += getattr(ru, "prompt_tokens", 0) or 0
    usage["output"] += getattr(ru, "completion_tokens", 0) or 0
    if "calls" in usage:
        usage["calls"] += 1


async def compile_document(bot_id: str, doc_name: str, doc_content: str, is_long: bool = False, doc_id: str = None, usage: dict = None):
    """
    Compile a document into the wiki knowledge base.
    For short docs: generates summary, concepts, entities.
    For long docs: uses PageIndex tree + generates wiki pages.
    """
    kb = _ensure_kb_structure(bot_id)
    wiki_dir = kb / "wiki"

    # doc_name comes from the document itself (LLM-extracted title) and is
    # used in wiki file paths — slug it so it can't traverse or break paths.
    doc_name = safe_slug(doc_name, fallback="document")

    try:
        if is_long and doc_id:
            # Long doc — store reference and generate summary from PageIndex
            source_path = wiki_dir / "sources" / f"{doc_name}.json"
            source_path.write_text(json.dumps({
                "type": "pageindex",
                "doc_id": doc_id,
                "doc_name": doc_name,
            }))
            summary_prompt = f"Write a concise 2-3 paragraph summary of a document titled '{doc_name}'."
            if doc_content:
                summary_prompt += f"\n\nContent preview:\n{doc_content[:KB_SUMMARY_INPUT_MAX_CHARS]}"

            response = await litellm.acompletion(
                model=INDEXING_MODEL,
                **model_kwargs(INDEXING_MODEL),
                messages=[{"role": "user", "content": summary_prompt}],
                temperature=0.3,
                metadata=_LLM_SCOPE,
            )
            _count_kb(usage, response)
            summary = response.choices[0].message.content
        else:
            # Short doc — store full content
            source_path = wiki_dir / "sources" / f"{doc_name}.md"
            source_path.write_text(doc_content)

            response = await litellm.acompletion(
                model=INDEXING_MODEL,
                **model_kwargs(INDEXING_MODEL),
                messages=[{
                    "role": "user",
                    "content": f"Write a concise summary of this document:\n\n{doc_content[:KB_SUMMARY_INPUT_MAX_CHARS]}"
                }],
                temperature=0.3,
                metadata=_LLM_SCOPE,
            )
            _count_kb(usage, response)
            summary = response.choices[0].message.content

        # Write summary
        summary_path = wiki_dir / "summaries" / f"{doc_name}.md"
        summary_path.write_text(f"# {doc_name}\n\n{summary}\n")

        # Extract concepts
        response = await litellm.acompletion(
            model=INDEXING_MODEL,
            **model_kwargs(INDEXING_MODEL),
            messages=[{
                "role": "user",
                "content": f"""From this document summary, extract 3-5 key concepts.
Return JSON: {{"concepts": ["concept1", "concept2", ...]}}

Summary:
{summary}"""
            }],
            temperature=0,
            metadata=_LLM_SCOPE,
        )
        _count_kb(usage, response)
        concepts_text = response.choices[0].message.content.strip()
        if concepts_text.startswith("```"):
            concepts_text = concepts_text.split("\n", 1)[1].rsplit("```", 1)[0]
        try:
            concepts_data = json.loads(concepts_text)
            concepts = concepts_data.get("concepts", [])
        except json.JSONDecodeError:
            concepts = []

        for concept in concepts:
            concept_slug = safe_slug(concept.lower().replace(" ", "-"), fallback="concept")
            concept_path = wiki_dir / "concepts" / f"{concept_slug}.md"
            if not concept_path.exists():
                concept_path.write_text(f"# {concept}\n\nReferenced in: [[{doc_name}]]\n")
            else:
                existing = concept_path.read_text()
                if doc_name not in existing:
                    concept_path.write_text(existing + f"\nAlso referenced in: [[{doc_name}]]\n")

        # Update index
        index_path = wiki_dir / "index.md"
        index_content = index_path.read_text()
        if doc_name not in index_content:
            entry = f"\n- **{doc_name}** — [Summary](summaries/{doc_name}.md)"
            index_path.write_text(index_content + entry)

        logger.info(f"Compiled {doc_name} into KB for bot {bot_id}: {len(concepts)} concepts")
        return {"doc_name": doc_name, "concepts": concepts, "status": "compiled"}

    except Exception as e:
        logger.error(f"KB compilation failed for {doc_name}: {e}")
        return {"doc_name": doc_name, "status": "failed", "error": str(e)}


def remove_document_from_kb(bot_id: str, doc_names: list) -> int:
    """Remove everything the wiki compiled from a document: its source
    copy, its summary, its line in the index, and concept pages that cited
    only it (shared concepts just lose the citation). Without this a deleted
    document keeps answering through get_kb_context. Returns files touched."""
    kb = _kb_dir(bot_id)
    wiki_dir = kb / "wiki"
    if not wiki_dir.exists():
        return 0
    names = {safe_slug(n, fallback="") for n in doc_names if n}
    names |= {safe_slug(re.sub(r"\.(pdf|md|markdown|txt|docx)$", "", n, flags=re.I), fallback="") for n in doc_names if n}
    names.discard("")
    touched = 0
    for name in names:
        for path in [wiki_dir / "sources" / f"{name}.md", wiki_dir / "sources" / f"{name}.json", wiki_dir / "summaries" / f"{name}.md"]:
            if path.exists():
                path.unlink()
                touched += 1
        index_path = wiki_dir / "index.md"
        if index_path.exists():
            lines = index_path.read_text().splitlines()
            kept = [l for l in lines if f"**{name}**" not in l]
            if len(kept) != len(lines):
                index_path.write_text("\n".join(kept) + "\n")
                touched += 1
        concepts_dir = wiki_dir / "concepts"
        if concepts_dir.exists():
            for cpath in concepts_dir.glob("*.md"):
                text = cpath.read_text()
                if f"[[{name}]]" not in text:
                    continue
                kept = [l for l in text.splitlines() if f"[[{name}]]" not in l]
                if not any("[[" in l for l in kept):
                    cpath.unlink()
                else:
                    cpath.write_text("\n".join(kept) + "\n")
                touched += 1
    if touched:
        logger.info(f"KB: removed {touched} file(s)/entries for {sorted(names)} in bot {bot_id}")
    return touched


def get_kb_context(bot_id: str, question: str) -> str:
    return get_kb_context_detail(bot_id, question)[0]


def get_kb_context_detail(bot_id: str, question: str) -> tuple:
    """
    (context, document slugs whose summaries were included). Only loads KB
    content when the question has meaningful word overlap with the index —
    avoids injecting ~1500 tokens of summaries into every message.
    """
    kb = _kb_dir(bot_id)
    wiki_dir = kb / "wiki"
    used: list = []

    if not wiki_dir.exists():
        return "", used

    # Quick relevance gate: only proceed if the question shares meaningful words
    # with the KB index. Stops irrelevant 1,500-token injections.
    index_path = wiki_dir / "index.md"
    if index_path.exists():
        index_text = index_path.read_text().lower()
        q_words = {w for w in question.lower().split() if len(w) > 4}
        if not any(w in index_text for w in q_words):
            return "", used
    else:
        return "", used

    context_parts = []
    total_chars = 0
    max_context_chars = KB_CONTEXT_MAX_CHARS

    idx_text = index_path.read_text()
    context_parts.append(f"## Knowledge Base Index\n{idx_text}")
    total_chars += len(idx_text)

    # Read summaries (most relevant first — sort by size, smaller = more focused)
    summaries_dir = wiki_dir / "summaries"
    if summaries_dir.exists():
        files = sorted(summaries_dir.glob("*.md"), key=lambda f: f.stat().st_size)
        for f in files:
            text = f.read_text()
            if total_chars + len(text) > max_context_chars:
                break
            context_parts.append(text)
            total_chars += len(text)
            used.append(f.stem)

    return ("\n\n---\n\n".join(context_parts) if context_parts else ""), used


def list_kb_docs(bot_id: str) -> list:
    """List all documents in the knowledge base."""
    kb = _kb_dir(bot_id)
    summaries_dir = kb / "wiki" / "summaries"
    if not summaries_dir.exists():
        return []
    return [f.stem for f in summaries_dir.glob("*.md")]


def list_kb_concepts(bot_id: str) -> list:
    """List all concepts in the knowledge base."""
    kb = _kb_dir(bot_id)
    concepts_dir = kb / "wiki" / "concepts"
    if not concepts_dir.exists():
        return []
    return [f.stem.replace("-", " ").title() for f in concepts_dir.glob("*.md")]
