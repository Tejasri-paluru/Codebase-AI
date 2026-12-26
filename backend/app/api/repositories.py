from fastapi import APIRouter, File, Query, Request, UploadFile

from app.core.config import get_settings
from app.core.exceptions import ValidationError
from app.models.schemas import (
    DeleteResponse,
    FileContentResponse,
    GitHubIngestRequest,
    InsightsResponse,
    RepositoryFilesResponse,
    RepositoryListResponse,
    RepositorySummary,
)
from app.services.ingestion import cleanup_directory, create_temp_workspace
from app.services.security import validate_branch_name, validate_github_url

router = APIRouter(prefix="/repositories", tags=["repositories"])


@router.get("", response_model=RepositoryListResponse)
def list_repositories(request: Request) -> RepositoryListResponse:
    manager = request.app.state.repo_manager
    items = manager.list_repositories()
    return RepositoryListResponse(repositories=[RepositorySummary(**i) for i in items])


@router.post("/upload", response_model=RepositorySummary, status_code=202)
async def upload_zip_repository(
    request: Request,
    file: UploadFile = File(...),
) -> RepositorySummary:
    settings = get_settings()
    filename = file.filename or ""
    if not filename.lower().endswith(".zip"):
        raise ValidationError("Only .zip source code archives are supported.")

    max_bytes = settings.max_zip_size_mb * 1024 * 1024
    temp_dir = create_temp_workspace("codebase_zip_")
    zip_path = temp_dir / "upload.zip"
    total = 0

    try:
        # Stream upload straight to disk to avoid buffering 2x file size in RAM
        with open(zip_path, "wb") as dst:
            while True:
                block = await file.read(1024 * 1024)
                if not block:
                    break
                total += len(block)
                if total > max_bytes:
                    raise ValidationError(
                        f"Uploaded archive exceeds the {settings.max_zip_size_mb} MB limit."
                    )
                dst.write(block)

        if total == 0:
            raise ValidationError("Uploaded archive is empty.")
    except Exception:
        cleanup_directory(temp_dir)
        raise

    manager = request.app.state.repo_manager
    summary = manager.start_zip_ingestion_from_path(filename, zip_path, temp_dir)
    return RepositorySummary(**summary)


@router.post("/github", response_model=RepositorySummary, status_code=202)
def ingest_github_repository(
    request: Request,
    payload: GitHubIngestRequest,
) -> RepositorySummary:
    clone_url, display_name = validate_github_url(payload.url)
    branch = validate_branch_name(payload.branch)
    manager = request.app.state.repo_manager
    summary = manager.start_github_ingestion(clone_url, display_name, branch=branch)
    return RepositorySummary(**summary)


@router.get("/{repo_id}", response_model=RepositorySummary)
def get_repository(request: Request, repo_id: str) -> RepositorySummary:
    manager = request.app.state.repo_manager
    return RepositorySummary(**manager.get_repository(repo_id))


@router.get("/{repo_id}/status", response_model=RepositorySummary)
def get_repository_status(request: Request, repo_id: str) -> RepositorySummary:
    manager = request.app.state.repo_manager
    return RepositorySummary(**manager.get_repository(repo_id))


@router.get("/{repo_id}/files", response_model=RepositoryFilesResponse)
def get_repository_files(request: Request, repo_id: str) -> RepositoryFilesResponse:
    manager = request.app.state.repo_manager
    files = manager.get_files(repo_id)
    return RepositoryFilesResponse(repository_id=repo_id, files=files)


@router.get("/{repo_id}/file", response_model=FileContentResponse)
def get_repository_file_content(
    request: Request,
    repo_id: str,
    path: str = Query(..., min_length=1, max_length=500),
) -> FileContentResponse:
    manager = request.app.state.repo_manager
    data = manager.read_file(repo_id, path)
    return FileContentResponse(**data)


@router.get("/{repo_id}/insights", response_model=InsightsResponse)
def get_repository_insights(
    request: Request,
    repo_id: str,
    refresh: bool = Query(default=False),
) -> InsightsResponse:
    manager = request.app.state.repo_manager
    data = manager.get_insights(repo_id, refresh=refresh)
    return InsightsResponse(**data)


@router.delete("/{repo_id}", response_model=DeleteResponse)
def delete_repository(request: Request, repo_id: str) -> DeleteResponse:
    manager = request.app.state.repo_manager
    manager.delete_repository(repo_id)
    return DeleteResponse(
        deleted=True,
        message=f"Repository '{repo_id}' removed from local storage.",
    )


@router.delete("", response_model=DeleteResponse)
def clear_all_repositories(request: Request) -> DeleteResponse:
    manager = request.app.state.repo_manager
    removed = manager.clear_all()
    return DeleteResponse(
        deleted=True,
        message=f"Cleared {removed} repositories from local storage.",
        metadata={"removed_count": removed},
    )
