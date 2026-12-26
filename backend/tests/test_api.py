import io
import time
import zipfile
import numpy as np
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app


class FakeEmbedder:
    model_name = "gemini-embedding-001"

    def embed_texts(self, texts, batch_size=None, task_type="RETRIEVAL_DOCUMENT", progress_callback=None):
        vecs = []
        for t in texts:
            low = t.lower()
            base = [
                1.0 if "auth" in low or "token" in low else 0.1,
                1.0 if "database" in low or "sql" in low else 0.1,
                1.0 if "route" in low or "fastapi" in low else 0.1,
                0.2,
            ]
            # Pad to configured 768 dimension consistently
            v = np.array(base + [0.0] * (768 - len(base)), dtype=np.float32)
            vecs.append(v / np.linalg.norm(v))
        if progress_callback:
            progress_callback(len(texts), len(texts))
        return np.vstack(vecs)

    def embed_query(self, query):
        return self.embed_texts([query], task_type="RETRIEVAL_QUERY")


class FakeRAGService:
    def answer_question(self, repo_name, question, chunks, history=None):
        top = chunks[0]
        answer = (
            f"Based on `{top['path']}` (lines {top['start_line']}-{top['end_line']}), "
            f"the code handles `{question}`."
        )
        return answer, False, "gemini-3.8-flash"

    def generate_architecture_summary(self, repo_name, file_paths, languages, sample_chunks):
        return f"Summary for {repo_name} with {len(file_paths)} files.", "test stub"


def _build_zip_bytes() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "sample-app/app/auth.py",
            "def verify_auth_token(token: str) -> bool:\n    return token.startswith('ok_')\n",
        )
        zf.writestr(
            "sample-app/app/db.py",
            "DATABASE_URL = 'sqlite:///local.db'\n# database setup\n",
        )
        zf.writestr(
            "sample-app/.env",
            "GEMINI_API_KEY=should_never_be_indexed\n",
        )
    return buf.getvalue()


def test_full_api_lifecycle_zip_files_insights_chat_delete(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path / "data"))
    get_settings.cache_clear()

    app = create_app(embedder=FakeEmbedder(), rag_service=FakeRAGService())
    client = TestClient(app)

    # 1. Health
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # 2. Reject invalid GitHub URL
    bad_gh = client.post("/api/repositories/github", json={"url": "http://localhost/foo/bar"})
    assert bad_gh.status_code == 400

    # 3. Upload ZIP
    zip_bytes = _build_zip_bytes()
    upload = client.post(
        "/api/repositories/upload",
        files={"file": ("sample-app.zip", zip_bytes, "application/zip")},
    )
    assert upload.status_code == 202
    repo_id = upload.json()["id"]

    # Wait briefly for background thread
    status_data = None
    for _ in range(40):
        resp = client.get(f"/api/repositories/{repo_id}/status")
        assert resp.status_code == 200
        status_data = resp.json()
        if status_data["status"] in {"ready", "failed"}:
            break
        time.sleep(0.05)

    assert status_data is not None
    assert status_data["status"] == "ready", status_data.get("error")
    assert status_data["file_count"] == 2
    assert status_data["chunk_count"] == 2

    # 4. Files list excludes .env
    files_resp = client.get(f"/api/repositories/{repo_id}/files")
    assert files_resp.status_code == 200
    paths = [f["path"] for f in files_resp.json()["files"]]
    assert paths == ["app/auth.py", "app/db.py"]

    # 5. File content and path traversal protection
    ok_file = client.get(f"/api/repositories/{repo_id}/file", params={"path": "app/auth.py"})
    assert ok_file.status_code == 200
    assert "verify_auth_token" in ok_file.json()["content"]

    evil_file = client.get(f"/api/repositories/{repo_id}/file", params={"path": "../../etc/passwd"})
    assert evil_file.status_code == 400

    # 6. Insights
    insights = client.get(f"/api/repositories/{repo_id}/insights")
    assert insights.status_code == 200
    assert insights.json()["file_count"] == 2
    assert "Summary for sample-app" in insights.json()["architecture_summary"]

    # 7. Grounded chat
    chat_resp = client.post(
        "/api/chat",
        json={"repository_id": repo_id, "question": "How does auth token verification work?"},
    )
    assert chat_resp.status_code == 200
    body = chat_resp.json()
    assert body["citations"][0]["path"] == "app/auth.py"
    assert "verify_auth_token" in body["retrieved_chunks"][0]["content"]

    # 8. Delete repository
    del_resp = client.delete(f"/api/repositories/{repo_id}")
    assert del_resp.status_code == 200
    assert client.get(f"/api/repositories/{repo_id}").status_code == 404

    get_settings.cache_clear()
