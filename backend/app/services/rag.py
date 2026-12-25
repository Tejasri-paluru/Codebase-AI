import logging
import re
from pathlib import Path
from typing import Any

from google import genai
from google.genai import types

from app.core.config import Settings
from app.core.exceptions import ExternalServiceError, ValidationError

logger = logging.getLogger(__name__)

SYSTEM_INSTRUCTION = """You are Codebase AI, a grounded technical code assistant.
Follow these rules strictly:
1. Answer ONLY using facts directly supported by the retrieved repository snippets provided in the prompt.
2. Never invent files, functions, classes, endpoints, configuration keys, line numbers, or behaviors that do not appear in the retrieved context.
3. Reference exact relative file paths and line ranges (for example `index.js` lines 1–41) whenever explaining code. Do not print similarity scores.
4. Use clean, well-structured Markdown with short headings, concise bullet points, and fenced code blocks with language identifiers where helpful. Never output raw HTML or SVG markup.
5. Only begin your answer with "Insufficient context in the retrieved snippets:" when the retrieved snippets genuinely do not contain enough evidence to answer the user's question. If the snippets answer the question, answer directly and do not add boilerplate insufficiency warnings.
"""

INSUFFICIENT_PREFIX = "insufficient context in the retrieved snippets:"

SHORT_REFUSAL_MARKERS = (
    "insufficient context",
    "not enough context",
    "cannot be determined from the retrieved",
    "no retrieved snippets",
)

STOP_WORDS = {
    "the", "and", "for", "that", "this", "with", "from", "what", "when", "where",
    "which", "how", "why", "does", "are", "was", "were", "can", "could", "would",
    "should", "about", "into", "your", "have", "has", "had", "not", "but", "all",
    "any", "its", "their", "them", "they", "explain", "show", "tell", "describe",
    "main", "code", "file", "files", "line", "lines",
}

TEST_INTENT_WORDS = {"test", "tests", "testing", "verify", "verifies", "behavior", "behaviour", "spec", "assert", "assertions", "coverage"}
OVERVIEW_INTENT_WORDS = {"purpose", "overview", "summary", "about", "repository", "repo", "project", "architecture"}


def _tokenize(text: str) -> set[str]:
    return {
        tok
        for tok in re.findall(r"[a-zA-Z0-9_.-]+", text.lower())
        if len(tok) >= 2 and tok not in STOP_WORDS
    }


def _extract_filename_mentions(question: str) -> set[str]:
    """Extract explicit filename or path references mentioned in a question."""
    matches = re.findall(
        r"\b([a-zA-Z0-9_./-]+\.(?:py|js|mjs|cjs|jsx|ts|tsx|java|html|css|json|xml|sql|md|ya?ml|properties|c|h|cpp|hpp|cs|go|php))\b",
        question.lower(),
    )
    return {m.strip("./") for m in matches}


def sanitize_answer_text(text: str) -> str:
    """Strip stray raw SVG tags or echoed similarity scores outside fenced code blocks."""
    if not text:
        return ""
    segments = re.split(r"(```[\s\S]*?```)", text)
    cleaned: list[str] = []
    for idx, seg in enumerate(segments):
        # Preserve fenced code blocks verbatim
        if idx % 2 == 1:
            cleaned.append(seg)
            continue
        out = re.sub(r"<svg[\s\S]*?</svg>", "", seg, flags=re.IGNORECASE)
        out = re.sub(r"\s*\(\s*(?:cosine\s+)?score\s*[:=]\s*0?\.\d+\s*\)", "", out, flags=re.IGNORECASE)
        out = re.sub(r",\s*(?:cosine\s+)?score\s*[:=]\s*0?\.\d+", "", out, flags=re.IGNORECASE)
        cleaned.append(out)
    return "".join(cleaned).strip()


