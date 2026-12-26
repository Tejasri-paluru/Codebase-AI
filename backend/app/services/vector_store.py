from collections import OrderedDict
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np

from app.core.exceptions import ConflictError, NotFoundError, ValidationError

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

INDEX_SCHEMA_VERSION = 2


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

    @property
    def d(self) -> int:
        return int(self.matrix.shape[1]) if self.matrix.ndim == 2 else 0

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
    """Per-repository local FAISS IndexFlatIP store (with exact NumPy IP fallback) and bounded LRU cache."""

    def __init__(self, data_dir: Path, max_cache_size: int = 2):
        self.data_dir = data_dir
        self.repos_dir = data_dir / "repos"
        self.repos_dir.mkdir(parents=True, exist_ok=True)
        self.backend_name = "faiss" if _FAISS_AVAILABLE else "numpy-ip"
        self.max_cache_size = max(1, int(max_cache_size))
        self._cache: OrderedDict[str, tuple[Any, list[dict[str, Any]], dict[str, Any]]] = OrderedDict()

    def repo_dir(self, repo_id: str) -> Path:
        return self.repos_dir / repo_id

    def _faiss_index_path(self, repo_id: str) -> Path:
        return self.repo_dir(repo_id) / "index.faiss"

    def _numpy_index_path(self, repo_id: str) -> Path:
        return self.repo_dir(repo_id) / "vectors.npy"

    def _chunks_path(self, repo_id: str) -> Path:
        return self.repo_dir(repo_id) / "chunks.json"

    def _meta_path(self, repo_id: str) -> Path:
        return self.repo_dir(repo_id) / "index_meta.json"

    def _cache_put(
        self,
        repo_id: str,
        index: Any,
        chunks: list[dict[str, Any]],
        metadata: dict[str, Any],
    ) -> None:
        if repo_id in self._cache:
            self._cache.move_to_end(repo_id)
        self._cache[repo_id] = (index, chunks, metadata)
        while len(self._cache) > self.max_cache_size:
            evicted_id, _ = self._cache.popitem(last=False)
            logger.debug("Evicted cached vector index for repository %s", evicted_id)

    def get_index_metadata(self, repo_id: str) -> dict[str, Any] | None:
        meta_file = self._meta_path(repo_id)
        if not meta_file.exists():
            return None
        try:
            data = json.loads(meta_file.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else None
        except Exception as exc:
            logger.warning("Failed to read index_meta.json for %s: %s", repo_id, exc)
            return None

    def _validate_compatibility(
        self,
        repo_id: str,
        metadata: dict[str, Any],
        actual_dim: int,
        expected_model: str | None = None,
        expected_dimension: int | None = None,
    ) -> None:
        stored_model = str(metadata.get("embedding_model") or "legacy-unknown")
        stored_dim = int(metadata.get("dimension") or actual_dim)

        if actual_dim != stored_dim:
            raise ConflictError(
                f"Stored index for repository '{repo_id}' has inconsistent vector dimensions "
                f"(metadata={stored_dim}, index={actual_dim}). Delete and reindex this repository."
            )

        if expected_model and stored_model != expected_model:
            raise ConflictError(
                f"This repository index was built with '{stored_model}' (dimension {stored_dim}), "
                f"but the backend now uses '{expected_model}'"
                f"{f' (dimension {expected_dimension})' if expected_dimension else ''}. "
                "Delete and reindex this repository to continue."
            )

        if expected_dimension and actual_dim != int(expected_dimension):
            raise ConflictError(
                f"This repository index uses vector dimension {actual_dim}, "
                f"but the backend expects dimension {expected_dimension}. "
                "Delete and reindex this repository to continue."
            )

    def save_index(
        self,
        repo_id: str,
        embeddings: np.ndarray,
        chunks: list[dict[str, Any]],
        embedding_model: str = "gemini-embedding-001",
    ) -> dict[str, Any]:
        if len(chunks) == 0:
            raise ValidationError("Cannot build a vector index with zero code chunks.")

        normalized = _l2_normalize(embeddings)
        if normalized.shape[0] != len(chunks):
            raise ValidationError("Embedding count does not match chunk count.")

        dimension = int(normalized.shape[1])
        target_dir = self.repo_dir(repo_id)
        target_dir.mkdir(parents=True, exist_ok=True)

        # Persist portable exact matrix and chunk metadata
        np.save(str(self._numpy_index_path(repo_id)), normalized)
        self._chunks_path(repo_id).write_text(
            json.dumps(chunks, ensure_ascii=False),
            encoding="utf-8",
        )

        metadata: dict[str, Any] = {
            "schema_version": INDEX_SCHEMA_VERSION,
            "embedding_model": embedding_model,
            "dimension": dimension,
            "chunk_count": len(chunks),
            "vector_backend": self.backend_name,
        }
        self._meta_path(repo_id).write_text(
            json.dumps(metadata, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )

        if _FAISS_AVAILABLE:
            index = _faiss.IndexFlatIP(dimension)
            index.add(normalized)
            _faiss.write_index(index, str(self._faiss_index_path(repo_id)))
            self._cache_put(repo_id, index, chunks, metadata)
            logger.info(
                "Saved FAISS index for %s (%d vectors, dim=%d, model=%s)",
                repo_id,
                index.ntotal,
                dimension,
                embedding_model,
            )
        else:
            index = _NumpyIPIndex(normalized)
            self._cache_put(repo_id, index, chunks, metadata)
            logger.info(
                "Saved exact NumPy IP index for %s (%d vectors, dim=%d, model=%s)",
                repo_id,
                index.ntotal,
                dimension,
                embedding_model,
            )

        return metadata

    def load_index(
        self,
        repo_id: str,
        expected_model: str | None = None,
        expected_dimension: int | None = None,
    ) -> tuple[Any, list[dict[str, Any]]]:
        if repo_id in self._cache:
            index, chunks, metadata = self._cache[repo_id]
            self._cache.move_to_end(repo_id)
            actual_dim = int(getattr(index, "d", 0))
            self._validate_compatibility(
                repo_id,
                metadata,
                actual_dim,
                expected_model=expected_model,
                expected_dimension=expected_dimension,
            )
            return index, chunks

        meta_path = self._chunks_path(repo_id)
        if not meta_path.exists():
            raise NotFoundError(f"Vector index for repository '{repo_id}' was not found.")

        faiss_path = self._faiss_index_path(repo_id)
        numpy_path = self._numpy_index_path(repo_id)

        if _FAISS_AVAILABLE and faiss_path.exists():
            index = _faiss.read_index(str(faiss_path))
        elif numpy_path.exists():
            matrix = np.load(str(numpy_path))
            index = _NumpyIPIndex(matrix)
        else:
            raise NotFoundError(f"Vector index files for repository '{repo_id}' were not found.")

        actual_dim = int(getattr(index, "d", 0))
        stored_meta = self.get_index_metadata(repo_id)
        if stored_meta is None:
            # Legacy pre-migration index (e.g. old Sentence Transformers 384-dim index)
            stored_meta = {
                "schema_version": 1,
                "embedding_model": "legacy-unknown",
                "dimension": actual_dim,
                "chunk_count": int(getattr(index, "ntotal", 0)),
                "vector_backend": self.backend_name,
            }

        self._validate_compatibility(
            repo_id,
            stored_meta,
            actual_dim,
            expected_model=expected_model,
            expected_dimension=expected_dimension,
        )

        chunks = json.loads(meta_path.read_text(encoding="utf-8"))
        self._cache_put(repo_id, index, chunks, stored_meta)
        return index, chunks

    def search(
        self,
        repo_id: str,
        query_vector: np.ndarray,
        top_k: int = 8,
        expected_model: str | None = None,
        expected_dimension: int | None = None,
    ) -> list[dict[str, Any]]:
        index, chunks = self.load_index(
            repo_id,
            expected_model=expected_model,
            expected_dimension=expected_dimension,
        )
        if index.ntotal == 0 or not chunks:
            return []

        norm_query = _l2_normalize(query_vector)
        index_dim = int(getattr(index, "d", 0))
        if norm_query.shape[1] != index_dim:
            raise ConflictError(
                f"Query embedding dimension ({norm_query.shape[1]}) does not match "
                f"repository index dimension ({index_dim}). Delete and reindex this repository."
            )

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
