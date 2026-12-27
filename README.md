<div align="center">

# Codebase AI

### AI-Powered Codebase Analysis Platform

Upload a source code ZIP archive or connect a public GitHub repository, build a local semantic vector index, and ask grounded natural language questions backed by exact file paths and line numbers.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-codebase--ai--lemon.vercel.app-FF7A59?style=for-the-badge&logo=vercel&logoColor=white)](https://codebase-ai-lemon.vercel.app/)
[![GitHub Repository](https://img.shields.io/badge/GitHub-Tejasri--paluru%2FCodebase--AI-2B0B14?style=for-the-badge&logo=github&logoColor=FFF5EE)](https://github.com/Tejasri-paluru/Codebase-AI)

![React](https://img.shields.io/badge/React-18-3B101D?style=flat-square&logo=react&logoColor=FFE4D4)
![Vite](https://img.shields.io/badge/Vite-6-3B101D?style=flat-square&logo=vite&logoColor=FFE4D4)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-3B101D?style=flat-square&logo=tailwindcss&logoColor=FFE4D4)
![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.11+-E06642?style=flat-square&logo=fastapi&logoColor=white)
![Gemini](https://img.shields.io/badge/Google%20Gen%20AI-Gemini%20Flash%20%26%20Embeddings-C87D55?style=flat-square&logo=google&logoColor=white)
![FAISS](https://img.shields.io/badge/Vector%20Search-FAISS%20%2F%20NumPy-2B0B14?style=flat-square)

[**Live Demo**](https://codebase-ai-lemon.vercel.app/) · [**GitHub**](https://github.com/Tejasri-paluru/Codebase-AI) · [Features](#key-features) · [Architecture](#architecture) · [Setup](#local-development-setup) · [Deployment](#production-deployment-render--vercel) · [API](#rest-api-overview)

</div>

---

## Introduction

Reading an unfamiliar repository often means jumping across dozens of routes, services, configuration files, and tests just to trace one flow. **Codebase AI** solves this with a focused Retrieval Augmented Generation (RAG) workflow:

1. **Ingest safely** via `.zip` upload or public HTTPS GitHub URL without ever executing repository code.
2. **Embed and index efficiently** using Google's `gemini-embedding-001` API (`RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY`, `768` dimensions, zero local PyTorch overhead) and cosine similarity over `FAISS` (`IndexFlatIP`, with an exact NumPy inner product fallback).
3. **Answer strictly from retrieved source** using the official `google-genai` SDK and clickable `filename · Lines X–Y` citations that open the exact snippet beside the conversation.

---

## Quick Links

| Resource | URL |
|---|---|
| **Live Demo (Frontend)** | [https://codebase-ai-lemon.vercel.app/](https://codebase-ai-lemon.vercel.app/) |
| **GitHub Repository** | [https://github.com/Tejasri-paluru/Codebase-AI](https://github.com/Tejasri-paluru/Codebase-AI) |

---

## Key Features

- **Dual repository ingestion:** Upload `.zip` source code archives or paste public `https://github.com/owner/repository` URLs with optional branch selection.
- **Line accurate overlapping chunks:** Splits source files into overlapping windows (`80` lines default, `20` line overlap) preserving exact 1 indexed start and end lines.
- **Hybrid semantic retrieval & reranking:** Combines normalized dense cosine similarity (`gemini-embedding-001`, `768` dimensions) with lexical signals for explicit filenames, test queries, and overview/manifest questions.
- **Grounded Gemini Flash Q&A:** Answers strictly from retrieved context, surfaces insufficient context warnings only when evidence is genuinely missing, sanitizes stray HTML/SVG or score artifacts outside code blocks, and retries once with `gemini-3.5-flash-lite` on transient `503`/`504` errors.
- **Clickable citations & source preview:** Renders clean `filename · Lines X–Y` badges that highlight and display the exact corresponding snippet inside the side preview panel or jump straight into the File Explorer.
- **Project insights:** Computes real language breakdowns, file counts, line totals, largest files, and top level directory structures alongside a Gemini generated architecture summary.
- **Broad language support:** Python, Java, JavaScript, JSX, TypeScript, TSX, HTML, CSS, JSON, XML, SQL, Markdown, YAML, properties, C, C++, C#, Go, and PHP.
- **Warm burgundy & blush glassmorphism UI:** Soft blush pink landing canvas framing a deep burgundy glass hero, glowing coral/copper/amber lighting accents, cream primary buttons with burgundy text, deep wine espresso code viewer, Framer Motion transitions, skeleton loaders, empty states, and inline error banners.

---

## Architecture

```mermaid
flowchart LR
    A["React + Vite Frontend"] -->|REST API| B["FastAPI Backend"]
    B --> C["Security & File Filter"]
    C --> D["ZIP Extractor / GitPython Shallow Clone"]
    D --> E["Line Accurate Overlapping Chunker"]
    E --> F["Gemini Embeddings (gemini-embedding-001, 768d)"]
    F --> G["FAISS IndexFlatIP / NumPy IP + index_meta.json"]
    A -->|POST /api/chat| B
    B --> H["Hybrid Retrieval & Reranking"]
    G --> H
    H --> I["Gemini Flash (google-genai SDK)"]
    I -->|Grounded Markdown + Citations| A
```

---

## Screenshots

### Landing Page Hero

![Codebase AI landing page hero](docs/screenshots/Landing-hero.png)

*Floating burgundy glass navigation, soft blush pink outer canvas, deep burgundy hero card with cream to peach gradient typography, primary **Analyze Your Repository** and **Explore Features** actions, and an abstract copper glass orb with floating citation cards.*

### Product Tour

| Core Capabilities | Repository Analyzer |
| :---: | :---: |
| ![Codebase AI core capabilities cards](docs/screenshots/tagline-reveal.png) | ![Codebase AI repository analyzer](docs/screenshots/analyzer.png) |
| *Frosted blush glass cards outlining exact file and line citations, local vector persistence, safe non executing ingestion, and honest retrieval boundaries.* | *ZIP upload and public GitHub ingestion with live indexing status showing `sindresorhus/is-plain-obj` ready (`9` files, `9` chunks) backed by `faiss` and `gemini-3.5-flash-lite`.* |

| AI Chat Workspace | Project Insights |
| :---: | :---: |
| ![Codebase AI chat workspace with source preview](docs/screenshots/chat-workspace.png) | ![Codebase AI project insights](docs/screenshots/insights.png) |
| *Grounded `gemini-3.5-flash-lite` response citing `readme.md`, `index.d.ts`, and `package.json`, paired with the deep espresso wine source preview panel (`readme.md · Lines 1–46`).* | *Measured file, chunk (`gemini-embedding-001`), line, and language statistics alongside a Gemini generated architecture summary, language bars, and largest indexed files.* |

### Mobile Responsive View

<p align="center">
  <img src="docs/screenshots/mobile-view.png" alt="Codebase AI mobile responsive landing view" width="320" />
</p>

<p align="center"><em>Compact mobile landing hero with floating glass header toggle, readable typography, and stacked action buttons.</em></p>

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 6, JavaScript, Tailwind CSS v4, Framer Motion, Phosphor Icons, React Markdown, React Syntax Highlighter |
| **Backend** | Python 3.11+ (pinned `3.11.11` for Render; also verified on `3.13.6`), FastAPI, Uvicorn, Pydantic v2, Pydantic Settings, python-dotenv, GitPython |
| **AI & Retrieval** | Official Google Gen AI Python SDK (`google-genai`), Gemini Flash (`GEMINI_MODEL`), Gemini Embeddings (`gemini-embedding-001`, `768` dimensions), FAISS CPU (with exact NumPy IP fallback) |
| **Testing** | pytest, FastAPI TestClient, Vite production build |
| **Hosting** | Vercel (frontend SPA), Render (FastAPI backend web service) |

---

## Security & Filtering

- **Backend only credentials:** `GEMINI_API_KEY` stays strictly in backend environment variables (`backend/.env` locally or hosting dashboard) and is never exposed to the browser or committed to Git.
- **GitHub URL hardening:** Accepts only public HTTPS `github.com` URLs; rejects credentials, private/loopback IP addresses, non-443 ports, and unsafe branch names.
- **Safe ZIP & file handling:** Enforces archive size, uncompressed total size, entry count, and single file size limits; blocks zip slip, symlinks, and path traversal on every file read.
- **Zero code execution:** Uploaded archives and shallow cloned repositories are read strictly as plain text. No scripts, builds, or binaries are ever executed.
- **Exclusion rules:** Automatically skips `.git`, `node_modules`, `venv`, `.venv`, `build`, `dist`, `__pycache__`, lock files, minified bundles, binary files, `.env` files, private keys, and credential files.
- **Free-tier data-use awareness:** Because code chunks are sent to the Gemini Embedding API for indexing, only index public or non-sensitive source code unless your Google API data-use terms permit otherwise. Excluded secret files and `.env` files are never sent.
- **Vector backend resilience & compatibility:** Saves `index.faiss` (when native `faiss-cpu` loads), portable `vectors.npy`, `chunks.json`, `files.json`, and `index_meta.json` (recording embedding model and dimension) under `backend/data/`. Incompatible legacy indexes (for example older 384-dim MiniLM indexes) are detected and rejected cleanly with a reindex message rather than mixed or corrupted.

---

## Local Development Setup

### 1. Configure environment variables

```powershell
Copy-Item .env.example backend\.env
```

Open `backend\.env` and add your Gemini API key:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.8-flash
EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSION=768
EMBEDDING_BATCH_SIZE=16
EMBEDDING_MAX_RETRIES=4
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

Interactive API documentation is available at `http://127.0.0.1:8000/docs`.

### 3. Frontend setup

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Leave `VITE_API_BASE_URL` unset locally so Vite proxies `/api` requests automatically to `http://127.0.0.1:8000`.

### 4. Production build & tests

```powershell
cd frontend
npm run build
```

```powershell
cd backend
.venv\Scripts\python.exe -m pytest -v
```

---

## Production Deployment (Render + Vercel)

### Backend on Render (Web Service)

| Setting | Value |
|---|---|
| **Root Directory** | `backend` |
| **Python Version** | `3.11.11` (pinned via `backend/.python-version`) |
| **Build Command** | `pip install --upgrade pip && pip install -r requirements.txt` |
| **Start Command** | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| **Health Check Path** | `/api/health` |

**Render Environment Variables:**

- `GEMINI_API_KEY` — Your Gemini API key from Google AI Studio (keep secret).
- `GEMINI_MODEL` — `gemini-3.5-flash-lite` (recommended for fast, reliable responses) or `gemini-3.8-flash`.
- `EMBEDDING_MODEL` — `gemini-embedding-001`
- `EMBEDDING_DIMENSION` — `768`
- `EMBEDDING_BATCH_SIZE` — `16`
- `EMBEDDING_MAX_RETRIES` — `4`
- `EMBEDDING_RETRY_BASE_SECONDS` — `1.5`
- `EMBEDDING_BATCH_DELAY_SECONDS` — `0.2`
- `VECTOR_CACHE_SIZE` — `2`
- `CORS_ORIGINS` — Exact Vercel production origin without a trailing slash (for example `https://codebase-ai-lemon.vercel.app`).
- `CORS_ORIGIN_REGEX` — *(Optional)* Regex for Vercel preview deployments (for example `^https://codebase-ai.*\.vercel\.app$`).
- `DATA_DIR` — `./data`
- `MAX_ZIP_SIZE_MB` — `20`
- `MAX_REPO_SIZE_MB` — `40`
- `MAX_FILES` — `1000`

### Frontend on Vercel

| Setting | Value |
|---|---|
| **Root Directory** | `frontend` |
| **Framework Preset** | Vite |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |
| **SPA Routing** | Configured via `frontend/vercel.json` so refreshing `/dashboard`, `/analyzer`, `/explorer`, `/chat`, or `/insights` resolves to `/index.html` |

**Vercel Environment Variable:**

- `VITE_API_BASE_URL` — `https://<your-render-service>.onrender.com/api` (normalized automatically whether or not `/api` or a trailing slash is included).

### Render Free-Tier & Gemini Quota Limitations

- **Ephemeral filesystem:** Render Free Web Services wipe `backend/data/` on every sleep, restart, or redeploy. Uploaded repositories and generated indexes are temporary on the free tier and must be reindexed after a restart. Persistent storage on Render requires a paid Persistent Disk add-on.
- **Cold-start sleep:** Free services spin down after roughly 15 minutes of inactivity and take ~30–60 seconds to wake on the next request.
- **Single-flight indexing:** Only one repository indexing job runs at a time per backend instance to avoid overlapping memory/API spikes.
- **Gemini free-tier quotas:** Embedding calls (`gemini-embedding-001`) and answer generation share your Google AI Studio project's free-tier rate limits. Indexing very large repositories may hit rate limits (`429`) or daily quota caps.

---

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

---

## Current Limitations

- Private GitHub repositories and GitHub token authentication are intentionally excluded from the MVP.
- Indexing uses single machine disk storage (`backend/data/`) and background threads rather than a distributed job queue (ephemeral on Render Free).
- Chat history is stored per session in React memory and clears on full browser reload.
- Repository code is chunked by overlapping line windows rather than AST symbol graphs.
