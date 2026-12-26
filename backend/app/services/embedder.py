import logging
import random
import re
import time
from typing import Any, Callable

import numpy as np
from google import genai
from google.genai import types

from app.core.exceptions import ExternalServiceError, ValidationError

logger = logging.getLogger(__name__)

DOCUMENT_TASK_TYPE = "RETRIEVAL_DOCUMENT"
QUERY_TASK_TYPE = "RETRIEVAL_QUERY"

_HARD_QUOTA_MARKERS = (
    "quota exceeded",
    "exceeded your current quota",
    "daily limit",
    "billing",
    "free tier quota",
    "per day",
)

_RETRYABLE_MARKERS = (
    "429",
    "500",
    "502",
    "503",
    "504",
    "rate limit",
    "too many requests",
    "resource_exhausted",
    "unavailable",
    "deadline_exceeded",
    "timeout",
    "timed out",
    "temporarily",
)


def _l2_normalize(vectors: np.ndarray) -> np.ndarray:
    arr = np.asarray(vectors, dtype=np.float32)
    if arr.ndim == 1:
        arr = arr.reshape(1, -1)
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    return arr / norms


def _parse_retry_after_seconds(message: str) -> float | None:
    match = re.search(r"retry(?:\s+in|\s+after)?\s+([0-9]+(?:\.[0-9]+)?)s", message, re.IGNORECASE)
    if match:
        try:
            return min(60.0, max(0.5, float(match.group(1))))
        except ValueError:
            return None
    return None


def _is_hard_quota_error(message: str) -> bool:
    low = message.lower()
    return any(marker in low for marker in _HARD_QUOTA_MARKERS)


def _is_retryable_error(message: str) -> bool:
    low = message.lower()
    return any(marker in low for marker in _RETRYABLE_MARKERS)


class EmbeddingService:
    """Lightweight embedding client backed by Google's Gemini Embedding API."""

    def __init__(
        self,
        api_key: str = "",
        model_name: str = "gemini-embedding-001",
        output_dimension: int = 768,
        batch_size: int = 16,
        max_retries: int = 4,
        retry_base_seconds: float = 1.5,
        batch_delay_seconds: float = 0.2,
        timeout_ms: int = 30000,
        client: Any | None = None,
        sleep_fn: Callable[[float], None] = time.sleep,
    ):
        self.api_key = (api_key or "").strip()
        self.model_name = (model_name or "gemini-embedding-001").strip()
        self.output_dimension = max(1, int(output_dimension))
        self.batch_size = max(1, min(100, int(batch_size)))
        self.max_retries = max(0, int(max_retries))
        self.retry_base_seconds = max(0.1, float(retry_base_seconds))
        self.batch_delay_seconds = max(0.0, float(batch_delay_seconds))
        self.timeout_ms = max(5000, int(timeout_ms))
        self._client = client
        self._sleep = sleep_fn

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self.api_key or self.api_key == "your_gemini_api_key_here":
            raise ValidationError(
                "GEMINI_API_KEY is not configured. Set a valid key in your backend environment "
                "to generate semantic embeddings with gemini-embedding-001."
            )
        self._client = genai.Client(
            api_key=self.api_key,
            http_options=types.HttpOptions(timeout=self.timeout_ms),
        )
        return self._client

    def _embed_batch_with_retry(self, texts: list[str], task_type: str) -> np.ndarray:
        client = self._get_client()
        config = types.EmbedContentConfig(
            task_type=task_type,
            output_dimensionality=self.output_dimension,
        )

        last_exc: Exception | None = None
        for attempt in range(self.max_retries + 1):
            try:
                response = client.models.embed_content(
                    model=self.model_name,
                    contents=texts,
                    config=config,
                )
                embeddings = getattr(response, "embeddings", None) or []
                if len(embeddings) != len(texts):
                    raise ExternalServiceError(
                        f"Embedding API returned {len(embeddings)} vectors for {len(texts)} inputs."
                    )

                rows: list[list[float]] = []
                for emb in embeddings:
                    values = getattr(emb, "values", None)
                    if not values:
                        raise ExternalServiceError(
                            "Embedding API returned an empty embedding vector."
                        )
                    if len(values) != self.output_dimension:
                        raise ExternalServiceError(
                            f"Embedding dimension mismatch: expected {self.output_dimension}, "
                            f"received {len(values)} from '{self.model_name}'."
                        )
                    rows.append(values)

                return _l2_normalize(np.asarray(rows, dtype=np.float32))
            except ExternalServiceError:
                raise
            except ValidationError:
                raise
            except Exception as exc:
                last_exc = exc
                err_msg = str(exc)
                if _is_hard_quota_error(err_msg):
                    logger.warning(
                        "Gemini embedding quota exhausted on model '%s': %s",
                        self.model_name,
                        err_msg[:200],
                    )
                    raise ExternalServiceError(
                        "Gemini embedding quota has been exceeded. Wait for your quota window to reset "
                        "or try indexing a smaller repository.",
                        status_code=429,
                    ) from exc

                if attempt < self.max_retries and _is_retryable_error(err_msg):
                    retry_after = _parse_retry_after_seconds(err_msg)
                    delay = retry_after if retry_after is not None else (
                        self.retry_base_seconds * (2 ** attempt) + random.uniform(0.0, 0.35)
                    )
                    delay = min(30.0, delay)
                    logger.warning(
                        "Transient Gemini embedding error (attempt %d/%d), retrying in %.1fs: %s",
                        attempt + 1,
                        self.max_retries + 1,
                        delay,
                        err_msg[:180],
                    )
                    self._sleep(delay)
                    continue

                if _is_retryable_error(err_msg):
                    raise ExternalServiceError(
                        "Gemini embedding API is temporarily rate limited or unavailable. "
                        "Wait a moment and retry indexing.",
                        status_code=429 if "429" in err_msg or "rate" in err_msg.lower() else 502,
                    ) from exc

                logger.exception("Gemini embedding request failed for model '%s'", self.model_name)
                raise ExternalServiceError(
                    f"Gemini embedding request failed using '{self.model_name}'."
                ) from exc

        raise ExternalServiceError(
            f"Gemini embedding request failed after retries ({last_exc})."
        )

    def embed_texts(
        self,
        texts: list[str],
        batch_size: int | None = None,
        task_type: str = DOCUMENT_TASK_TYPE,
        progress_callback: Callable[[int, int], None] | None = None,
    ) -> np.ndarray:
        if not texts:
            return np.empty((0, self.output_dimension), dtype=np.float32)

        effective_batch = max(1, min(100, int(batch_size or self.batch_size)))
        total = len(texts)
        result_matrix = np.empty((total, self.output_dimension), dtype=np.float32)

        for start in range(0, total, effective_batch):
            end = min(total, start + effective_batch)
            batch_vectors = self._embed_batch_with_retry(texts[start:end], task_type=task_type)
            result_matrix[start:end] = batch_vectors

            if progress_callback is not None:
                progress_callback(end, total)

            if end < total and self.batch_delay_seconds > 0:
                self._sleep(self.batch_delay_seconds)

        return result_matrix

    def embed_query(self, query: str) -> np.ndarray:
        return self._embed_batch_with_retry([query], task_type=QUERY_TASK_TYPE)
