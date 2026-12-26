from types import SimpleNamespace
import numpy as np
import pytest

from app.core.exceptions import ExternalServiceError, ValidationError
from app.services.embedder import DOCUMENT_TASK_TYPE, QUERY_TASK_TYPE, EmbeddingService


class _FakeModels:
    def __init__(self, handler):
        self._handler = handler
        self.calls = []

    def embed_content(self, *, model, contents, config):
        self.calls.append((model, list(contents), config))
        return self._handler(model, contents, config)


class _FakeClient:
    def __init__(self, handler):
        self.models = _FakeModels(handler)


def _ok_handler(_model, contents, config):
    dim = config.output_dimensionality
    embeddings = []
    for idx, _ in enumerate(contents):
        vec = [float((idx + 1) if j == 0 else 1.0) for j in range(dim)]
        embeddings.append(SimpleNamespace(values=vec))
    return SimpleNamespace(embeddings=embeddings)


def test_embed_texts_and_query_use_correct_task_types_and_dimensions():
    client = _FakeClient(_ok_handler)
    sleeps = []
    svc = EmbeddingService(
        model_name="gemini-embedding-001",
        output_dimension=768,
        batch_size=2,
        batch_delay_seconds=0.1,
        client=client,
        sleep_fn=sleeps.append,
    )

    progress_events = []
    matrix = svc.embed_texts(
        ["chunk a", "chunk b", "chunk c"],
        progress_callback=lambda done, total: progress_events.append((done, total)),
    )
    assert matrix.shape == (3, 768)
    assert matrix.dtype == np.float32
    # Vectors must be L2-normalized for cosine inner product search
    assert np.allclose(np.linalg.norm(matrix, axis=1), 1.0, atol=1e-5)
    assert progress_events == [(2, 3), (3, 3)]
    assert len(client.models.calls) == 2
    assert sleeps == [0.1]
    assert client.models.calls[0][2].task_type == DOCUMENT_TASK_TYPE
    assert client.models.calls[0][2].output_dimensionality == 768

    query_vec = svc.embed_query("how does auth work?")
    assert query_vec.shape == (1, 768)
    assert client.models.calls[-1][2].task_type == QUERY_TASK_TYPE
    assert client.models.calls[-1][2].output_dimensionality == 768
    assert np.allclose(np.linalg.norm(query_vec, axis=1), 1.0, atol=1e-5)


def test_embed_retries_on_transient_rate_limit():
    state = {"count": 0}

    def flaky(model, contents, config):
        state["count"] += 1
        if state["count"] < 3:
            raise RuntimeError("429 Too Many Requests: retry in 2s")
        return _ok_handler(model, contents, config)

    sleeps = []
    svc = EmbeddingService(
        output_dimension=16,
        max_retries=3,
        retry_base_seconds=1.0,
        client=_FakeClient(flaky),
        sleep_fn=sleeps.append,
    )
    vecs = svc.embed_texts(["one"])
    assert vecs.shape == (1, 16)
    assert state["count"] == 3
    assert sleeps == [2.0, 2.0]


def test_embed_hard_quota_exhaustion_raises_429():
    def quota_err(_model, _contents, _config):
        raise RuntimeError("RESOURCE_EXHAUSTED: Quota exceeded for metric embed_content per day")

    svc = EmbeddingService(
        output_dimension=16,
        max_retries=3,
        client=_FakeClient(quota_err),
        sleep_fn=lambda _: None,
    )
    with pytest.raises(ExternalServiceError) as exc_info:
        svc.embed_texts(["hello"])
    assert exc_info.value.status_code == 429
    assert "quota" in exc_info.value.message.lower()


def test_embed_dimension_mismatch_raises():
    def wrong_dim(_model, contents, _config):
        return SimpleNamespace(embeddings=[SimpleNamespace(values=[0.1, 0.2, 0.3]) for _ in contents])

    svc = EmbeddingService(output_dimension=8, client=_FakeClient(wrong_dim))
    with pytest.raises(ExternalServiceError, match="dimension mismatch"):
        svc.embed_texts(["x"])


def test_missing_api_key_raises_validation_error():
    svc = EmbeddingService(api_key="", output_dimension=768)
    with pytest.raises(ValidationError, match="GEMINI_API_KEY"):
        svc.embed_query("test")
