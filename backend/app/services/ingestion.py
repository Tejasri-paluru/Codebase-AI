import logging
import os
import shutil
import stat
import subprocess
import tempfile
import zipfile
from pathlib import Path
from typing import Any

from git import Repo as GitRepo
from git.exc import GitCommandError

from app.core.config import Settings
from app.core.exceptions import SecurityError, ValidationError
from app.services.security import (
    is_excluded_directory,
    is_supported_source_file,
    looks_binary,
    safe_resolve_under,
)

logger = logging.getLogger(__name__)


def _handle_remove_readonly(func, path, _exc_info):
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except Exception:
        pass


def cleanup_directory(path: Path | None) -> None:
    if path and path.exists():
        shutil.rmtree(path, onerror=_handle_remove_readonly)


def extract_zip_safely(zip_path: Path, dest_dir: Path, settings: Settings) -> None:
    """Safely extract a ZIP archive enforcing zip-slip, symlink, count, and size limits."""
    if not zipfile.is_zipfile(zip_path):
        raise ValidationError("Uploaded file is not a valid ZIP archive.")

    max_total_bytes = settings.max_repo_size_mb * 1024 * 1024
    max_entries = max(settings.max_files * 5, 5000)

    total_uncompressed = 0
    dest_dir.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(zip_path, "r") as zf:
        infos = zf.infolist()
        if len(infos) > max_entries:
            raise SecurityError(
                f"Archive contains too many entries ({len(infos)}). Limit is {max_entries}."
            )

        for info in infos:
            member_name = info.filename.replace("\\", "/")
            if not member_name or member_name.endswith("/"):
                continue

            # Reject symlinks inside ZIP archives (POSIX S_IFLNK = 0o120000)
            unix_mode = (info.external_attr >> 16) & 0o170000
            if unix_mode == stat.S_IFLNK:
                logger.warning("Skipping symlink in ZIP archive: %s", member_name)
                continue

            parts = [p for p in Path(member_name).parts if p]
            if any(is_excluded_directory(p) for p in parts[:-1]):
                continue

            target_path = safe_resolve_under(dest_dir, member_name)
            total_uncompressed += info.file_size
            if total_uncompressed > max_total_bytes:
                raise SecurityError(
                    f"Extracted repository exceeds the {settings.max_repo_size_mb} MB limit."
                )

            target_path.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info, "r") as src, open(target_path, "wb") as dst:
                written = 0
                while True:
                    block = src.read(65536)
                    if not block:
                        break
                    written += len(block)
                    if written > max_total_bytes:
                        raise SecurityError("Single file exceeds repository size limit.")
                    dst.write(block)


