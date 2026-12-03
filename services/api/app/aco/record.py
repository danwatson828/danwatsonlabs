"""Record real runs of the agent and grade them. Spends money: a person runs this, CI never does.

    cd services/api && uv run python -m app.aco.record --all        # or question ids

Uses ANTHROPIC_API_KEY. Each question gets one try, and every try counts: a wrong answer is kept
and a withheld one is listed, so the scores aren't the best of several.
"""

import argparse
import asyncio
import json
from datetime import UTC, date, datetime

from app.aco import agent, engine, grade, recordings
from app.ai.providers import ByokProvider, ProviderError, Send
from app.config import Settings

_EVALS = next((p.parent for p in grade._PATHS if p.is_file()), grade._PATHS[0].parent)
RESULTS = _EVALS / "results.json"
SCENARIOS = _EVALS / "scenarios.json"


def _today() -> date:
    return datetime.now(UTC).date()


def _errors() -> dict[str, str]:
    """Withheld answers from earlier sittings, if they were given the same prompt and tools."""
    if not RESULTS.exists():
        return {}
    kept = json.loads(RESULTS.read_text())
    return kept["errors"] if kept["contract"] == agent.contract() else {}


async def record(ids: list[str], send: Send, again: bool = False) -> None:
    key = {q["id"]: q for q in grade.questions()}
    if unknown := [i for i in ids if i not in key]:
        raise SystemExit(f"No such question: {', '.join(unknown)}")

    real, replies = engine.fetch, {}

    def keep(query: str) -> tuple[int, object]:
        status, body = real(query)
        replies[query] = body
        return status, body

    errors = _errors()
    engine.fetch = keep
    try:
        for i in ids:
            recordings.load.cache_clear()
            kept = recordings.load().get(i)
            done = i in errors or (kept and kept.contract == agent.contract())
            if done and not again:
                continue
            try:
                out = await agent.run(key[i]["question"], send)
            except ProviderError as e:
                if e.status_code in (401, 403):
                    raise
                # 422 is the model's doing and counts. Anything else can be tried later.
                if e.status_code == 422:
                    errors[i] = e.detail
                    (recordings.DIR / f"{i}.json").unlink(missing_ok=True)
                print(f"{i}: {e.detail}")
                continue
            codes = [c["result"].get("error", {}).get("code") for c in out.tool_calls]
            if "engine_unavailable" in codes:
                print(f"{i}: the scenario engine is down. Not kept.")
                continue
            errors.pop(i, None)
            made = recordings.of(i, out, _today().isoformat())
            recordings.save(made)
            failed = [k for k, ok in made.checks.items() if not ok]
            print(f"{i}: {'failed ' + ', '.join(failed) if failed else 'ok'}  {out.usage}")
    finally:
        engine.fetch = real
        recordings.load.cache_clear()
        if replies:
            # The API's tests replay these. `vitest run -u` in apps/aco then checks them.
            both = json.loads(SCENARIOS.read_text()) | replies
            SCENARIOS.write_text(json.dumps(dict(sorted(both.items())), indent=2) + "\n")
    score(errors)


def score(errors: dict[str, str]) -> None:
    """Grade what is on disk. A question with no run fails, so a partial set can't pass."""
    current = {i: r for i, r in recordings.load().items() if r.contract == agent.contract()}
    runs = {
        i: grade.Run(question_id=i, tool_calls=r.tool_calls, answer=r.answer)
        for i, r in current.items()
    }
    result = {
        "contract": agent.contract(),
        "models": sorted({m for r in current.values() for m in r.models}),
        "recorded": sorted({r.recorded_at for r in current.values()}),
        "errors": dict(sorted(errors.items())),
        **grade.report(runs),
    }
    RESULTS.write_text(json.dumps(result, indent=2) + "\n")
    for name, c in result["checks"].items():
        print(f"{name}: {c['share']:.1%} (gate {c['gate']:.0%})")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Record real runs. Spends money.")
    parser.add_argument("ids", nargs="*")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--again", action="store_true", help="replace runs already made")
    args = parser.parse_args(argv)
    ids = [q["id"] for q in grade.questions()] if args.all else args.ids
    settings = Settings()
    if not ids:
        parser.error("give question ids or --all")
    key = settings.anthropic_api_key.get_secret_value() if settings.anthropic_api_key else ""
    if not key:
        parser.error("set ANTHROPIC_API_KEY")

    async def go() -> None:
        async with ByokProvider(key, settings.anthropic_model).session() as send:
            await record(ids, send, again=args.again)

    try:
        asyncio.run(go())
    except ProviderError as e:
        raise SystemExit(e.detail) from None


if __name__ == "__main__":
    main()
