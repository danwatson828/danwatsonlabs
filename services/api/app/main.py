from typing import Annotated

from fastapi import Depends, FastAPI, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.aco.routes import router as aco_router
from app.ai.providers import USER_KEY_HEADER, ProviderError, get_provider
from app.config import Settings, get_settings
from app.logging import configure_logging


class CompletionRequest(BaseModel):
    run_id: str = Field(default="demo", pattern=r"^[a-z0-9_-]{1,64}$")
    prompt: str = Field(default="", max_length=8000)


class CompletionResponse(BaseModel):
    text: str
    mode: str
    model: str | None


def create_app() -> FastAPI:
    configure_logging()
    settings = get_settings()
    app = FastAPI(title="danwatsonlabs API", version="0.0.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", USER_KEY_HEADER],
    )

    @app.exception_handler(ProviderError)
    async def provider_error(_, exc: ProviderError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/v1/ai/mode")
    async def ai_mode(settings: Annotated[Settings, Depends(get_settings)]) -> dict[str, str]:
        return {"mode": settings.ai_mode}

    @app.post("/v1/ai/complete")
    async def complete(
        body: CompletionRequest,
        settings: Annotated[Settings, Depends(get_settings)],
        user_key: Annotated[str | None, Header(alias=USER_KEY_HEADER)] = None,
    ) -> CompletionResponse:
        provider = get_provider(settings, user_key)
        result = await provider.complete(body.run_id, body.prompt)
        return CompletionResponse(text=result.text, mode=result.mode, model=result.model)

    app.include_router(aco_router)
    return app


app = create_app()
