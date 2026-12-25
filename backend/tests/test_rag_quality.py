from app.core.config import Settings
from app.services.rag import RAGService, sanitize_answer_text


def _make_service() -> RAGService:
    return RAGService(settings=Settings(gemini_api_key=""))


def test_rerank_boosts_explicit_filename_and_tests():
    service = _make_service()
    candidates = [
        {
            "path": "readme.md",
            "language": "markdown",
            "start_line": 1,
            "end_line": 20,
            "score": 0.42,
            "content": "How to install and use the package",
        },
        {
            "path": "index.js",
            "language": "javascript",
            "start_line": 1,
            "end_line": 41,
            "score": 0.30,
            "content": "export default function isPlainObject(value) { return true; }",
        },
        {
            "path": "test.js",
            "language": "javascript",
            "start_line": 1,
            "end_line": 60,
            "score": 0.25,
            "content": "test('main', t => { t.true(isPlainObject({})); });",
        },
        {
            "path": ".github/workflows/main.yml",
            "language": "yaml",
            "start_line": 1,
            "end_line": 21,
            "score": 0.08,
            "content": "name: CI\non: push\n",
        },
    ]

    impl_ranked = service.rerank_and_select_chunks(
        "Explain the main implementation in index.js.",
        candidates,
        max_chunks=4,
    )
    assert impl_ranked[0]["path"] == "index.js"
    # Irrelevant CI workflow should be filtered out
    assert all(c["path"] != ".github/workflows/main.yml" for c in impl_ranked)

    test_ranked = service.rerank_and_select_chunks(
        "Which tests verify its behaviour?",
        candidates,
        max_chunks=4,
    )
    assert test_ranked[0]["path"] == "test.js"

    overview_ranked = service.rerank_and_select_chunks(
        "What is the purpose of this repository?",
        candidates,
        max_chunks=4,
    )
    assert overview_ranked[0]["path"] == "readme.md"


def test_evaluate_context_sufficiency_avoids_false_positives():
    service = _make_service()
    chunks = [
        {
            "path": "index.js",
            "language": "javascript",
            "start_line": 1,
            "end_line": 41,
            "score": 0.28,
            "content": "export default function isPlainObject(value) {}",
        }
    ]
    rich_answer = (
        "The function `isPlainObject` in `index.js` (lines 1–41) checks whether a value is a plain object. "
        "It first rejects non-objects and null values, then inspects the prototype chain. "
        "This snippet does not include the package build configuration, which is not enough context for bundling details."
    )
    assert service.evaluate_context_sufficiency(rich_answer, "Explain index.js", chunks) is False

    refusal = "Insufficient context in the retrieved snippets: no database configuration exists."
    assert service.evaluate_context_sufficiency(refusal, "How is Postgres configured?", chunks) is True

    # Low similarity with zero lexical overlap flags insufficient
    unrelated_chunks = [
        {
            "path": "index.js",
            "language": "javascript",
            "start_line": 1,
            "end_line": 20,
            "score": 0.05,
            "content": "export default function isPlainObject(value) {}",
        }
    ]
    assert (
        service.evaluate_context_sufficiency(
            "Unable to find Kubernetes Helm charts.",
            "Where are the kubernetes helm charts deployed?",
            unrelated_chunks,
        )
        is True
    )


def test_select_citations_prefers_referenced_files_and_preserves_bounds():
    service = _make_service()
    chunks = [
        {"path": "index.js", "language": "javascript", "start_line": 1, "end_line": 41, "score": 0.45, "content": "..."},
        {"path": "test.js", "language": "javascript", "start_line": 1, "end_line": 80, "score": 0.35, "content": "..."},
        {"path": "package.json", "language": "json", "start_line": 1, "end_line": 43, "score": 0.31, "content": "..."},
    ]
    answer = "The core check lives in `index.js` (lines 1–41)."
    selected = service.select_citations(answer, chunks)
    assert len(selected) == 1
    assert selected[0]["path"] == "index.js"
    assert selected[0]["start_line"] == 1
    assert selected[0]["end_line"] == 41


def test_sanitize_answer_text_preserves_fenced_code_blocks():
    raw = (
        "Here is the summary (score: 0.482). <svg><text>bad</text></svg>\n\n"
        "```html\n<svg viewBox=\"0 0 10 10\"></svg>\n```\n"
    )
    cleaned = sanitize_answer_text(raw)
    assert "score: 0.482" not in cleaned
    assert "<text>bad</text>" not in cleaned
    assert '<svg viewBox="0 0 10 10"></svg>' in cleaned
