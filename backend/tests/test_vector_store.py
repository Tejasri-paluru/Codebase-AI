import json
from pathlib import Path
import numpy as np
import pytest

from app.core.exceptions import ConflictError
from app.services.vector_store import VectorStore, _NumpyIPIndex


def test_vector_store_save_reload_and_cosine_search(tmp_path: Path):
    store = VectorStore(data_dir=tmp_path)
    chunks = [
        {"path": "auth.py", "language": "python", "start_line": 1, "end_line": 10, "content": "auth"},
        {"path": "db.py", "language": "python", "start_line": 1, "end_line": 10, "content": "database"},
        {"path": "ui.tsx", "language": "tsx", "start_line": 1, "end_line": 10, "content": "component"},
    ]
    vectors = np.array(
        [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0],
        ],
        dtype=np.float32,
    )

    meta = store.save_index("repo1", vectors, chunks, embedding_model="gemini-embedding-001")
    assert meta["embedding_model"] == "gemini-embedding-001"
    assert meta["dimension"] == 4
    store.evict_cache("repo1")

    query = np.array([[0.0, 5.0, 0.1, 0.0]], dtype=np.float32)
    hits = store.search(
        "repo1",
        query,
        top_k=2,
        expected_model="gemini-embedding-001",
        expected_dimension=4,
    )

    assert len(hits) == 2
    assert hits[0]["path"] == "db.py"
    assert hits[0]["score"] > 0.99
    assert hits[1]["path"] == "ui.tsx"


def test_numpy_ip_index_fallback_matches_cosine_order():
    matrix = np.array([[1.0, 0.0], [0.0, 1.0]], dtype=np.float32)
    idx = _NumpyIPIndex(matrix)
    assert idx.ntotal == 2
    assert idx.d == 2
    scores, order = idx.search(np.array([[0.1, 0.99]], dtype=np.float32), k=2)
    assert list(order[0]) == [1, 0]
    assert scores[0][0] > scores[0][1]


def test_incompatible_model_and_dimension_detected(tmp_path: Path):
    store = VectorStore(data_dir=tmp_path)
    chunks = [{"path": "a.py", "language": "python", "start_line": 1, "end_line": 3, "content": "x"}]
    old_vecs = np.ones((1, 384), dtype=np.float32)
    store.save_index("old_repo", old_vecs, chunks, embedding_model="all-MiniLM-L6-v2")
    store.evict_cache("old_repo")

    with pytest.raises(ConflictError, match="all-MiniLM-L6-v2"):
        store.load_index(
            "old_repo",
            expected_model="gemini-embedding-001",
            expected_dimension=768,
        )

    # Simulate legacy pre-migration index without index_meta.json
    (store.repo_dir("old_repo") / "index_meta.json").unlink()
    with pytest.raises(ConflictError, match="legacy-unknown"):
        store.load_index(
            "old_repo",
            expected_model="gemini-embedding-001",
            expected_dimension=768,
        )

    # Dimension mismatch on search even if metadata checks were bypassed
    with pytest.raises(ConflictError, match="dimension"):
        store.search("old_repo", np.ones((1, 768), dtype=np.float32))


def test_vector_store_lru_cache_is_bounded(tmp_path: Path):
    store = VectorStore(data_dir=tmp_path, max_cache_size=2)
    chunk = [{"path": "a.py", "language": "python", "start_line": 1, "end_line": 2, "content": "a"}]
    vec = np.array([[1.0, 0.0]], dtype=np.float32)

    store.save_index("r1", vec, chunk, embedding_model="gemini-embedding-001")
    store.save_index("r2", vec, chunk, embedding_model="gemini-embedding-001")
    store.save_index("r3", vec, chunk, embedding_model="gemini-embedding-001")

    assert list(store._cache.keys()) == ["r2", "r3"]
    # Touch r2 so r3 becomes LRU when r1 reloads
    store.load_index("r2")
    store.load_index("r1")
    assert set(store._cache.keys()) == {"r2", "r1"}
    assert json.loads((store.repo_dir("r1") / "index_meta.json").read_text())["dimension"] == 2