class RAGService:
    """Grounded Q&A and architecture summary generator using the official google-genai SDK."""

    def __init__(self, settings: Settings):
        self.settings = settings

    def _create_client(self) -> genai.Client:
        if not self.settings.gemini_configured:
            raise ValidationError(
                "GEMINI_API_KEY is not configured. Add a valid key to backend/.env and restart the backend server."
            )
        return genai.Client(
            api_key=self.settings.gemini_api_key.strip(),
            http_options=types.HttpOptions(timeout=35000),
        )

    def rerank_and_select_chunks(
        self,
        question: str,
        chunks: list[dict[str, Any]],
        max_chunks: int = 6,
    ) -> list[dict[str, Any]]:
        """Combine dense cosine similarity with filename/intent lexical signals."""
        if not chunks:
            return []

        q_lower = question.lower()
        q_tokens = _tokenize(question)
        mentioned_files = _extract_filename_mentions(question)
        asks_tests = bool(q_tokens & TEST_INTENT_WORDS)
        asks_overview = bool(q_tokens & OVERVIEW_INTENT_WORDS) or (
            "what does" in q_lower and ("repo" in q_lower or "project" in q_lower or "this" in q_lower)
        )

        # Deduplicate exact windows keeping highest dense score
        deduped: dict[tuple[str, int, int], dict[str, Any]] = {}
        for chunk in chunks:
            key = (chunk["path"], int(chunk["start_line"]), int(chunk["end_line"]))
            prev = deduped.get(key)
            if prev is None or chunk.get("score", 0.0) > prev.get("score", 0.0):
                deduped[key] = chunk

        scored: list[tuple[float, bool, dict[str, Any]]] = []
        for chunk in deduped.values():
            path_lower = chunk["path"].lower()
            basename = Path(path_lower).name
            stem = Path(path_lower).stem
            content_lower = (chunk.get("content") or "").lower()
            dense_score = float(chunk.get("score", 0.0))

            boost = 0.0
            lexical_hit = False

            # Explicit file/path mention in user question
            if path_lower in q_lower or basename in q_lower or basename in mentioned_files or path_lower in mentioned_files:
                boost += 0.38
                lexical_hit = True
            elif any(m == basename or path_lower.endswith("/" + m) for m in mentioned_files):
                boost += 0.38
                lexical_hit = True

            # Test-intent boost
            if asks_tests and ("test" in basename or "spec" in basename or "/tests/" in path_lower or "__tests__" in path_lower):
                boost += 0.24
                lexical_hit = True

            # Overview / purpose boost for README and package manifest
            if asks_overview and (basename.startswith("readme") or basename in {"package.json", "pyproject.toml"}):
                boost += 0.24
                lexical_hit = True

            # Mild lexical overlap boost
            if q_tokens:
                chunk_tokens = _tokenize(f"{path_lower} {stem} {content_lower[:2000]}")
                overlap = len(q_tokens & chunk_tokens)
                if overlap > 0:
                    lexical_hit = True
                    boost += min(0.14, (overlap / max(1, len(q_tokens))) * 0.14)

            combined = dense_score + boost
            scored.append((combined, lexical_hit, chunk))

        scored.sort(key=lambda item: item[0], reverse=True)
        top_combined = scored[0][0]

        selected: list[dict[str, Any]] = []
        for combined, lexical_hit, chunk in scored:
            if len(selected) >= max_chunks:
                break
            # Always keep top 3; after that only keep reasonably close or lexically relevant chunks
            if len(selected) >= 3 and not lexical_hit and combined < max(0.24, top_combined - 0.28):
                continue
            selected.append(chunk)

        return selected

    def select_citations(
        self,
        answer_text: str,
        chunks: list[dict[str, Any]],
        max_citations: int = 5,
    ) -> list[dict[str, Any]]:
        """Return grounded, deduplicated citations actually referenced by the answer."""
        if not chunks:
            return []

        answer_lower = (answer_text or "").lower()
        name_counts: dict[str, int] = {}
        for c in chunks:
            bn = Path(c["path"].lower()).name
            name_counts[bn] = name_counts.get(bn, 0) + 1

        referenced: list[dict[str, Any]] = []
        seen: set[tuple[str, int, int]] = set()

        for chunk in chunks:
            path_lower = chunk["path"].lower()
            basename = Path(path_lower).name
            # Match full path always, or basename when unique among candidates
            is_mentioned = path_lower in answer_lower or (
                name_counts.get(basename, 0) == 1
                and re.search(rf"(?<![a-zA-Z0-9_/.-]){re.escape(basename)}(?![a-zA-Z0-9_.-])", answer_lower) is not None
            )
            key = (chunk["path"], int(chunk["start_line"]), int(chunk["end_line"]))
            if is_mentioned and key not in seen:
                referenced.append(chunk)
                seen.add(key)

        if referenced:
            return referenced[:max_citations]

        # Fallback: include top relevant chunks (prefer positive similarity)
        fallback: list[dict[str, Any]] = []
        for chunk in chunks:
            key = (chunk["path"], int(chunk["start_line"]), int(chunk["end_line"]))
            if key in seen:
                continue
            if len(fallback) == 0 or chunk.get("score", 0.0) >= 0.25:
                fallback.append(chunk)
                seen.add(key)
            if len(fallback) >= min(3, max_citations):
                break
        return fallback

    def evaluate_context_sufficiency(
        self,
        answer_text: str,
        question: str,
        chunks: list[dict[str, Any]],
    ) -> bool:
        """Return True only when retrieved evidence is genuinely insufficient."""
        if not chunks:
            return True

        normalized = (answer_text or "").strip().lower()
        if normalized.startswith(INSUFFICIENT_PREFIX):
            return True

        # Only treat short opening-refusal answers as insufficient (avoid flagging solid answers with minor caveats)
        words = normalized.split()
        opening = " ".join(words[:18])
        if len(words) <= 45 and any(marker in opening for marker in SHORT_REFUSAL_MARKERS):
            return True

        best_score = max(float(c.get("score", 0.0)) for c in chunks)
        q_tokens = _tokenize(question)
        mentioned_files = _extract_filename_mentions(question)

        has_file_match = any(
            c["path"].lower() in mentioned_files
            or Path(c["path"].lower()).name in mentioned_files
            for c in chunks
        )
        has_token_match = False
        if q_tokens:
            for c in chunks:
                c_tokens = _tokenize(f"{c['path']} {(c.get('content') or '')[:1500]}")
                if len(q_tokens & c_tokens) >= 1:
                    has_token_match = True
                    break

        if best_score < 0.16 and not has_file_match and not has_token_match:
            return True

        return False

    def _format_context(self, chunks: list[dict[str, Any]]) -> str:
        sections: list[str] = []
        used = 0
        limit = self.settings.max_context_chars

        for idx, chunk in enumerate(chunks, start=1):
            header = (
                f"### Snippet {idx}: {chunk['path']} "
                f"(lines {chunk['start_line']}–{chunk['end_line']}, "
                f"language: {chunk['language']})\n"
            )
            block = f"{header}```{chunk['language']}\n{chunk['content']}\n```\n"
            if used + len(block) > limit and sections:
                break
            sections.append(block)
            used += len(block)

        return "\n".join(sections)

    def _generate_with_fallback(
        self,
        prompt: str,
        temperature: float = 0.2,
    ) -> tuple[str, str]:
        """Call the configured Gemini model with one fallback retry on transient 503/504/timeout."""
        client = self._create_client()
        primary_model = self.settings.gemini_model.strip() or "gemini-3.8-flash"
        candidate_models = [primary_model]
        if primary_model != "gemini-3.5-flash-lite":
            candidate_models.append("gemini-3.5-flash-lite")

        last_exc: Exception | None = None
        for idx, candidate in enumerate(candidate_models):
            try:
                response = client.models.generate_content(
                    model=candidate,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=SYSTEM_INSTRUCTION,
                        temperature=temperature,
                    ),
                )
                text = sanitize_answer_text((response.text or "").strip())
                if not text:
                    raise ExternalServiceError("Gemini returned an empty response.")
                return text, candidate
            except ExternalServiceError:
                raise
            except Exception as exc:
                last_exc = exc
                err_text = str(exc).upper()
                is_transient = (
                    "503" in err_text
                    or "504" in err_text
                    or "UNAVAILABLE" in err_text
                    or "DEADLINE_EXCEEDED" in err_text
                    or "TIMEOUT" in err_text
                    or "TIMED OUT" in err_text
                )
                if idx + 1 < len(candidate_models) and is_transient:
                    logger.warning(
                        "Primary Gemini model '%s' hit transient error (%s); retrying with '%s'.",
                        candidate,
                        exc,
                        candidate_models[idx + 1],
                    )
                    continue
                logger.exception("Gemini generation failed for model %s", candidate)
                raise ExternalServiceError(
                    f"Gemini API request failed using model '{candidate}': {exc}"
                ) from exc

        raise ExternalServiceError(
            f"Gemini returned an empty response{f': {last_exc}' if last_exc else '.'}"
        )

    def answer_question(
        self,
        repo_name: str,
        question: str,
        chunks: list[dict[str, Any]],
        history: list[dict[str, str]] | None = None,
    ) -> tuple[str, bool, str]:
        """Return (answer_markdown, insufficient_context, model_used)."""
        if not chunks:
            return (
                "Insufficient context in the retrieved snippets: no matching code chunks were found for this question in the local index.",
                True,
                self.settings.gemini_model,
            )

        context_text = self._format_context(chunks)
        history_block = ""
        if history:
            recent = history[-6:]
            lines = []
            for turn in recent:
                role = "User" if turn.get("role") == "user" else "Assistant"
                lines.append(f"{role}: {turn.get('content', '')[:800]}")
            history_block = "Recent conversation:\n" + "\n".join(lines) + "\n\n"

        user_prompt = (
            f"Repository: {repo_name}\n\n"
            f"{history_block}"
            f"Retrieved source snippets:\n{context_text}\n\n"
            f"Question: {question}\n\n"
            "Provide a clear, accurate technical answer grounded strictly in the snippets above. "
            "Cite exact file paths and line ranges (for example `index.js` lines 1–41), "
            "use clean Markdown headings and bullet points, and avoid mentioning similarity scores."
        )

        answer_text, model = self._generate_with_fallback(user_prompt, temperature=0.2)
        insufficient = self.evaluate_context_sufficiency(answer_text, question, chunks)
        return answer_text, insufficient, model

    def generate_architecture_summary(
        self,
        repo_name: str,
        file_paths: list[str],
        languages: list[dict[str, Any]],
        sample_chunks: list[dict[str, Any]],
    ) -> tuple[str, str]:
        """Generate an architecture overview via Gemini, falling back to deterministic stats if unconfigured."""
        lang_lines = ", ".join(
            f"{item['language']} ({item['file_count']} files, {item['percentage']}%)"
            for item in languages[:8]
        )
        deterministic = (
            f"**{repo_name}** contains {len(file_paths)} indexed source files across "
            f"{len(languages)} languages: {lang_lines or 'none detected'}.\n\n"
            "Configure `GEMINI_API_KEY` inside your backend environment (`backend/.env` locally or your host dashboard) "
            "and click **Refresh summary** to generate an AI architectural walkthrough from retrieved entry point snippets."
        )

        if not self.settings.gemini_configured:
            return deterministic, "static analysis"

        tree_preview = "\n".join(file_paths[:80])
        context_text = self._format_context(sample_chunks[:6])
        prompt = (
            f"Repository: {repo_name}\n"
            f"Languages: {lang_lines}\n\n"
            f"Indexed file paths (first {min(80, len(file_paths))} of {len(file_paths)}):\n{tree_preview}\n\n"
            f"Representative code snippets:\n{context_text}\n\n"
            "Write a concise, grounded architecture summary (3 to 5 short bullet points) covering:\n"
            "- Primary stack and entry points visible in the files\n"
            "- Major directories and responsibilities\n"
            "- Notable configuration or API layers actually observed\n"
            "Do not invent components that do not appear in the paths or snippets."
        )

        try:
            text, model = self._generate_with_fallback(prompt, temperature=0.2)
            return text, f"gemini ({model})"
        except Exception as exc:
            logger.warning("Architecture summary Gemini call failed, using fallback: %s", exc)

        return deterministic, "static analysis"
