import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import chat, health, repositories
from app.core.config import get_settings
from app.core.exceptions import CodebaseAIError
from app.core.logging_config import setup_logging
from app.services.embedder import EmbeddingService
from app.services.rag import RAGService
from app.services.repository_manager import RepositoryManager
from app.services.vector_store import VectorStore

logger = logging.getLogger(__name__)


def create_app(
    embedder: EmbeddingService | None = None,
    rag_service: RAGService | None = None,
) -> FastAPI:
    setup_logging()
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        logger.info("Starting %s v%s", settings.app_name, settings.app_version)
        logger.info(
            "Gemini configured: %s (model=%s, embedding_model=%s, dim=%d)",
            settings.gemini_configured,
            settings.gemini_model,
            settings.embedding_model,
            settings.embedding_dimension,
        )
        yield
        logger.info("Shutting down %s", settings.app_name)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Semantic code search and grounded Gemini Q&A backend.",
        lifespan=lifespan,
    )

    cors_kwargs = {
        "allow_origins": settings.cors_origin_list,
        "allow_credentials": False,
        "allow_methods": ["*"],
        "allow_headers": ["*"],
    }
    if settings.cors_origin_regex.strip():
        cors_kwargs["allow_origin_regex"] = settings.cors_origin_regex.strip()

    app.add_middleware(CORSMiddleware, **cors_kwargs)

    # Wire lightweight modular services onto app state (no heavy ML models loaded at startup)
    active_embedder = embedder or EmbeddingService(
        api_key=settings.gemini_api_key,
        model_name=settings.embedding_model,
        output_dimension=settings.embedding_dimension,
        batch_size=settings.embedding_batch_size,
        max_retries=settings.embedding_max_retries,
        retry_base_seconds=settings.embedding_retry_base_seconds,
        batch_delay_seconds=settings.embedding_batch_delay_seconds,
        timeout_ms=settings.embedding_timeout_ms,
    )
    active_store = VectorStore(
        data_dir=settings.data_path,
        max_cache_size=settings.vector_cache_size,
    )
    active_rag = rag_service or RAGService(settings=settings)
    active_manager = RepositoryManager(
        settings=settings,
        embedder=active_embedder,
        vector_store=active_store,
        rag_service=active_rag,
    )

    app.state.embedder = active_embedder
    app.state.vector_store = active_store
    app.state.rag_service = active_rag
    app.state.repo_manager = active_manager

    @app.exception_handler(CodebaseAIError)
    async def handle_domain_error(_request: Request, exc: CodebaseAIError):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message},
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception):
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected internal server error occurred."},
        )

    app.include_router(health.router, prefix="/api")
    app.include_router(repositories.router, prefix="/api")
    app.include_router(chat.router, prefix="/api")

    return app


app = create_app()
