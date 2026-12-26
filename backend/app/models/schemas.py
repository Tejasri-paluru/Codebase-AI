from typing import Any, Literal
from pydantic import BaseModel, Field


RepositoryStatus = Literal[
    "queued",
    "extracting",
    "cloning",
    "filtering",
    "chunking",
    "embedding",
    "indexing",
    "ready",
    "failed",
]


class HealthResponse(BaseModel):
    status: str
    version: str
    gemini_configured: bool
    gemini_model: str
    embedding_model: str
    embedding_dimension: int
    vector_backend: str
    repositories_count: int


class GitHubIngestRequest(BaseModel):
    url: str = Field(..., min_length=12, max_length=300)
    branch: str | None = Field(default=None, max_length=120)


class RepositorySummary(BaseModel):
    id: str
    name: str
    source_type: Literal["zip", "github"]
    source_ref: str
    status: RepositoryStatus
    stage: str = ""
    progress: float = 0.0
    error: str | None = None
    file_count: int = 0
    chunk_count: int = 0
    total_lines: int = 0
    skipped_files: int = 0
    top_languages: list[str] = Field(default_factory=list)
    embedding_model: str | None = None
    embedding_dimension: int | None = None
    index_compatible: bool = True
    created_at: str
    updated_at: str


class RepositoryListResponse(BaseModel):
    repositories: list[RepositorySummary]


class FileEntry(BaseModel):
    path: str
    language: str
    line_count: int
    size_bytes: int


class RepositoryFilesResponse(BaseModel):
    repository_id: str
    files: list[FileEntry]


class FileContentResponse(BaseModel):
    repository_id: str
    path: str
    language: str
    line_count: int
    size_bytes: int
    content: str


class LanguageStat(BaseModel):
    language: str
    file_count: int
    line_count: int
    percentage: float


class DirectoryStat(BaseModel):
    name: str
    file_count: int


class InsightsResponse(BaseModel):
    repository_id: str
    name: str
    file_count: int
    chunk_count: int
    total_lines: int
    skipped_files: int
    embedding_model: str
    languages: list[LanguageStat]
    largest_files: list[FileEntry]
    top_directories: list[DirectoryStat]
    architecture_summary: str
    summary_source: str


class ChatMessageHistory(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=8000)


class ChatRequest(BaseModel):
    repository_id: str = Field(..., min_length=4, max_length=100)
    question: str = Field(..., min_length=2, max_length=2000)
    history: list[ChatMessageHistory] = Field(default_factory=list)
    top_k: int | None = Field(default=None, ge=1, le=20)


class Citation(BaseModel):
    path: str
    start_line: int
    end_line: int
    score: float
    language: str


class RetrievedChunk(BaseModel):
    path: str
    start_line: int
    end_line: int
    score: float
    language: str
    content: str


class ChatResponse(BaseModel):
    repository_id: str
    answer: str
    citations: list[Citation]
    retrieved_chunks: list[RetrievedChunk]
    insufficient_context: bool
    model: str


class DeleteResponse(BaseModel):
    deleted: bool
    message: str
    metadata: dict[str, Any] = Field(default_factory=dict)
