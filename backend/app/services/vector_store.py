import json
import logging
from pathlib import Path
from typing import Any

import numpy as np

from app.core.exceptions import NotFoundError, ValidationError

logger = logging.getLogger(__name__)

# Attempt to load FAISS CPU. On some locked-down Windows hosts, Application Control
# policies block unsigned _swigfaiss native binaries; in that case we fall back
# cleanly to mathematically identical exact NumPy cosine inner-product search.
try:
    import faiss as _faiss  # type: ignore

    _FAISS_AVAILABLE = True
    _FAISS_ERROR: str | None = None
except Exception as exc:
    _faiss = None
    _FAISS_AVAILABLE = False
    _FAISS_ERROR = str(exc)
    logger.warning(
        "FAISS native extension could not be loaded (%s). "
        "Falling back to exact L2-normalized NumPy inner-product search.",
        exc,
    )


def _l2_normalize(vectors: np.ndarray) -> np.ndarray:
    arr = np.asarray(vectors, dtype=np.float32)
    if arr.ndim == 1:
        arr = arr.reshape(1, -1)
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    return arr / norms


class _NumpyIPIndex:
    """Drop-in IndexFlatIP-compatible exact cosine inner-product index using NumPy."""

    def __init__(self, matrix: np.ndarray):
        self.matrix = np.asarray(matrix, dtype=np.float32)

    @property
    def ntotal(self) -> int:
        return int(self.matrix.shape[0])

    def search(self, query: np.ndarray, k: int) -> tuple[np.ndarray, np.ndarray]:
        q = np.asarray(query, dtype=np.float32)
        if q.ndim == 1:
            q = q.reshape(1, -1)
        scores = q @ self.matrix.T  # shape (nq, ntotal)
        actual_k = max(1, min(k, self.ntotal))
        order = np.argsort(-scores, axis=1)[:, :actual_k]
        top_scores = np.take_along_axis(scores, order, axis=1)
        return top_scores.astype(np.float32), order.astype(np.int64)


class VectorStore:
    """Per-repository local FAISS IndexFlatIP store (with exact NumPy IP fallback)."""

    def __init__(self, data_dir: Path):
        self.data_dir = data_dir
        self.repos_dir = data_dir / "repos"
        self.repos_dir.mkdir(parents=True, exist_ok=True)
        self.backend_name = "faiss" if _FAISS_AVAILABLE else "numpy-ip"
        self._cache: dict[str, tuple[Any, list[dict[str, Any]]]] = {}

    def repo_dir(self, repo_id: str) -> Path:
        return self.repos_dir / repo_id

    def _faiss_index_path(self, repo_id: str) -> Path:
        return self.repo_dir(repo_id) / "index.faiss"

    def _numpy_index_path(self, repo_id: str) -> Path:
        return self.repo_dir(repo_id) / "vectors.npy"

    def _chunks_path(self, repo_id: str) -> Path:
        return self.repo_dir(repo_id) / "chunks.json"

    def save_index(
        self,
        repo_id: str,
        embeddings: np.ndarray,
        chunks: list[dict[str, Any]],
    ) -> None:
        if len(chunks) == 0:
            raise ValidationError("Cannot build a vector index with zero code chunks.")

        normalized = _l2_normalize(embeddings)
        if normalized.shape[0] != len(chunks):
            raise ValidationError("Embedding count does not match chunk count.")

        target_dir = self.repo_dir(repo_id)
        target_dir.mkdir(parents=True, exist_ok=True)

        # Always persist vectors.npy as portable exact representation alongside FAISS
        np.save(str(self._numpy_index_path(repo_id)), normalized)
        self._chunks_path(repo_id).write_text(
            json.dumps(chunks, ensure_ascii=False),
            encoding="utf-8",
        )

        if _FAISS_AVAILABLE:
            dimension = normalized.shape[1]
            index = _faiss.IndexFlatIP(dimension)
            index.add(normalized)
            _faiss.write_index(index, str(self._faiss_index_path(repo_id)))
            self._cache[repo_id] = (index, chunks)
            logger.info(
                "Saved FAISS index for %s (%d vectors, dim=%d)",
                repo_id,
                index.ntotal,
                dimension,
            )
        else:
            index = _NumpyIPIndex(normalized)
            self._cache[repo_id] = (index, chunks)
            logger.info(
                "Saved exact NumPy IP index for %s (%d vectors, dim=%d)",
                repo_id,
                index.ntotal,
                normalized.shape[1],
            )

    def load_index(self, repo_id: str) -> tuple[Any, list[dict[str, Any]]]:
        if repo_id in self._cache:
            return self._cache[repo_id]

        meta_path = self._chunks_path(repo_id)
        if not meta_path.exists():
            raise NotFoundError(f"Vector index for repository '{repo_id}' was not found.")

        chunks = json.loads(meta_path.read_text(encoding="utf-8"))
        faiss_path = self._faiss_index_path(repo_id)
        numpy_path = self._numpy_index_path(repo_id)

        if _FAISS_AVAILABLE and faiss_path.exists():
            index = _faiss.read_index(str(faiss_path))
        elif numpy_path.exists():
            matrix = np.load(str(numpy_path))
            index = _NumpyIPIndex(matrix)
        else:
            raise NotFoundError(f"Vector index files for repository '{repo_id}' were not found.")

        self._cache[repo_id] = (index, chunks)
        return index, chunks

    def search(
        self,
        repo_id: str,
        query_vector: np.ndarray,
        top_k: int = 8,
    ) -> list[dict[str, Any]]:
        index, chunks = self.load_index(repo_id)
        if index.ntotal == 0 or not chunks:
            return []

        norm_query = _l2_normalize(query_vector)
        k = max(1, min(top_k, index.ntotal))
        scores, indices = index.search(norm_query, k)

        results: list[dict[str, Any]] = []
        for score, idx in zip(scores[0], indices[0]):
            if idx < 0 or idx >= len(chunks):
                continue
            chunk = chunks[int(idx)]
            results.append({**chunk, "score": round(float(score), 4)})
        return results

    def evict_cache(self, repo_id: str) -> None:
        self._cache.pop(repo_id, None)