def clone_github_safely(
    clone_url: str,
    dest_dir: Path,
    settings: Settings,
    branch: str | None = None,
) -> None:
    """Shallow-clone a public GitHub repository with cross-platform timeout protection."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GIT_ASKPASS"] = "echo"

    logger.info("Shallow cloning %s into temp directory", clone_url)
    try:
        if os.name == "nt":
            # GitPython's kill_after_timeout raises on Windows; use subprocess timeout
            # so timed-out clones are terminated reliably, then verify via GitPython.
            cmd = [
                "git",
                "clone",
                "--depth=1",
                "--single-branch",
                "--no-tags",
            ]
            if branch:
                cmd.extend(["--branch", branch])
            cmd.extend(["--", clone_url, str(dest_dir)])
            proc = subprocess.run(
                cmd,
                env=env,
                capture_output=True,
                text=True,
                timeout=settings.git_clone_timeout_seconds,
                check=False,
            )
            if proc.returncode != 0:
                raise GitCommandError(cmd, proc.returncode, stderr=proc.stderr)
            # Confirm valid repository metadata with GitPython (without executing hooks/code)
            with GitRepo(str(dest_dir)):
                pass
        else:
            kwargs: dict[str, Any] = {
                "depth": 1,
                "single_branch": True,
                "no_tags": True,
                "env": env,
                "kill_after_timeout": settings.git_clone_timeout_seconds,
            }
            if branch:
                kwargs["branch"] = branch
            GitRepo.clone_from(clone_url, str(dest_dir), **kwargs)
    except GitCommandError as exc:
        stderr = (exc.stderr or str(exc)).strip()
        if "not found" in stderr.lower() or "could not read" in stderr.lower():
            raise ValidationError(
                "Repository could not be accessed. Confirm it exists and is public."
            ) from exc
        if "remote branch" in stderr.lower():
            raise ValidationError(
                f"Branch '{branch}' was not found in the repository."
            ) from exc
        raise ValidationError(
            "Git clone failed. Confirm the repository URL is public and reachable."
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise ValidationError(
            f"Git clone timed out after {settings.git_clone_timeout_seconds} seconds."
        ) from exc


def find_effective_root(extracted_dir: Path) -> Path:
    """If a ZIP wraps everything inside one single top-level folder, descend into it."""
    entries = [p for p in extracted_dir.iterdir() if p.name != "__MACOSX"]
    if len(entries) == 1 and entries[0].is_dir():
        return entries[0]
    return extracted_dir


def collect_source_files(
    source_root: Path,
    snapshot_dir: Path,
    settings: Settings,
) -> tuple[list[dict[str, Any]], int, int]:
    """
    Scan source_root, filter supported/safe files, copy clean text files into snapshot_dir,
    and return (file_records, total_lines, skipped_count).
    """
    max_file_bytes = settings.max_file_size_kb * 1024
    max_repo_bytes = settings.max_repo_size_mb * 1024 * 1024

    records: list[dict[str, Any]] = []
    total_lines = 0
    total_bytes = 0
    skipped = 0

    snapshot_dir.mkdir(parents=True, exist_ok=True)
    root_resolved = source_root.resolve()

    for dirpath, dirnames, filenames in os.walk(root_resolved, followlinks=False):
        # Prune excluded directories in place
        dirnames[:] = sorted(
            d for d in dirnames if not is_excluded_directory(d) and d != "__MACOSX"
        )

        for filename in sorted(filenames):
            full_path = Path(dirpath) / filename
            if full_path.is_symlink():
                skipped += 1
                continue

            try:
                rel_path = full_path.relative_to(root_resolved).as_posix()
            except ValueError:
                skipped += 1
                continue

            allowed, language = is_supported_source_file(rel_path)
            if not allowed:
                skipped += 1
                continue

            try:
                size_bytes = full_path.stat().st_size
            except OSError:
                skipped += 1
                continue

            if size_bytes == 0 or size_bytes > max_file_bytes:
                skipped += 1
                continue

            if total_bytes + size_bytes > max_repo_bytes:
                skipped += 1
                continue

            if len(records) >= settings.max_files:
                skipped += 1
                continue

            try:
                raw_bytes = full_path.read_bytes()
            except OSError:
                skipped += 1
                continue

            if looks_binary(raw_bytes):
                skipped += 1
                continue

            try:
                text = raw_bytes.decode("utf-8")
            except UnicodeDecodeError:
                try:
                    text = raw_bytes.decode("latin-1")
                except UnicodeDecodeError:
                    skipped += 1
                    continue

            line_count = len(text.splitlines())
            if line_count == 0:
                skipped += 1
                continue

            dest_file = safe_resolve_under(snapshot_dir, rel_path)
            dest_file.parent.mkdir(parents=True, exist_ok=True)
            dest_file.write_text(text, encoding="utf-8")

            records.append(
                {
                    "path": rel_path,
                    "language": language,
                    "line_count": line_count,
                    "size_bytes": len(text.encode("utf-8")),
                }
            )
            total_lines += line_count
            total_bytes += size_bytes

    if not records:
        raise ValidationError(
            "No supported source code files were found after filtering excluded folders and secrets."
        )

    return records, total_lines, skipped


def create_temp_workspace(prefix: str = "codebase_ai_") -> Path:
    return Path(tempfile.mkdtemp(prefix=prefix))
