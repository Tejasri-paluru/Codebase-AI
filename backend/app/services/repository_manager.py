import gc
import json
import logging
import threading
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import Settings
from app.core.exceptions import ConflictError, NotFoundError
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

_ACTIVE_STATUSES = {
    "queued",
    "extracting",
    "cloning",
    "filtering",
    "chunking",
    "embedding",
    "indexing",
}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class RepositoryManager:
    """Manages repository metadata persistence, single-flight indexing jobs, and file reads."""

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
        self._active_job_id: str | None = None
        self._repos: dict[str, dict[str, Any]] = {}
        self._load_registry()

    def _load_registry(self) -> None:
        # Remove orphaned temporary registry write if the process died mid-save
        tmp = self.registry_path.with_suffix(".tmp")
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass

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
            return

        # Mark any interrupted active jobs as failed so they never stay stuck after a restart
        recovered = False
        now = _utc_now_iso()
        for repo_id, record in self._repos.items():
            if record.get("status") in _ACTIVE_STATUSES:
                record["status"] = "failed"
                record["stage"] = "Indexing interrupted."
                record["progress"] = 100.0
                record["error"] = (
                    "Indexing was interrupted because the backend restarted. "
                    "Retry indexing this repository to continue."
                )
                record["updated_at"] = now
                recovered = True
                logger.warning("Recovered interrupted indexing job '%s' on startup.", repo_id)

        if recovered:
            self._save_registry()

    def _save_registry(self) -> None:
        tmp = self.registry_path.with_suffix(".tmp")
        tmp.write_text(
            json.dumps(self._repos, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        tmp.replace(self.registry_path)

    def _update_repo(self, repo_id: str, **updates: Any) -> dict[str, Any]:
        with self._lock:
            if repo_id not in self._repos:
                return {}
            record = self._repos[repo_id]
            record.update(updates)
            record["updated_at"] = _utc_now_iso()
            self._save_registry()
            return dict(record)

    def _compute_compatibility(self, record: dict[str, Any]) -> tuple[str | None, int | None, bool]:
        repo_id = record["id"]
        emb_model = record.get("embedding_model")
        emb_dim = record.get("embedding_dimension")

        if record.get("status") != "ready":
            return emb_model, emb_dim, True

        idx_meta = self.vector_store.get_index_metadata(repo_id)
        if idx_meta:
            emb_model = idx_meta.get("embedding_model") or emb_model
            emb_dim = idx_meta.get("dimension") or emb_dim
        elif not emb_model:
            # Pre-migration legacy index (e.g. Sentence Transformers all-MiniLM-L6-v2)
            emb_model = "legacy-unknown"

        compatible = (
            emb_model == self.settings.embedding_model
            and (emb_dim is None or int(emb_dim) == int(self.settings.embedding_dimension))
        )
        return emb_model, int(emb_dim) if emb_dim is not None else None, compatible

    def _to_summary(self, record: dict[str, Any]) -> dict[str, Any]:
        emb_model, emb_dim, compatible = self._compute_compatibility(record)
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
            "embedding_model": emb_model,
            "embedding_dimension": emb_dim,
            "index_compatible": compatible,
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

    def _reserve_job_slot(self, repo_id: str, record: dict[str, Any]) -> None:
        with self._lock:
            if self._active_job_id is not None:
                active = self._repos.get(self._active_job_id)
                active_name = active["name"] if active else self._active_job_id
                raise ConflictError(
                    f"Another repository indexing job ('{active_name}') is already running. "
                    "Please wait for it to finish before starting a new one."
                )
            self._active_job_id = repo_id
            self._repos[repo_id] = record
            self._save_registry()

    def _release_job_slot(self, repo_id: str) -> None:
        with self._lock:
            if self._active_job_id == repo_id:
                self._active_job_id = None

    def start_zip_ingestion_from_path(
        self,
        original_filename: str,
        zip_path: Path,
        temp_dir: Path,
    ) -> dict[str, Any]:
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
            "embedding_model": self.settings.embedding_model,
            "embedding_dimension": self.settings.embedding_dimension,
            "created_at": now,
            "updated_at": now,
        }
        try:
            self._reserve_job_slot(repo_id, record)
        except Exception:
            cleanup_directory(temp_dir)
            raise

        thread = threading.Thread(
            target=self._run_indexing_pipeline,
            args=(repo_id, "zip", zip_path, None, temp_dir),
            daemon=True,
        )
        thread.start()
        return self._to_summary(record)

    def start_zip_ingestion(self, original_filename: str, zip_bytes: bytes) -> dict[str, Any]:
        temp_dir = create_temp_workspace("codebase_zip_")
        zip_path = temp_dir / "upload.zip"
        zip_path.write_bytes(zip_bytes)
        return self.start_zip_ingestion_from_path(original_filename, zip_path, temp_dir)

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
            "embedding_model": self.settings.embedding_model,
            "embedding_dimension": self.settings.embedding_dimension,
            "created_at": now,
            "updated_at": now,
        }
        self._reserve_job_slot(repo_id, record)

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
        chunks: list[dict[str, Any]] | None = None
        embedding_inputs: list[str] | None = None
        vectors = None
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

            # Temp clone/extracted folder is no longer needed once clean snapshot is copied
            cleanup_directory(temp_dir)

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
            chunks = []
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

            total_chunks = len(chunks)
            self._update_repo(
                repo_id,
                status="embedding",
                stage=f"Generating Gemini embeddings for {total_chunks} chunks (0/{total_chunks}).",
                progress=60.0,
                chunk_count=total_chunks,
            )

            embedding_inputs = [build_embedding_text(c) for c in chunks]

            def on_progress(done: int, total: int) -> None:
                pct = 60.0 + (done / max(1, total)) * 25.0
                self._update_repo(
                    repo_id,
                    status="embedding",
                    stage=f"Generating Gemini embeddings for {total} chunks ({done}/{total}).",
                    progress=round(pct, 1),
                )

            vectors = self.embedder.embed_texts(
                embedding_inputs,
                batch_size=self.settings.embedding_batch_size,
                progress_callback=on_progress,
            )
            # Release duplicate text payloads before building index
            del embedding_inputs
            embedding_inputs = None

            self._update_repo(
                repo_id,
                status="indexing",
                stage=f"Building and persisting {self.vector_store.backend_name} index.",
                progress=90.0,
            )
            idx_meta = self.vector_store.save_index(
                repo_id,
                vectors,
                chunks,
                embedding_model=self.settings.embedding_model,
            )

            self._update_repo(
                repo_id,
                status="ready",
                stage="Repository indexed and ready for grounded questions.",
                progress=100.0,
                error=None,
                embedding_model=idx_meta["embedding_model"],
                embedding_dimension=idx_meta["dimension"],
            )
            logger.info(
                "Repository %s indexed successfully (%d files, %d chunks, model=%s, dim=%d)",
                repo_id,
                len(file_records),
                total_chunks,
                idx_meta["embedding_model"],
                idx_meta["dimension"],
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
            del embedding_inputs, vectors, chunks
            self._release_job_slot(repo_id)
            gc.collect()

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
            "embedding_model": record.get("embedding_model") or self.settings.embedding_model,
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
            if self._active_job_id == clean_id:
                raise ConflictError("Cannot delete a repository while it is currently indexing.")
            del self._repos[clean_id]
            self._save_registry()

        self.vector_store.evict_cache(clean_id)
        cleanup_directory(self.vector_store.repo_dir(clean_id))
        logger.info("Deleted repository %s", clean_id)

    def clear_all(self) -> int:
        with self._lock:
            if self._active_job_id is not None:
                raise ConflictError("Cannot clear repositories while an indexing job is running.")
            ids = list(self._repos.keys())
            self._repos.clear()
            self._save_registry()

        for repo_id in ids:
            self.vector_store.evict_cache(repo_id)
            cleanup_directory(self.vector_store.repo_dir(repo_id))
        gc.collect()
        return len(ids)
