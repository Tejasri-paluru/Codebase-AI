import json
import logging
import threading
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import Settings
from app.core.exceptions import NotFoundError
from app.services.chunker import build_embedding_text, chunk_source_text
from app.services.embedder import EmbeddingService
from app.services.ingestion import (
    cleanup_directory,
    clone_github_safely,
    collect_source_files,
    create_temp_workspace,
    extract_zip_safely,
    find_effective_root,
)
from app.services.rag import RAGService
from app.services.security import safe_resolve_under, sanitize_repo_id
from app.services.vector_store import VectorStore

logger = logging.getLogger(__name__)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class RepositoryManager:
    """Manages repository metadata persistence, background indexing jobs, and file reads."""

    def __init__(
        self,
        settings: Settings,
        embedder: EmbeddingService,
        vector_store: VectorStore,
        rag_service: RAGService,
    ):
        self.settings = settings
        self.embedder = embedder
        self.vector_store = vector_store
        self.rag_service = rag_service

        self.data_dir = settings.data_path
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.registry_path = self.data_dir / "repositories.json"
        self._lock = threading.Lock()
        self._repos: dict[str, dict[str, Any]] = {}
        self._load_registry()

    def _load_registry(self) -> None:
        if not self.registry_path.exists():
            self._repos = {}
            return
        try:
            data = json.loads(self.registry_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                self._repos = data
        except Exception as exc:
            logger.warning("Failed to read repositories registry: %s", exc)
            self._repos = {}

    def _save_registry(self) -> None:
        tmp = self.registry_path.with_suffix(".tmp")
        tmp.write_text(
            json.dumps(self._repos, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        tmp.replace(self.registry_path)

    def _update_repo(self, repo_id: str, **updates: Any) -> dict[str, Any]:
        with self._lock:
            record = self._repos[repo_id]
            record.update(updates)
            record["updated_at"] = _utc_now_iso()
            self._save_registry()
            return dict(record)

    def _to_summary(self, record: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": record["id"],
            "name": record["name"],
            "source_type": record["source_type"],
            "source_ref": record["source_ref"],
            "status": record["status"],
            "stage": record.get("stage", ""),
            "progress": float(record.get("progress", 0.0)),
            "error": record.get("error"),
            "file_count": int(record.get("file_count", 0)),
            "chunk_count": int(record.get("chunk_count", 0)),
            "total_lines": int(record.get("total_lines", 0)),
            "skipped_files": int(record.get("skipped_files", 0)),
            "top_languages": list(record.get("top_languages", [])),
            "created_at": record["created_at"],
            "updated_at": record["updated_at"],
        }

    def list_repositories(self) -> list[dict[str, Any]]:
        with self._lock:
            items = list(self._repos.values())
        items.sort(key=lambda r: r.get("updated_at", ""), reverse=True)
        return [self._to_summary(r) for r in items]

    def get_repository(self, repo_id: str) -> dict[str, Any]:
        clean_id = sanitize_repo_id(repo_id)
        with self._lock:
            record = self._repos.get(clean_id)
        if not record:
            raise NotFoundError(f"Repository '{clean_id}' not found.")
        return self._to_summary(record)

    def get_raw_repository(self, repo_id: str) -> dict[str, Any]:
        clean_id = sanitize_repo_id(repo_id)
        with self._lock:
            record = self._repos.get(clean_id)
        if not record:
            raise NotFoundError(f"Repository '{clean_id}' not found.")
        return dict(record)

    def count_repositories(self) -> int:
        with self._lock:
            return len(self._repos)

    def _snapshot_dir(self, repo_id: str) -> Path:
        return self.vector_store.repo_dir(repo_id) / "source"

    def _files_meta_path(self, repo_id: str) -> Path:
        return self.vector_store.repo_dir(repo_id) / "files.json"

    def _insights_cache_path(self, repo_id: str) -> Path:
        return self.vector_store.repo_dir(repo_id) / "insights.json"

    def start_zip_ingestion(self, original_filename: str, zip_bytes: bytes) -> dict[str, Any]:
        repo_id = uuid.uuid4().hex[:12]
        name = Path(original_filename or "repository.zip").stem[:80] or "repository"
        now = _utc_now_iso()
        record = {
            "id": repo_id,
            "name": name,
            "source_type": "zip",
            "source_ref": original_filename or "upload.zip",
            "status": "queued",
            "stage": "Archive received. Preparing safe extraction.",
            "progress": 5.0,
            "error": None,
            "file_count": 0,
            "chunk_count": 0,
            "total_lines": 0,
            "skipped_files": 0,
            "top_languages": [],
            "created_at": now,
            "updated_at": now,
        }
        with self._lock:
            self._repos[repo_id] = record
            self._save_registry()

        temp_dir = create_temp_workspace("codebase_zip_")
        zip_path = temp_dir / "upload.zip"
        zip_path.write_bytes(zip_bytes)

        thread = threading.Thread(
            target=self._run_indexing_pipeline,
            args=(repo_id, "zip", zip_path, None, temp_dir),
            daemon=True,
        )
        thread.start()
        return self._to_summary(record)

    def start_github_ingestion(
        self,
        clone_url: str,
        display_name: str,
        branch: str | None = None,
    ) -> dict[str, Any]:
        repo_id = uuid.uuid4().hex[:12]
        now = _utc_now_iso()
        record = {
            "id": repo_id,
            "name": display_name,
            "source_type": "github",
            "source_ref": clone_url,
            "status": "queued",
            "stage": "GitHub URL validated. Starting shallow clone.",
            "progress": 5.0,
            "error": None,
            "file_count": 0,
            "chunk_count": 0,
            "total_lines": 0,
            "skipped_files": 0,
            "top_languages": [],
            "created_at": now,
            "updated_at": now,
        }
        with self._lock:
            self._repos[repo_id] = record
            self._save_registry()

        temp_dir = create_temp_workspace("codebase_git_")
        thread = threading.Thread(
            target=self._run_indexing_pipeline,
            args=(repo_id, "github", clone_url, branch, temp_dir),
            daemon=True,
        )
        thread.start()
        return self._to_summary(record)

    def _run_indexing_pipeline(
        self,
        repo_id: str,
        source_type: str,
        source_target: Any,
        branch: str | None,
        temp_dir: Path,
    ) -> None:
        try:
            work_root = temp_dir / "repo"
            if source_type == "zip":
                self._update_repo(
                    repo_id,
                    status="extracting",
                    stage="Safely extracting ZIP archive and validating paths.",
                    progress=15.0,
                )
                extract_zip_safely(Path(source_target), work_root, self.settings)
                effective_root = find_effective_root(work_root)
            else:
                self._update_repo(
                    repo_id,
                    status="cloning",
                    stage="Shallow cloning public GitHub repository.",
                    progress=15.0,
                )
                clone_github_safely(
                    str(source_target),
                    work_root,
                    self.settings,
                    branch=branch,
                )
                effective_root = work_root

            self._update_repo(
                repo_id,
                status="filtering",
                stage="Filtering supported source files and excluding secrets and binaries.",
                progress=32.0,
            )
            snapshot_dir = self._snapshot_dir(repo_id)
            file_records, total_lines, skipped = collect_source_files(
                effective_root,
                snapshot_dir,
                self.settings,
            )

            lang_counts = Counter(r["language"] for r in file_records)
            top_languages = [lang for lang, _ in lang_counts.most_common(5)]

            repo_folder = self.vector_store.repo_dir(repo_id)
            repo_folder.mkdir(parents=True, exist_ok=True)
            self._files_meta_path(repo_id).write_text(
                json.dumps(file_records, indent=2, ensure_ascii=False),
                encoding="utf-8",
            )

            self._update_repo(
                repo_id,
                status="chunking",
                stage=f"Splitting {len(file_records)} files into line accurate code chunks.",
                progress=48.0,
                file_count=len(file_records),
                total_lines=total_lines,
                skipped_files=skipped,
                top_languages=top_languages,
            )
            chunks: list[dict[str, Any]] = []
            for entry in file_records:
                file_path = safe_resolve_under(snapshot_dir, entry["path"])
                text = file_path.read_text(encoding="utf-8")
                chunks.extend(
                    chunk_source_text(
                        entry["path"],
                        entry["language"],
                        text,
                        chunk_lines=self.settings.chunk_lines,
                        overlap_lines=self.settings.chunk_overlap_lines,
                    )
                )

            if not chunks:
                raise ValueError("No non-empty code chunks could be extracted.")

            self._update_repo(
                repo_id,
                status="embedding",
                stage=f"Generating semantic embeddings for {len(chunks)} chunks.",
                progress=65.0,
                chunk_count=len(chunks),
            )
            embedding_inputs = [build_embedding_text(c) for c in chunks]
            vectors = self.embedder.embed_texts(embedding_inputs)

            self._update_repo(
                repo_id,
                status="indexing",
                stage="Building and persisting local FAISS inner product index.",
                progress=88.0,
            )
            self.vector_store.save_index(repo_id, vectors, chunks)

            self._update_repo(
                repo_id,
                status="ready",
                stage="Repository indexed and ready for grounded questions.",
                progress=100.0,
                error=None,
            )
            logger.info(
                "Repository %s indexed successfully (%d files, %d chunks)",
                repo_id,
                len(file_records),
                len(chunks),
            )
        except Exception as exc:
            logger.exception("Indexing pipeline failed for repository %s", repo_id)
            self._update_repo(
                repo_id,
                status="failed",
                stage="Indexing failed.",
                progress=100.0,
                error=str(exc),
            )
        finally:
            cleanup_directory(temp_dir)

    def get_files(self, repo_id: str) -> list[dict[str, Any]]:
        clean_id = sanitize_repo_id(repo_id)
        self.get_repository(clean_id)
        meta_path = self._files_meta_path(clean_id)
        if not meta_path.exists():
            return []
        return json.loads(meta_path.read_text(encoding="utf-8"))

    def read_file(self, repo_id: str, rel_path: str) -> dict[str, Any]:
        clean_id = sanitize_repo_id(repo_id)
        self.get_repository(clean_id)
        snapshot_dir = self._snapshot_dir(clean_id)
        target = safe_resolve_under(snapshot_dir, rel_path)
        if not target.exists() or not target.is_file():
            raise NotFoundError(f"File '{rel_path}' not found in repository.")

        content = target.read_text(encoding="utf-8")
        files = {f["path"]: f for f in self.get_files(clean_id)}
        normalized_key = rel_path.replace("\\", "/").lstrip("/")
        meta = files.get(normalized_key)
        language = meta["language"] if meta else "text"
        line_count = len(content.splitlines())
        size_bytes = len(content.encode("utf-8"))

        return {
            "repository_id": clean_id,
            "path": normalized_key,
            "language": language,
            "line_count": line_count,
            "size_bytes": size_bytes,
            "content": content,
        }

    def get_insights(self, repo_id: str, refresh: bool = False) -> dict[str, Any]:
        clean_id = sanitize_repo_id(repo_id)
        record = self.get_repository(clean_id)
        cache_path = self._insights_cache_path(clean_id)

        if not refresh and cache_path.exists():
            try:
                return json.loads(cache_path.read_text(encoding="utf-8"))
            except Exception:
                pass

        files = self.get_files(clean_id)
        lang_files: Counter[str] = Counter()
        lang_lines: Counter[str] = Counter()
        dir_counts: Counter[str] = Counter()

        for entry in files:
            lang = entry["language"]
            lang_files[lang] += 1
            lang_lines[lang] += entry["line_count"]
            parts = entry["path"].split("/")
            top_dir = parts[0] if len(parts) > 1 else "(root)"
            dir_counts[top_dir] += 1

        total_files = max(1, len(files))
        languages = [
            {
                "language": lang,
                "file_count": count,
                "line_count": lang_lines[lang],
                "percentage": round((count / total_files) * 100, 1),
            }
            for lang, count in lang_files.most_common()
        ]
        largest_files = sorted(
            files,
            key=lambda f: f["line_count"],
            reverse=True,
        )[:6]
        top_directories = [
            {"name": name, "file_count": count}
            for name, count in dir_counts.most_common(9)
        ]

        sample_chunks: list[dict[str, Any]] = []
        try:
            _, all_chunks = self.vector_store.load_index(clean_id)
            sample_chunks = all_chunks[:6]
        except Exception:
            sample_chunks = []

        summary_text, summary_source = self.rag_service.generate_architecture_summary(
            repo_name=record["name"],
            file_paths=[f["path"] for f in files],
            languages=languages,
            sample_chunks=sample_chunks,
        )

        payload = {
            "repository_id": clean_id,
            "name": record["name"],
            "file_count": record["file_count"],
            "chunk_count": record["chunk_count"],
            "total_lines": record["total_lines"],
            "skipped_files": record["skipped_files"],
            "embedding_model": self.settings.embedding_model,
            "languages": languages,
            "largest_files": largest_files,
            "top_directories": top_directories,
            "architecture_summary": summary_text,
            "summary_source": summary_source,
        }

        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_text(
            json.dumps(payload, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        return payload

    def delete_repository(self, repo_id: str) -> None:
        clean_id = sanitize_repo_id(repo_id)
        with self._lock:
            if clean_id not in self._repos:
                raise NotFoundError(f"Repository '{clean_id}' not found.")
            del self._repos[clean_id]
            self._save_registry()

        self.vector_store.evict_cache(clean_id)
        cleanup_directory(self.vector_store.repo_dir(clean_id))
        logger.info("Deleted repository %s", clean_id)

    def clear_all(self) -> int:
        with self._lock:
            ids = list(self._repos.keys())
            self._repos.clear()
            self._save_registry()

        for repo_id in ids:
            self.vector_store.evict_cache(repo_id)
            cleanup_directory(self.vector_store.repo_dir(repo_id))
        return len(ids)
