"""Tunable limits and thresholds, in one place.

These are token/latency/memory budgets — change them here, not inline.
"""

# ── Indexing jobs (/index polling) ───────────────────────────────────────
# Processing jobs are kept up to an hour in case indexing is slow; finished
# jobs hold big payloads (indexed_data + extracted_text) so they are pruned
# much sooner — the backend polls every few seconds and picks them up fast.
JOB_TTL_SECONDS = 3600
FINISHED_JOB_TTL_SECONDS = 600

# ── Document indexing ────────────────────────────────────────────────────
# Below this many extractable chars per page a PDF is treated as image-only
# (canvas/design PDF) and goes through vision extraction.
MIN_CHARS_PER_PAGE = 80
# Cap on raw text returned to the backend for prompt-injection scanning.
EXTRACTED_TEXT_MAX_CHARS = 500_000
# Docs with at least this many pages take the "long doc" KB compilation path.
LONG_DOC_PAGE_THRESHOLD = 20
# Max tokens per page for vision transcription of image-heavy PDFs.
VISION_PAGE_MAX_TOKENS = 2048

# ── Chat retrieval (retriever.py) ────────────────────────────────────────
# Structure trees are capped so large docs don't bury the signal in noise.
STRUCTURE_MAX_SECTIONS = 80
# How many docs are listed verbatim in the system prompt before summarizing.
DOC_LIST_MAX = 30
# ConDB context budget (~2500 tokens).
CONDB_CONTEXT_MAX_CHARS = 10_000
# Conversation history replayed into the prompt: message count + per-message cap.
HISTORY_MAX_MESSAGES = 4
HISTORY_MESSAGE_MAX_CHARS = 500
# Agentic tree-navigation loop — 99% of queries resolve in 3 iterations.
AGENTIC_MAX_ITERATIONS = 5

# ── Conversation memory (conversation.py) ────────────────────────────────
CTREE_MAX_HISTORY_MESSAGES = 6
CTREE_MAX_NAV_TURNS = 4

# ── Knowledge base (knowledge_base.py) ───────────────────────────────────
# ~750 tokens of KB context is enough; more just dilutes the prompt.
KB_CONTEXT_MAX_CHARS = 3000
KB_SUMMARY_INPUT_MAX_CHARS = 5000
KB_PREVIEW_INPUT_MAX_CHARS = 3000
# Hard cap applied when KB context is spliced into the system prompt.
KB_PROMPT_MAX_CHARS = 1500

# ── Guard / summarize ────────────────────────────────────────────────────
GUARD_DRAFT_MAX_CHARS = 3000
SUMMARIZE_INPUT_MAX_CHARS = 4000

# Chat answer generation: hard cap on completion tokens. Real answers run
# ~100 tokens (p50) / ~420 (p99); this only stops runaway generations.
ANSWER_MAX_TOKENS = 2048
# Minimum completion room a model call must have under the caller's token
# budget — below this the call is refused rather than truncated mid-sentence.
BUDGET_MIN_COMPLETION_TOKENS = 96
