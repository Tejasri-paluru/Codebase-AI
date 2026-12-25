# Codebase AI — Documentation

Codebase AI is a full stack portfolio application that lets developers upload a source code ZIP archive or connect a public GitHub repository, build a local semantic vector index, and ask natural language questions grounded strictly in retrieved source code with exact file paths and line numbers.

## Overview

Modern repositories span dozens of modules across backend routes, authentication middleware, configuration, and UI components. Codebase AI indexes source code using **Sentence Transformers** (`all-MiniLM-L6-v2`) and **FAISS CPU** (`IndexFlatIP` with L2 normalization for cosine similarity, plus an automatic exact NumPy inner product fallback if native FAISS libraries are unavailable). For each question, hybrid relevance reranking selects matching chunks and sends only that bounded context to **Gemini Flash** through the official **Google Gen AI Python SDK** (`google-genai`).

## Architecture

```mermaid
flowchart LR
    A["React + Vite Frontend"] -->|REST API| B["FastAPI Backend"]
    B --> C["Security & File Filter"]
    C --> D["ZIP Extractor / GitPython Shallow Clone"]
    D --> E["Line Accurate Overlapping Chunker"]
    E --> F["Sentence Transformers (all-MiniLM-L6-v2)"]
    F --> G["FAISS IndexFlatIP / NumPy IP + JSON Metadata"]
    A -->|POST /api/chat| B
    B --> H["Hybrid Retrieval & Reranking"]
    G --> H
    H --> I["Gemini Flash (google-genai SDK)"]
    I -->|Grounded Markdown + Citations| A
```

## Key Features

- **Dual repository ingestion:** Upload `.zip` source code archives or paste public `https://github.com/owner/repository` URLs with optional branch selection.
- **Strict security hardening:** Validates HTTPS GitHub URLs, rejects private IPs and credentials, prevents zip slip and path traversal, enforces archive/file size limits, uses clone timeouts, never executes repository code, and skips secrets (`.env`, `.pem`, `.key`, credential files) and dependency folders (`node_modules`, `.venv`, `.git`, `dist`, `build`, `__pycache__`).
- **Broad language support:** Indexes Python, Java, JavaScript, JSX, TypeScript, TSX, HTML, CSS, JSON, XML, SQL, Markdown, YAML, properties, C, C++, C#, Go, and PHP.
- **Line accurate overlapping chunks:** Splits files into overlapping windows (`80` lines default, `20` line overlap) preserving exact 1 indexed start and end lines.
- **Vector indexing with safe fallback:** Saves `index.faiss` (when native `faiss-cpu` loads), portable `vectors.npy`, `chunks.json`, `files.json`, and filtered source snapshots under `backend/data/`. If OS policy blocks `_swigfaiss`, `VectorStore` automatically runs mathematically identical L2 normalized NumPy inner product search.
- **Grounded Gemini Q&A:** Uses hybrid dense + lexical reranking, accurate insufficient context detection, clean clickable `filename · Lines X–Y` source badges that open the exact snippet in the preview panel, and automatic single retry fallback to `gemini-3.5-flash-lite` on transient `503`/`504` errors.
- **Warm burgundy & blush glassmorphism UI:** Built with React 18, Vite 6, Tailwind CSS v4, Framer Motion, Phosphor Icons, Geist and Geist Mono typography, soft blush pink landing canvas framing a deep burgundy glass hero, coral/copper/amber lighting accents, cream primary buttons, deep wine espresso code viewer, skeleton loaders, empty states, and inline error banners.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite 6, JavaScript, Tailwind CSS v4, Framer Motion, Phosphor Icons, React Markdown, React Syntax Highlighter |
| Backend | Python 3.11+ (pinned `3.11.11` for Render; also verified on `3.13.6`), FastAPI, Uvicorn, Pydantic v2, Pydantic Settings, python-dotenv, GitPython |
| AI & Retrieval | Official Google Gen AI Python SDK (`google-genai`), Gemini Flash (`GEMINI_MODEL`), Sentence Transformers (`all-MiniLM-L6-v2`), CPU PyTorch, FAISS CPU (with exact NumPy IP fallback) |
| Testing | pytest, FastAPI TestClient, Vite production build |

## Local Development Setup

### 1. Configure environment variables

```powershell
Copy-Item .env.example backend\.env
```

Open `backend\.env` and set your real API key:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.8-flash
EMBEDDING_MODEL=all-MiniLM-L6-v2
```

> **Verified Gemini Flash model notes (API v1):**
> - `gemini-3.8-flash`: Active default (occasionally hits transient `503`/`504` spikes; the backend retries once with `gemini-3.5-flash-lite` automatically).
> - `gemini-3.5-flash-lite`: Active, fast, and reliable option for consistently lower latency.
> - Legacy `gemini-2.0-flash`, `gemini-2.5-flash`, `gemini-flash-latest`, and `gemini-flash-lite-latest` returned retired/404 errors on API v1.

Never commit `backend/.env` or place `GEMINI_API_KEY` in frontend code.

### 2. Backend setup

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
```

Start the FastAPI server:

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Interactive API documentation is served at `http://127.0.0.1:8000/docs`.

### 3. Frontend setup

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Leave `VITE_API_BASE_URL` unset locally so Vite proxies `/api` requests automatically to `http://127.0.0.1:8000`.

