from fastapi import APIRouter, Request

from app.core.config import get_settings
from app.core.exceptions import ConflictError
from app.models.schemas import ChatRequest, ChatResponse, Citation, RetrievedChunk

router = APIRouter(tags=["chat"])


@router.post("/chat", response_model=ChatResponse)
def ask_codebase_question(request: Request, payload: ChatRequest) -> ChatResponse:
    settings = get_settings()
    manager = request.app.state.repo_manager
    embedder = request.app.state.embedder
    vector_store = request.app.state.vector_store
    rag_service = request.app.state.rag_service

    repo = manager.get_repository(payload.repository_id)
    if repo["status"] != "ready":
        raise ConflictError(
            f"Repository '{repo['name']}' is not ready yet (current status: {repo['status']})."
        )

    # Validate index compatibility BEFORE spending an embedding API call
    vector_store.load_index(
        repo["id"],
        expected_model=settings.embedding_model,
        expected_dimension=settings.embedding_dimension,
    )

    desired_k = payload.top_k or settings.top_k_chunks
    candidate_k = max(desired_k, 12)
    query_vector = embedder.embed_query(payload.question)
    raw_hits = vector_store.search(
        repo["id"],
        query_vector,
        top_k=candidate_k,
        expected_model=settings.embedding_model,
        expected_dimension=settings.embedding_dimension,
    )

    # Use hybrid relevance reranking when available on the active RAG service
    if hasattr(rag_service, "rerank_and_select_chunks"):
        selected_hits = rag_service.rerank_and_select_chunks(
            payload.question,
            raw_hits,
            max_chunks=desired_k,
        )
    else:
        selected_hits = raw_hits[:desired_k]

    history = [turn.model_dump() for turn in payload.history]
    answer, insufficient, model_used = rag_service.answer_question(
        repo_name=repo["name"],
        question=payload.question,
        chunks=selected_hits,
        history=history,
    )

    # Prioritize citations actually referenced by the answer while keeping exact real bounds
    if hasattr(rag_service, "select_citations"):
        citation_hits = rag_service.select_citations(answer, selected_hits)
    else:
        citation_hits = selected_hits

    citations = [
        Citation(
            path=h["path"],
            start_line=int(h["start_line"]),
            end_line=int(h["end_line"]),
            score=float(h["score"]),
            language=h["language"],
        )
        for h in citation_hits
    ]
    retrieved = [
        RetrievedChunk(
            path=h["path"],
            start_line=int(h["start_line"]),
            end_line=int(h["end_line"]),
            score=float(h["score"]),
            language=h["language"],
            content=h["content"],
        )
        for h in selected_hits
    ]

    return ChatResponse(
        repository_id=repo["id"],
        answer=answer,
        citations=citations,
        retrieved_chunks=retrieved,
        insufficient_context=insufficient,
        model=model_used,
    )
