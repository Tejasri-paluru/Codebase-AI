import zipfile
from pathlib import Path
import pytest

from app.core.config import Settings
from app.core.exceptions import SecurityError, ValidationError
from app.services.ingestion import (
    collect_source_files,
    extract_zip_safely,
    find_effective_root,
)


def _make_zip(zip_path: Path, entries: dict[str, bytes]) -> None:
    with zipfile.ZipFile(zip_path, "w") as zf:
        for name, data in entries.items():
            zf.writestr(name, data)


def test_extract_and_collect_filters_secrets_and_excluded_dirs(tmp_path: Path):
    settings = Settings(data_dir=str(tmp_path / "data"))
    zip_path = tmp_path / "repo.zip"
    _make_zip(
        zip_path,
        {
            "demo-repo/app/main.py": b"def run():\n    return 'ok'\n",
            "demo-repo/web/App.jsx": b"export function App() { return null }\n",
            "demo-repo/.env": b"SECRET_KEY=supersecret\n",
            "demo-repo/node_modules/lib/index.js": b"module.exports = {}\n",
            "demo-repo/images/pic.png": b"\x89PNG\x00\x00",
            "demo-repo/bin/raw.py": b"hello\x00world\n",
        },
    )

    extracted = tmp_path / "extracted"
    extract_zip_safely(zip_path, extracted, settings)
    root = find_effective_root(extracted)

    snapshot = tmp_path / "snapshot"
    records, total_lines, skipped = collect_source_files(root, snapshot, settings)

    paths = [r["path"] for r in records]
    assert paths == ["app/main.py", "web/App.jsx"]
    assert total_lines == 3
    assert skipped >= 2
    assert not (snapshot / ".env").exists()


def test_extract_zip_blocks_zip_slip(tmp_path: Path):
    settings = Settings(data_dir=str(tmp_path / "data"))
    zip_path = tmp_path / "evil.zip"
    _make_zip(zip_path, {"../../escaped.py": b"print('boom')"})

    with pytest.raises(SecurityError):
        extract_zip_safely(zip_path, tmp_path / "extracted", settings)


def test_extract_zip_rejects_invalid_archive(tmp_path: Path):
    settings = Settings(data_dir=str(tmp_path / "data"))
    bad = tmp_path / "fake.zip"
    bad.write_text("not a zip", encoding="utf-8")

    with pytest.raises(ValidationError):
        extract_zip_safely(bad, tmp_path / "extracted", settings)
