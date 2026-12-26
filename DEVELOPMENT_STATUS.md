# Codebase AI — Development Status

Last updated: 2026-12-26

## Production Memory Crash Fix (2026-12-26)
Resolved the Render Free (`512 MB RAM`) OOM restart encountered while indexing `vinta/awesome-python` (`310` chunks, `65%` progress):

- **Root Cause:** Local `PyTorch` + `transformers` + `sentence-transformers` (`all-MiniLM-L6-v2`) consumed ~390–530 MB RSS just importing libraries and loading model weights, leaving insufficient headroom for `batch_size=32` activations inside Render Free's 512 MB container.
- **Primary Fix:** Replaced local PyTorch/Sentence Transformers embedding generation with Google's **`gemini-embedding-001`** API (`google-genai 3.12.0`, `RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY`, consistent `768` dimensions, L2 normalization, small configurable batches, exponential backoff retries, graceful `429` quota exhaustion handling, zero PyTorch fallback).
- **Removed Heavy Dependencies:** Removed `torch`, `sentence-transformers`, `transformers`, `scipy`, `scikit-learn`, and PyTorch CPU `--extra-index-url` from `backend/requirements.txt`. Verified `HEAVY MODULES LOADED: []` at FastAPI boot.
- **Retained Dependencies:** `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`, `python-multipart`, `python-dotenv`, `google-genai`, `faiss-cpu`, `numpy`, `GitPython`.
- **Index Metadata & Compatibility:** `VectorStore` persists `index_meta.json` (`schema_version`, `embedding_model`, `dimension`, `chunk_count`, `vector_backend`). Validates model & dimension on load and search; detects legacy/incompatible indexes (e.g., 384-dim `all-MiniLM-L6-v2`) and returns HTTP `409` with clear reindex instructions before calling the embedding API.
- **Stability Improvements:**
  - Single active indexing job guard (`409 Conflict` on concurrent upload/GitHub requests).
  - Streaming ZIP uploads straight to disk (eliminates `2×` full-archive RAM buffering).
  - Bounded LRU vector index cache (`VECTOR_CACHE_SIZE=2`).
  - Startup recovery marks interrupted active jobs in `repositories.json` as `failed` with clear restart copy.
  - Per-batch embedding progress updates (`60% → 85%`), temp directory cleanup right after snapshot copy, and explicit `del` + `gc.collect()` after indexing.
- **Frontend Recovery UX (`App.jsx`, `AnalyzerPage.jsx`):**
  - Tolerates up to 8 consecutive transient polling errors with progressive backoff during backend wake-ups/restarts.
  - Handles `404` on polling cleanly when Render wipes ephemeral state.
  - Preserves submitted GitHub URL/branch until indexing succeeds and provides a one-click **Retry indexing** action while preventing duplicate submissions.

## Verification Results
- **Live SDK & Model Verification:** `google-genai 3.12.0`; `gemini-embedding-001` verified live for both `RETRIEVAL_DOCUMENT` (`len=768`) and `RETRIEVAL_QUERY` (`len=768`).
- **Backend Boot Audit:** `HEAVY MODULES LOADED: []` (zero `torch`, `sentence_transformers`, `transformers`, `scipy`, or `sklearn` loaded).
- **Backend `pytest -v`:** **40 passed in 4.13s** (mocked embedding API calls, task types, retries, quota 429, dimension mismatch, missing key, FAISS & NumPy fallback, incompatible legacy index detection, bounded LRU cache, concurrency 409, startup recovery, chat compatibility check).
- **Frontend `npm run build`:** **Passed in 12.29s** (`dist/assets/index-rkKsv09o.js` `175.22 kB` / `42.44 kB` gzipped).
- **Live E2E Pipeline (`sindresorhus/is-plain-obj`, `gemini-embedding-001` 768d):** **Passed in 11s** (GitHub clone → filter → chunk → `gemini-embedding-001` 768d → index → semantic retrieval → Gemini Flash Lite fallback answer → exact `index.js` lines 1–8 verified → cleanup).

## Required Manual Env Update
- Update **`EMBEDDING_MODEL=gemini-embedding-001`** (and remove `all-MiniLM-L6-v2`) in both your local `backend/.env` and Render dashboard environment variables (not modified automatically to avoid touching `backend/.env`).
- Recommended on Render Free: `GEMINI_MODEL=gemini-3.5-flash-lite`, `EMBEDDING_DIMENSION=768`, `EMBEDDING_BATCH_SIZE=16`, `MAX_ZIP_SIZE_MB=20`, `MAX_REPO_SIZE_MB=40`, `MAX_FILES=1000`.
