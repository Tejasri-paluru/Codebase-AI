from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Codebase AI API"
    app_version: str = "1.0.0"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"

    # Gemini Embedding API configuration (replaces local PyTorch / Sentence Transformers)
    embedding_model: str = "gemini-embedding-001"
    embedding_dimension: int = 768
    embedding_batch_size: int = 16
    embedding_max_retries: int = 4
    embedding_retry_base_seconds: float = 1.5
    embedding_batch_delay_seconds: float = 0.2
    embedding_timeout_ms: int = 30000

    # Bounded in-memory vector index cache (prevents unbounded RAM growth)
    vector_cache_size: int = 2

    host: str = "127.0.0.1"
    port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    cors_origin_regex: str = ""

    data_dir: str = "./data"

    max_zip_size_mb: int = 50
    max_repo_size_mb: int = 100
    max_file_size_kb: int = 512
    max_files: int = 2000
    git_clone_timeout_seconds: int = 90

    chunk_lines: int = 80
    chunk_overlap_lines: int = 20
    top_k_chunks: int = 8
    max_context_chars: int = 28000

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def data_path(self) -> Path:
        path = Path(self.data_dir)
        if not path.is_absolute():
            backend_root = Path(__file__).resolve().parents[2]
            path = (backend_root / path).resolve()
        return path

    @property
    def gemini_configured(self) -> bool:
        key = (self.gemini_api_key or "").strip()
        return bool(key) and key != "your_gemini_api_key_here"


@lru_cache
def get_settings() -> Settings:
    return Settings()
