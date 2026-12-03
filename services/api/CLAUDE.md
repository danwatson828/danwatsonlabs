# services/api: api.danwatsonlabs.com

FastAPI on Cloud Run. Hosts the AI provider layer (ADR-002) and any data endpoints the apps need.

- Python 3.13 via uv. `uv run fastapi dev app/main.py`, `uv run pytest`, `uv run ruff check . && uv run ruff format .`
- Config comes only from env vars through `app/config.py` (`.env.example` lists them). `AI_MODE` defaults to `replay`.
- **BYOK key rules:** read from the `X-User-Anthropic-Key` header, used inside `ByokProvider` for one request,
  never logged, stored, cached, put on `app.state`, or echoed back. `tests/test_byok_redaction.py` enforces this.
  Don't weaken or skip it. Extend it when adding a new code path that touches the key.
- Log redaction is installed at LogRecord creation (`app/logging.py`). Wrap any new secret use in `register_secret()`.
- Replays live in `app/ai/replays/<run_id>.json`. Record new ones from real runs, and don't hand-write outputs as if they were real.
- Default model `claude-opus-5-5` (override with `ANTHROPIC_MODEL`).
- `app/aco`: read-only query tools over `data/aco/json`, and the eval grader. Arithmetic and caveats live here, not in prompts. Payment rules don't: `app/aco/engine.py` asks the route in `apps/aco` (`ACO_APP_URL`, ADR-004). `agent.py` is the loop, `answer.py` decides whether an answer can be shown, `routes.py` is `/v1/aco` (ADR-005).
- Changing the agent's prompt, tools or answer schema makes every recording out of date. `app/aco/record.py` makes them, spends money, and is never run by CI or an assistant without the owner's say-so.
- Image: built from the repo root, `docker build -f services/api/Dockerfile .`, so it can include `data/aco/json`.