### 4. Production build & backend tests

```powershell
cd frontend
npm run build
```

```powershell
cd backend
.venv\Scripts\python.exe -m pytest -v
```

## Production Deployment (Render + Vercel)

### Backend on Render (Web Service)

- **Root Directory:** `backend`
- **Python Version:** Pinned to `3.11.11` via `backend/.python-version`
- **Build Command:**
  ```bash
  pip install --upgrade pip && pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt
  ```
- **Start Command:**
  ```bash
  uvicorn app.main:app --host 0.0.0.0 --port $PORT
  ```
- **Health Check Path:** `/api/health`
- **Environment Variables:**
  - `GEMINI_API_KEY` — Your Gemini API key from Google AI Studio (keep secret).
  - `GEMINI_MODEL` — `gemini-3.5-flash-lite` (recommended for fast, reliable responses) or `gemini-3.8-flash`.
  - `EMBEDDING_MODEL` — `all-MiniLM-L6-v2`
  - `CORS_ORIGINS` — Exact Vercel production origin with no trailing slash (for example `https://your-app.vercel.app`).
  - `CORS_ORIGIN_REGEX` — *(Optional)* Regex for Vercel preview deployments (for example `^https://codebase-ai.*\.vercel\.app$`).
  - `DATA_DIR` — `./data`
  - `MAX_ZIP_SIZE_MB` — `20` *(recommended for Render Free 512 MB RAM)*
  - `MAX_REPO_SIZE_MB` — `40`
  - `MAX_FILES` — `1000`

### Frontend on Vercel

- **Root Directory:** `frontend`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing:** Configured via `frontend/vercel.json` so refreshing `/dashboard`, `/analyzer`, `/explorer`, `/chat`, or `/insights` resolves to `/index.html`.
- **Environment Variable:**
  - `VITE_API_BASE_URL` — `https://<your-render-service>.onrender.com/api` (normalized automatically whether or not `/api` or a trailing slash is included).

### Render Free-Tier Limitations

- **Ephemeral filesystem:** Render Free Web Services wipe `backend/data/` on every sleep/restart/redeploy. All uploaded repositories and generated indexes are temporary on the free tier and must be reindexed after a restart. Persistent storage on Render requires a paid Persistent Disk add-on.
- **Cold-start sleep:** Free services spin down after roughly 15 minutes of inactivity and take ~30–60 seconds to wake on the next request.
- **512 MB RAM ceiling:** Running FastAPI, CPU PyTorch, `all-MiniLM-L6-v2`, and FAISS/NumPy together sits close to Render Free's 512 MB memory limit. Small and medium repositories fit best; indexing very large repos may trigger out-of-memory restarts.
- **First embedding download:** `all-MiniLM-L6-v2` downloads from Hugging Face (~90 MB) on the first indexing/query request after a cold boot.

## REST API Overview

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service status, active Gemini model, key configuration flag, active vector backend (`faiss` or `numpy-ip`), and repository count |
| `GET` | `/api/repositories` | List all indexed repositories and computed totals |
| `POST` | `/api/repositories/upload` | Upload a source code `.zip` archive (multipart form field `file`) |
| `POST` | `/api/repositories/github` | Shallow clone and index a public GitHub HTTPS URL (`{ "url", "branch?" }`) |
| `GET` | `/api/repositories/{id}` | Retrieve repository metadata |
| `GET` | `/api/repositories/{id}/status` | Poll live indexing stage and progress percentage |
| `GET` | `/api/repositories/{id}/files` | List filtered source files with language, line count, and byte size |
| `GET` | `/api/repositories/{id}/file?path=...` | Read one source file safely (path traversal protected) |
| `GET` | `/api/repositories/{id}/insights?refresh=false` | Computed language breakdown, top directories, largest files, and architecture summary |
| `POST` | `/api/chat` | Retrieve top chunks via hybrid search and answer with grounded Gemini citations |
| `DELETE` | `/api/repositories/{id}` | Remove a single repository index, metadata, and source snapshot |
| `DELETE` | `/api/repositories` | Clear all locally indexed repositories |

## Screenshots Guidance

To capture clean portfolio screenshots for GitHub:

1. **Landing page hero (`/`):** Capture at `1440x900` showing the blush pink outer canvas, deep burgundy hero card, cream/peach gradient headline, and abstract copper/glass visual.
2. **Tagline reveal section:** Scroll to the mid page burgundy reveal band so words illuminate cleanly in warm ivory.
3. **Repository analyzer (`/analyzer`):** Show a ZIP upload or live GitHub indexing progress bar.
4. **AI chat workspace (`/chat`):** Ask a question and click a `filename · Lines X–Y` source badge so the espresso wine preview panel displays exact lines.
5. **Project insights (`/insights`):** Capture computed language bars, largest files, and the Gemini architecture summary.
6. **Mobile view:** Capture landing navigation and workspace sidebar at `390px` width.

## Current Limitations

- Private GitHub repositories and GitHub token authentication are intentionally excluded from the MVP.
- Indexing uses single machine disk storage (`backend/data/`) and background threads rather than a distributed job queue (ephemeral on Render Free).
- Chat history is stored per session in React memory and clears on full browser reload.
- Repository code is chunked by overlapping line windows rather than AST symbol graphs.
