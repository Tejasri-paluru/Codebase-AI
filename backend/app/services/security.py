import ipaddress
import re
from pathlib import Path
from urllib.parse import urlparse

from app.core.exceptions import SecurityError, ValidationError

SUPPORTED_EXTENSIONS: dict[str, str] = {
    ".py": "python",
    ".java": "java",
    ".js": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".jsx": "jsx",
    ".ts": "typescript",
    ".tsx": "tsx",
    ".html": "html",
    ".htm": "html",
    ".css": "css",
    ".json": "json",
    ".xml": "xml",
    ".sql": "sql",
    ".md": "markdown",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".properties": "properties",
    ".c": "c",
    ".h": "c",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".cxx": "cpp",
    ".hpp": "cpp",
    ".cs": "csharp",
    ".go": "go",
    ".php": "php",
}

EXCLUDED_DIRS: set[str] = {
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "venv",
    ".venv",
    "env",
    ".env",
    "build",
    "dist",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    ".next",
    ".nuxt",
    ".turbo",
    ".idea",
    ".vscode",
    "target",
    "bin",
    "obj",
    "coverage",
    "vendor",
}

SENSITIVE_FILE_NAMES: set[str] = {
    ".env",
    ".env.local",
    ".env.development",
    ".env.production",
    ".env.staging",
    ".env.test",
    "id_rsa",
    "id_dsa",
    "id_ecdsa",
    "id_ed25519",
    "credentials.json",
    "service-account.json",
    "secrets.json",
    "secrets.yaml",
    "secrets.yml",
    ".npmrc",
    ".pypirc",
    ".netrc",
    ".htpasswd",
}

SENSITIVE_EXTENSIONS: set[str] = {
    ".pem",
    ".key",
    ".p12",
    ".pfx",
    ".keystore",
    ".jks",
    ".crt",
    ".cer",
    ".der",
    ".kdbx",
}

LOCK_FILES: set[str] = {
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "poetry.lock",
    "composer.lock",
}

GITHUB_SEGMENT_RE = re.compile(r"^[A-Za-z0-9._-]+$")
BRANCH_RE = re.compile(r"^[A-Za-z0-9._/-]+$")


def validate_github_url(raw_url: str) -> tuple[str, str]:
    """Validate a public GitHub HTTPS URL and return (normalized_clone_url, repo_name)."""
    if not raw_url or not isinstance(raw_url, str):
        raise ValidationError("Provide a valid public GitHub repository URL.")

    cleaned = raw_url.strip()
    if any(ch in cleaned for ch in ("\r", "\n", "\x00", " ")):
        raise SecurityError("Repository URL contains unsafe characters.")

    parsed = urlparse(cleaned)
    if parsed.scheme != "https":
        raise SecurityError("Only HTTPS GitHub repository URLs are permitted.")

    if parsed.username or parsed.password:
        raise SecurityError("Credentials in repository URLs are not allowed.")

    hostname = (parsed.hostname or "").lower()
    if not hostname:
        raise ValidationError("Repository URL is missing a hostname.")

    # Explicitly reject IP literals (loopback, private, link-local, etc.)
    try:
        ipaddress.ip_address(hostname)
        raise SecurityError("IP addresses are not permitted as repository URLs.")
    except ValueError:
        pass

    if hostname not in {"github.com", "www.github.com"}:
        raise SecurityError("Only public github.com repositories are supported.")

    if parsed.port is not None and parsed.port != 443:
        raise SecurityError("Non-standard ports are not permitted.")

    parts = [p for p in parsed.path.split("/") if p]
    if len(parts) < 2:
        raise ValidationError(
            "URL must match https://github.com/owner/repository."
        )

    owner = parts[0]
    repo = parts[1].removesuffix(".git")
    if (
        not owner
        or not repo
        or owner in {".", ".."}
        or repo in {".", ".."}
        or not GITHUB_SEGMENT_RE.match(owner)
        or not GITHUB_SEGMENT_RE.match(repo)
    ):
        raise SecurityError("Repository owner or name contains invalid characters.")

    normalized = f"https://github.com/{owner}/{repo}.git"
    display_name = f"{owner}/{repo}"
    return normalized, display_name


def validate_branch_name(branch: str | None) -> str | None:
    if branch is None:
        return None
    cleaned = branch.strip()
    if not cleaned:
        return None
    if cleaned.startswith("-") or ".." in cleaned or not BRANCH_RE.match(cleaned):
        raise SecurityError("Invalid branch name supplied.")
    return cleaned


def safe_resolve_under(base_dir: Path, relative_path: str) -> Path:
    """Resolve relative_path safely inside base_dir, raising SecurityError on traversal."""
    if not relative_path or "\x00" in relative_path:
        raise SecurityError("Invalid file path.")
    normalized = relative_path.replace("\\", "/").lstrip("/")
    if normalized.startswith("/") or ".." in Path(normalized).parts:
        raise SecurityError("Path traversal attempt detected.")
    base_resolved = base_dir.resolve()
    target = (base_resolved / normalized).resolve()
    try:
        target.relative_to(base_resolved)
    except ValueError as exc:
        raise SecurityError("Resolved path escapes repository root.") from exc
    return target


def is_excluded_directory(part: str) -> bool:
    return part.lower() in EXCLUDED_DIRS


def is_sensitive_file(file_name: str) -> bool:
    lower = file_name.lower()
    if lower in SENSITIVE_FILE_NAMES:
        return True
    if lower.startswith(".env.") and lower != ".env.example":
        return True
    if any(lower.endswith(ext) for ext in SENSITIVE_EXTENSIONS):
        return True
    return False


def is_supported_source_file(rel_path: str) -> tuple[bool, str]:
    """Return (allowed, language) for a relative POSIX file path."""
    path_obj = Path(rel_path)
    parts = [p for p in path_obj.parts if p]
    if any(is_excluded_directory(p) for p in parts[:-1]):
        return False, ""

    name = path_obj.name
    lower_name = name.lower()
    if is_sensitive_file(name):
        return False, ""
    if lower_name in LOCK_FILES:
        return False, ""
    if lower_name.endswith(".min.js") or lower_name.endswith(".min.css"):
        return False, ""

    ext = path_obj.suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        return False, ""
    return True, SUPPORTED_EXTENSIONS[ext]


def looks_binary(raw_bytes: bytes) -> bool:
    if not raw_bytes:
        return False
    sample = raw_bytes[:8192]
    if b"\x00" in sample:
        return True
    return False


def sanitize_repo_id(repo_id: str) -> str:
    if not repo_id or not re.match(r"^[a-zA-Z0-9_-]{4,80}$", repo_id):
        raise ValidationError("Invalid repository identifier.")
    return repo_id
