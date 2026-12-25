from pathlib import Path
import numpy as np

from app.services.vector_store import VectorStore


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

    store.save_index("repo1", vectors, chunks)
    store.evict_cache("repo1")

    query = np.array([[0.0, 5.0, 0.1, 0.0]], dtype=np.float32)
    hits = store.search("repo1", query, top_k=2)

    assert len(hits) == 2
    assert hits[0]["path"] == "db.py"
    assert hits[0]["score"] > 0.99
    assert hits[1]["path"] == "ui.tsx"
