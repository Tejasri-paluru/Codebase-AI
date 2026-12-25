from app.services.chunker import build_embedding_text, chunk_source_text


def test_chunk_source_text_line_numbers_and_overlap():
    lines = [f"line_{i} = {i}" for i in range(1, 201)]
    content = "\n".join(lines)

    chunks = chunk_source_text("src/sample.py", "python", content, chunk_lines=80, overlap_lines=20)
    assert len(chunks) == 3

    assert chunks[0]["start_line"] == 1
    assert chunks[0]["end_line"] == 80
    assert chunks[0]["content"].startswith("line_1 = 1")
    assert chunks[0]["content"].endswith("line_80 = 80")

    assert chunks[1]["start_line"] == 61
    assert chunks[1]["end_line"] == 140
    assert chunks[1]["content"].startswith("line_61 = 61")

    assert chunks[2]["start_line"] == 121
    assert chunks[2]["end_line"] == 200
    assert chunks[2]["content"].endswith("line_200 = 200")


def test_chunk_source_text_small_file_and_empty():
    assert chunk_source_text("empty.py", "python", "") == []
    assert chunk_source_text("ws.py", "python", "   \n\n  ") == []

    small = chunk_source_text("tiny.py", "python", "def ok():\n    return True\n")
    assert len(small) == 1
    assert small[0]["start_line"] == 1
    assert small[0]["end_line"] == 2


def test_build_embedding_text_includes_metadata():
    chunk = {
        "path": "app/auth.py",
        "language": "python",
        "start_line": 10,
        "end_line": 25,
        "content": "def verify_token(token): pass",
    }
    text = build_embedding_text(chunk)
    assert "app/auth.py" in text
    assert "lines 10-25" in text
    assert "verify_token" in text
