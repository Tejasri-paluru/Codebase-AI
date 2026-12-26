import io
import json
import threading
import time
import zipfile
import numpy as np
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app


class _SlowFakeEmbedder:
    def __init__(self, gate: threading.Event | None = None):
        self.gate = gate
        self.query_calls = 0

    def embed_texts(self, texts, batch_size=None, task_type="RETRIEVAL_DOCUMENT", progress_callback=None):
        if self.gate:
            self.gate.wait(timeout=5)
        if progress_callback:
            progress_callback(len(texts), len(texts))
        arr = np.ones((len(texts), 768), dtype=np.float32)
        return arr / np.linalg.norm(arr, axis=1, keepdims=True)

    def embed_query(self, query):
        self.query_calls += 1
        arr = np.ones((1, 768), dtype=np.float32)
        return arr / np.linalg.norm(arr, axis=1, keepdims=True)


class _StubRAG:
    def answer_question(self, repo_name, question, chunks, history=None):
        return "stub answer", False, "gemini-3.5-flash-lite"

    def generate_architecture_summary(self, repo_name, file_paths, languages, sample_chunks):
        return "stub summary", "test"


def _sample_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("demo/main.py", "def hello():\n    return 'world'\n")
    return buf.getvalue()


def test_concurrent_indexing_job_rejected_with_409(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("EMBEDDING_DIMENSION", "768")
    get_settings.cache_clear()

    gate = threading.Event()
    app = create_app(embedder=_SlowFakeEmbedder(gate=gate), rag_service=_StubRAG())
    client = TestClient(app)

    zip_bytes = _sample_zip()
    first = client.post(
        "/api/repositories/upload",
        files={"file": ("first.zip", zip_bytes, "application/zip")},
    )
    assert first.status_code == 202
    first_id = first.json()["id"]

    # Second concurrent job must fail fast with 409 Conflict
    second = client.post(
        "/api/repositories/upload",
        files={"file": ("second.zip", zip_bytes, "application/zip")},
    )
    assert second.status_code == 409
    assert "already running" in second.json()["detail"].lower()

    gate.set()
    for _ in range(50):
        st = client.get(f"/api/repositories/{first_id}/status").json()
        if st["status"] in {"ready", "failed"}:
            break
        time.sleep(0.05)

    assert st["status"] == "ready"
    get_settings.cache_clear()


def test_startup_recovers_interrupted_indexing_jobs(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True)
    registry = {
        "stuck1234": {
            "id": "stuck1234",
            "name": "vinta/awesome-python",
            "source_type": "github",
            "source_ref": "https://github.com/vinta/awesome-python.git",
            "status": "embedding",
            "stage": "Generating embeddings",
            "progress": 65.0,
            "error": None,
            "file_count": 10,
            "chunk_count": 310,
            "total_lines": 5000,
            "skipped_files": 2,
            "top_languages": ["markdown"],
            "created_at": "2026-12-26T00:00:00+00:00",
            "updated_at": "2026-12-26T00:01:00+00:00",
        }
    }
    (data_dir / "repositories.json").write_text(json.dumps(registry), encoding="utf-8")

    monkeypatch.setenv("DATA_DIR", str(data_dir))
    get_settings.cache_clear()

    app = create_app(embedder=_SlowFakeEmbedder(), rag_service=_StubRAG())
    client = TestClient(app)
    resp = client.get("/api/repositories/stuck1234")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "failed"
    assert "restarted" in body["error"].lower()
    get_settings.cache_clear()


def test_chat_rejects_legacy_incompatible_index_before_calling_embedder(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("EMBEDDING_MODEL", "gemini-embedding-001")
    monkeypatch.setenv("EMBEDDING_DIMENSION", "768")
    get_settings.cache_clear()

    embedder = _SlowFakeEmbedder()
    app = create_app(embedder=embedder, rag_service=_StubRAG())
    client = TestClient(app)

    # Create a ready repo backed by an old 384-dim index
    store = app.state.vector_store
    chunks = [{"path": "old.py", "language": "python", "start_line": 1, "end_line": 2, "content": "x"}]
    store.save_index("legacy001", np.ones((1, 384), dtype=np.float32), chunks, embedding_model="all-MiniLM-L6-v2")
    manager = app.state.repo_manager
    manager._repos["legacy001"] = {
        "id": "legacy001",
        "name": "legacy",
        "source_type": "zip",
        "source_ref": "legacy.zip",
        "status": "ready",
        "stage": "ready",
        "progress": 100.0,
        "error": None,
        "file_count": 1,
        "chunk_count": 1,
        "total_lines": 2,
        "skipped_files": 0,
        "top_languages": ["python"],
        "embedding_model": "all-MiniLM-L6-v2",
        "embedding_dimension": 384,
        "created_at": "2026-12-26T00:00:00+00:00",
        "updated_at": "2026-12-26T00:00:00+00:00",
    }
    manager._save_registry()

    # Summary reports index_compatible = False
    summary = client.get("/api/repositories/legacy001").json()
    assert summary["index_compatible"] is False

    # Chat returns 409 without wasting an embedding API call
    chat_resp = client.post("/api/chat", json={"repository_id": "legacy001", "question": "hello?"})
    assert chat_resp.status_code == 409
    assert "reindex" in chat_resp.json()["detail"].lower()
    assert embedder.query_calls == 0

    get_settings.cache_clear()
