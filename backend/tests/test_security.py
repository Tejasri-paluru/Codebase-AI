from pathlib import Path
import pytest

from app.core.exceptions import SecurityError, ValidationError
from app.services.security import (
    is_supported_source_file,
    looks_binary,
    safe_resolve_under,
    sanitize_repo_id,
    validate_branch_name,
    validate_github_url,
)


def test_validate_github_url_accepts_public_https():
    url, name = validate_github_url("https://github.com/tiangolo/fastapi")
    assert url == "https://github.com/tiangolo/fastapi.git"
    assert name == "tiangolo/fastapi"

    url2, name2 = validate_github_url("https://www.github.com/pallets/flask.git")
    assert url2 == "https://github.com/pallets/flask.git"
    assert name2 == "pallets/flask"


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://github.com/owner/repo",
        "file:///etc/passwd",
        "ssh://git@github.com/owner/repo.git",
        "https://127.0.0.1/owner/repo",
        "https://localhost/owner/repo",
        "https://192.168.1.5/owner/repo",
        "https://user:pass@github.com/owner/repo",
        "https://gitlab.com/owner/repo",
        "https://github.com/owner/repo:8080",
        "https://github.com/only-owner",
        "https://github.com/../etc/passwd",
    ],
)
def test_validate_github_url_rejects_unsafe_inputs(bad_url):
    with pytest.raises((SecurityError, ValidationError)):
        validate_github_url(bad_url)


def test_validate_branch_name():
    assert validate_branch_name(None) is None
    assert validate_branch_name("  ") is None
    assert validate_branch_name("main") == "main"
    assert validate_branch_name("feature/auth-fix") == "feature/auth-fix"

    with pytest.raises(SecurityError):
        validate_branch_name("--upload-pack=evil")
    with pytest.raises(SecurityError):
        validate_branch_name("main..dev")


def test_safe_resolve_under_blocks_traversal(tmp_path: Path):
    good = safe_resolve_under(tmp_path, "src/app.py")
    assert good.parent == tmp_path.resolve() / "src"

    with pytest.raises(SecurityError):
        safe_resolve_under(tmp_path, "../../etc/passwd")
    with pytest.raises(SecurityError):
        safe_resolve_under(tmp_path, "src/../../../secret.txt")


def test_supported_source_file_filtering():
    assert is_supported_source_file("app/main.py") == (True, "python")
    assert is_supported_source_file("web/App.tsx") == (True, "tsx")
    assert is_supported_source_file("config/settings.yaml") == (True, "yaml")

    assert is_supported_source_file("node_modules/pkg/index.js")[0] is False
    assert is_supported_source_file(".git/config")[0] is False
    assert is_supported_source_file(".venv/lib/site.py")[0] is False
    assert is_supported_source_file("dist/bundle.js")[0] is False
    assert is_supported_source_file("__pycache__/mod.py")[0] is False
    assert is_supported_source_file(".env")[0] is False
    assert is_supported_source_file(".env.production")[0] is False
    assert is_supported_source_file("certs/server.pem")[0] is False
    assert is_supported_source_file("assets/logo.png")[0] is False
    assert is_supported_source_file("package-lock.json")[0] is False
    assert is_supported_source_file("static/app.min.js")[0] is False


def test_looks_binary():
    assert looks_binary(b"def hello():\n    return 'world'\n") is False
    assert looks_binary(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR") is True


def test_sanitize_repo_id():
    assert sanitize_repo_id("abc123def456") == "abc123def456"
    with pytest.raises(ValidationError):
        sanitize_repo_id("../evil")
