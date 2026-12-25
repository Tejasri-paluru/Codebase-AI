# Codebase AI — Documentation

Codebase AI is a full stack portfolio application that lets developers upload a source code ZIP archive or connect a public GitHub repository, build a local semantic vector index, and ask natural language questions grounded strictly in retrieved source code with exact file paths and line numbers.

## Overview

Modern repositories span dozens of modules across backend routes, authentication middleware, configuration, and UI components. Codebase AI eliminates guesswork by indexing code locally with **Sentence Transformers** (`all-MiniLM-L6-v2`) and **FAISS CPU** (`IndexFlatIP` with L2 normalization for cosine similarity), then sending only the top matching chunks to **Gemini Flash** through the official **Google Gen AI Python SDK** (`google-genai`).

## Architecture

```mermaid
flowchart LR
    A["React + Vite Frontend"] -->|REST API| B["FastAPI Backend"]
    B --> C["Security & File Filter"]
    C --> D["ZIP Extractor / GitPython Shallow Clone"]
    D --> E["Line Accurate Overlapping Chunker"]
    E --> F["Sentence Transformers (all-MiniLM-L6-v2)"]
    F --> G["FAISS IndexFlatIP + JSON Metadata"]
    A -->|POST /api/chat| B
    B --> H["Cosine Similarity Retrieval"]
    G --> H
    H --> I["Gemini Flash (google-genai SDK)"]
    I -->|Grounded Markdown + Citations| A
```

## Key Features

- **Dual repository ingestion:** Upload `.zip` source code archives or paste public `https://github.com/owner/repository` URLs with optional branch selection.
- **Strict security hardening:** Validates HTTPS GitHub URLs, rejects private IPs and credentials, prevents zip slip and path traversal, enforces archive/file size limits, uses clone timeouts, never executes repository code, and skips secrets (`.env`, `.pem`, `.key`, credential files) and dependency folders (`node_modules`, `.venv`, `.git`, `dist`, `build`, `__pycache__`).
- **Broad language support:** Indexes Python, Java, JavaScript, JSX, TypeScript, TSX, HTML, CSS, JSON, XML, SQL, Markdown, YAML, properties, C, C++, C#, Go, and PHP.
- **Line accurate overlapping chunks:** Splits files into overlapping windows (`80` lines default, `20` line overlap) preserving exact 1 indexed start and end lines.
- **Local vector persistence:** Saves `index.faiss`, `chunks.json`, `files.json`, and filtered source snapshots under `backend/data/` so server restarts reload instantly without reembedding.
- **Grounded Gemini Q&A:** Answers questions strictly from retrieved chunks, cites exact paths and line ranges, surfaces insufficient context warnings when retrieval similarity is low, and displays clickable source previews.
- **Editorial dark interface:** Built with React, Vite, Tailwind CSS v4, Framer Motion, Phosphor Icons, Geist and Geist Mono typography, translucent glass panels, scroll triggered tagline reveal, responsive sidebar workspace, skeleton loaders, inline error states, and zero fabricated metrics.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite 6, JavaScript, Tailwind CSS v4, Framer Motion, Phosphor Icons, React Markdown, React Syntax Highlighter |
| Backend | Python 3.11+ (tested on 3.13.6), FastAPI, Uvicorn, Pydantic v2, Pydantic Settings, python-dotenv, GitPython |
| AI & Retrieval | Official Google Gen AI Python SDK (`google-genai`), Gemini Flash (`GEMINI_MODEL`), Sentence Transformers (`all-MiniLM-L6-v2`), FAISS CPU, NumPy |
| Testing | pytest, FastAPI TestClient, Vite production build |

## Prerequisites

- **Node.js** 18+ and npm
- **Python** 3.11+
- **Git** (for public GitHub repository cloning)
- **Gemini API key** from Google AI Studio (kept strictly in `backend/.env`)

## Installation & Environment Setup

### 1. Clone and configure environment variables

```powershell
Copy-Item .env.example backend\.env
```

Open `backend\.env` and set your real API key:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.8-flash
EMBEDDING_MODEL=all-MiniLM-L6-v2
```

> **Model note:** Current active Gemini Flash models include `gemini-3.8-flash`, `gemini-3.5-flash-lite`, and the `gemini-flash-latest` alias. Older `gemini-2.0-flash` and `gemini-2.5-flash` identifiers are deprecated.

Never commit `backend/.env` or place `GEMINI_API_KEY` in frontend code.

### 2. Backend setup

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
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

Open `http://localhost:5173`. Vite proxies `/api` requests automatically to `http://127.0.0.1:8000`.

### 4. Production build

```powershell
cd frontend
npm run build
```

## Running Tests

```powershell
cd backend
.venv\Scripts\python.exe -m pytest -v
```

## REST API Overview

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service status, active Gemini model, key configuration flag, and repository count |
| `GET` | `/api/repositories` | List all indexed repositories and computed totals |
| `POST` | `/api/repositories/upload` | Upload a source code `.zip` archive (multipart form field `file`) |
| `POST` | `/api/repositories/github` | Shallow clone and index a public GitHub HTTPS URL (`{ "url", "branch?" }`) |
| `GET` | `/api/repositories/{id}` | Retrieve repository metadata |
| `GET` | `/api/repositories/{id}/status` | Poll live indexing stage and progress percentage |
| `GET` | `/api/repositories/{id}/files` | List filtered source files with language, line count, and byte size |
| `GET` | `/api/repositories/{id}/file?path=...` | Read one source file safely (path traversal protected) |
| `GET` | `/api/repositories/{id}/insights?refresh=false` | Computed language breakdown, top directories, largest files, and architecture summary |
| `POST` | `/api/chat` | Retrieve top chunks via FAISS and answer with grounded Gemini citations |
| `DELETE` | `/api/repositories/{id}` | Remove a single repository index, metadata, and source snapshot |
| `DELETE` | `/api/repositories` | Clear all locally indexed repositories |

## Screenshots Guidance

To capture clean portfolio screenshots for GitHub:

1. **Landing page hero (`/`):** Capture at `1440x900` showing the floating glass nav, gradient H1 heading, and interactive preview card.
2. **Tagline reveal section:** Scroll to mid page so words are cleanly lit at full white.
3. **Repository analyzer (`/analyzer`):** Show either a ZIP archive ready to upload or the live indexing progress panel.
4. **AI chat workspace (`/chat`):** Ask a question about an indexed repository and click a source reference badge so the right hand syntax highlighted preview panel displays exact lines.
5. **Project insights (`/insights`):** Capture computed language breakdown bars, largest files, and the generated architecture summary.
6. **Mobile view:** Capture landing navigation and workspace sidebar at `390px` width.

## Current Limitations

- Private GitHub repositories and GitHub token authentication are intentionally excluded from the MVP.
- Indexing uses single machine local disk storage (`backend/data/`) and background threads rather than a distributed job queue.
- Chat history is stored per session in React memory and clears on full browser reload.
- Repository code is chunked by overlapping line windows rather than AST symbol graphs.
- First embedding request downloads `all-MiniLM-L6-v2` weights from Hugging Face if not already cached locally.
