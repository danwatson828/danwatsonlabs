# ADR-005: The ACO agent's loop, and what code checks

**Status:** Proposed · **Date:** 2026-12-03

## Context

The agent answers questions by letting Claude choose among read-only tools ([ADR-004](004-aco-agent-access.md)). A made-up or misattributed figure would undo the point of the app, and prompts alone don't prevent one. Visitors use their own key or a recording ([ADR-002](002-ai-modes.md)).

## Decision

1. **A loop in `services/api`, on the Messages API**, through the provider layer. `Provider.session()` gives several calls in one request, so the key still lives for one request only. At most 8 model calls, 24 tool calls and 240 seconds.
2. **Code checks every answer before anyone sees it.** Every figure in the text must be one a tool returned, every cited figure must match a tool's value, sign and source, and an answer must have used a tool. A failing answer goes back to Claude once. A second failure is withheld.
3. **Caveats are attached by code**, from the tool results, so the model can't drop one.
4. **Recorded answers are plain reads that need no key in any mode.** Live questions need `AI_MODE=byok` and the visitor's key; in `replay` they're refused even with a key.
5. **Recordings come only from `app/aco/record.py`**, run by a person. One try per question, and every try counts: wrong answers are kept, withheld ones are listed. Each recording names the prompt and tools it was made under, and CI fails if those change, if its tool calls no longer give the same results, or if its grade changes.

## Alternatives considered

- _Managed Agents:_ Anthropic hosts the loop, but it keeps session history, and a visitor's key is for one request only.
- _The SDK's tool runner:_ less code, but the check between the answer and the reader has to sit inside the loop.
- _Check only when grading:_ a live answer has no answer key, so nothing would catch an invented figure.
- _Strict tool schemas:_ they'd drop the argument limits, which pydantic checks anyway and reports back to Claude.
- _Streaming the answer:_ it would show text before the check.

## Consequences

- A correct answer can be withheld if it states a figure the check can't trace, such as a percentage Claude worked out itself.
- The check can't tell a real figure used for the wrong thing. The grader can, for the questions in the key.
- The `caveats` gate now tests code, not the model.
- A visitor who closes the tab still pays for the calls already under way, up to the limits above.
- Changing the prompt or a tool means recording again, which costs money.
