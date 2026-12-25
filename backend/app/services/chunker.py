from typing import Any


def chunk_source_text(
    rel_path: str,
    language: str,
    content: str,
    chunk_lines: int = 80,
    overlap_lines: int = 20,
) -> list[dict[str, Any]]:
    """Split source text into overlapping line windows with accurate 1-indexed bounds."""
    if not content:
        return []

    lines = content.splitlines()
    if not lines:
        return []

    window = max(10, chunk_lines)
    overlap = max(0, min(overlap_lines, window - 1))
    step = max(1, window - overlap)

    chunks: list[dict[str, Any]] = []
    total_lines = len(lines)

    for start_idx in range(0, total_lines, step):
        end_idx = min(total_lines, start_idx + window)
        slice_lines = lines[start_idx:end_idx]
        text = "\n".join(slice_lines)

        # Skip whitespace-only windows
        if text.strip():
            chunks.append(
                {
                    "path": rel_path,
                    "language": language,
                    "start_line": start_idx + 1,
                    "end_line": end_idx,
                    "content": text,
                }
            )

        if end_idx >= total_lines:
            break

    return chunks


def build_embedding_text(chunk: dict[str, Any]) -> str:
    """Format chunk metadata + content so semantic search matches file paths and symbols."""
    return (
        f"File: {chunk['path']} (language: {chunk['language']}, "
        f"lines {chunk['start_line']}-{chunk['end_line']})\n"
        f"{chunk['content']}"
    )
