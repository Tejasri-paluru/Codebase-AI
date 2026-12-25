# Codebase AI — Development Status

Last updated: 2026-12-25

## Environment & Configuration
- Node.js: `v20.19.0`, npm: `10.8.2`
- Python 3.13 (`backend/.venv`): `3.13.6`
- Git: `2.55.0.windows.2`
- `backend/.env`: **Exists and configured** (`GEMINI_API_KEY` present — never logged or exposed; `GEMINI_MODEL=gemini-3.8-flash`).
- Vector backend active in latest live run: **`faiss`** (with automatic exact NumPy IP fallback preserved for restricted Windows environments).

## Targeted Quality Improvements (2026-12-25)
Preserved the existing stack, architecture, routes, and burgundy/coral glassmorphism UI while improving RAG answer quality, citation rendering, and chat experience:

1. **RAG Retrieval, Sufficiency & Resilience** (`backend/app/services/rag.py`, `backend/app/api/chat.py`):
   - Added hybrid relevance reranking (`rerank_and_select_chunks`): boosts explicit file paths/basenames mentioned in the question, test files on test/behavior queries, and README/manifest files on purpose/overview queries, while filtering low-relevance tail noise and keeping the wider candidate pool (`max(top_k, 12)`).
   - Added grounded citation filtering (`select_citations`): selects citations actually referenced by the answer using real `(path, start_line, end_line)` bounds from retrieved chunks (never inventing line numbers).
   - Fixed false-positive insufficient-context warnings (`evaluate_context_sufficiency`): flags `insufficient_context=True` only on empty retrieval, explicit `"Insufficient context in the retrieved snippets:"` opening prefix, short opening refusals, or genuinely low similarity (`< 0.16`) with zero filename/token overlap.
   - Removed raw similarity scores from Gemini context prompt headers so the model does not echo them in prose, and added `sanitize_answer_text` to strip stray raw `<svg>` tags or score artifacts strictly outside fenced code blocks.
   - Added `HttpOptions(timeout=35000)` and automatic single-retry fallback to `gemini-3.5-flash-lite` on transient `503`/`504`/timeout failures from the primary model (reporting the actual `model` returned in the response).

2. **Clean Citation Badges & Exact Source Preview** (`frontend/src/pages/ChatWorkspacePage.jsx`):
   - Formatted clickable badges cleanly as **`filename · Lines X–Y`** (using en-dash `–`, full relative `path` preserved internally and shown on hover `title`, `shrink-0` Phosphor `FileCode` icon, zero raw similarity scores or concatenated strings).
   - Clicking a citation selects the exact matching chunk (`aria-pressed`), highlights it inside **Retrieved source preview** with header `filename · Lines X–Y` and full relative path subtitle, and accurately numbers & highlights the corresponding lines.
   - Added a safe backend fetch fallback (`api.getFileContent`) if a referenced chunk is ever absent from the local array.
   - Clears stale preview snippets when switching repositories and displays a polished burgundy/coral glass empty state when no source is selected.

3. **Chat Markdown Rendering** (`frontend/src/components/MarkdownAnswer.jsx`):
   - Updated `react-markdown` v9 code-block detection (`node.position` / newline / language class) so both fenced blocks and inline code render cleanly.
   - Refined heading, paragraph, and list spacing for readable structured explanations while keeping `rehype-raw` disabled (no raw HTML/SVG injection).

4. **Unit Tests** (`backend/tests/test_rag_quality.py`):
   - Added tests covering hybrid reranking, sufficiency false-positive prevention, grounded citation filtering, and sanitizer preservation of fenced code blocks.

## Verification Results
- **Backend pytest (`pytest -v`):** **29 passed in 1.32s**.
- **Frontend production build (`npm run build`):** **Passed in 8.23s** (`dist/assets/index-Bdws-ELH.css` `49.56 kB`, `dist/assets/index-DHQLXcBE.js` `172.88 kB` / `41.62 kB` gzipped).
- **Live E2E 4-Question + Insufficiency Verification (`https://github.com/sindresorhus/is-plain-obj`, `vector_backend=faiss`):** **ALL PASSED** (every citation path, line range, and exact snippet content verified against real files fetched from `/api/repositories/{id}/file`; zero raw SVG or similarity scores leaked):
  - **Q1 (`What is the purpose of this repository?`):** `insufficient_context=False`, model=`gemini-3.5-flash-lite` (fallback after primary `504`), citations: `package.json · Lines 1–43`, `readme.md · Lines 1–46`, `index.d.ts · Lines 1–35`, `benchmark.js · Lines 1–56`.
  - **Q2 (`Explain the main implementation in index.js.`):** `insufficient_context=False`, citations: `index.js · Lines 1–8`.
  - **Q3 (`How does the function handle different object types?`):** `insufficient_context=False`, citations: `index.d.ts · Lines 1–35`, `index.js · Lines 1–8`, `test.js · Lines 1–46`, `benchmark.js · Lines 1–56`.
  - **Q4 (`Which tests verify its behaviour?`):** `insufficient_context=False`, citations: `index.test-d.ts · Lines 1–11`, `test.js · Lines 1–46`.
  - **Q5 (`How is PostgreSQL database connection pooling configured?`):** `insufficient_context=True` — cleanly reported missing evidence.
- **Automated Chrome visual click-through:** **Blocked / not executed** because Chrome remote debugging (`DevToolsActivePort`) is not enabled on this host. Both servers are running live at `http://127.0.0.1:5173` and `http://127.0.0.1:8000` for direct browser verification.

## Optional Speed Tip
- During this test window, `gemini-3.8-flash` hit `504 DEADLINE_EXCEEDED` spikes before automatically falling back to `gemini-3.5-flash-lite` (~9–10s responses). Setting `GEMINI_MODEL=gemini-3.5-flash-lite` in `backend/.env` avoids the 35s primary wait while `gemini-3.8-flash` is congested.
