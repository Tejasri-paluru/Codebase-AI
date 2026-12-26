from fastapi import APIRouter, Request

from app.core.config import get_settings
from app.models.schemas import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def get_health(request: Request) -> HealthResponse:
    settings = get_settings()
    manager = request.app.state.repo_manager
    vector_store = request.app.state.vector_store
    return HealthResponse(
        status="ok",
        version=settings.app_version,
        gemini_configured=settings.gemini_configured,
        gemini_model=settings.gemini_model,
        embedding_model=settings.embedding_model,
        embedding_dimension=settings.embedding_dimension,
        vector_backend=vector_store.backend_name,
        repositories_count=manager.count_repositories(),
    )
