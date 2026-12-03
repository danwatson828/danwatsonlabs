# syntax=docker/dockerfile:1
# Build from the repo root (ADR-004): docker build -f services/api/Dockerfile .
FROM python:3.13-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /uvx /bin/

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Dependencies first for layer caching.
COPY services/api/pyproject.toml services/api/uv.lock services/api/.python-version ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev --no-install-project

# The committed CMS data, at the same commit as the code.
COPY data/aco/json ./data/aco/json
COPY services/api/app ./app

RUN useradd --system --uid 10001 api
USER api

ENV PATH="/app/.venv/bin:$PATH" \
    PORT=8080
EXPOSE 8080

# Cloud Run sets $PORT. Access logs off: they're noise, and headers are never logged regardless.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --no-access-log --proxy-headers"]
