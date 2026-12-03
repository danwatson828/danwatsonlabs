# ADR-002: Three AI modes (replay, BYOK, hosted) behind one provider layer

**Status:** Accepted · **Date:** 2026-12-01

## Context

Both demos have AI features (natural-language questions over ACO data, trade explanations). Live model calls cost
money per visitor and can be abused. Reviewers also want to see the real thing working, not a canned video.

## Decision

One provider layer in `services/api/app/ai/providers.py`, selected by the `AI_MODE` env var:

| Mode                   | Key                         | Cost to me | Use                                                                                              |
| ---------------------- | --------------------------- | ---------- | ------------------------------------------------------------------------------------------------ |
| `replay` (**default**) | none                        | $0         | Serves recorded runs from JSON (`app/ai/replays/`). Deterministic, so it's also an eval fixture. |
| `byok`                 | visitor's own Anthropic key | $0         | Live calls billed to the visitor.                                                                |
| `hosted`               | server key (Secret Manager) | capped     | Live calls with per-IP rate limits and a monthly spend cap.                                      |

The frontend talks only to `services/api`, never to Anthropic directly.

### BYOK security posture

- Browser: the shared `KeyEntry` component (`packages/ui`) stores the key in **sessionStorage only** and sends it per request
  in the `X-User-Anthropic-Key` header.
- API: the key is used for that request only, inside a per-request client. It's never logged, persisted, cached, put on
  app state, or echoed in responses or errors.
- Log redaction runs at LogRecord creation: an `sk-ant-` pattern plus an exact match on keys registered for the
  current request. `tests/test_byok_redaction.py` drives the real SDK at DEBUG with a deliberately careless logger and
  asserts the key never appears. CI runs it on every PR.

## Alternatives considered

- _Hosted only:_ open-ended cost and abuse surface for a portfolio.
- _Client-side calls with the visitor's key:_ exposes key handling to every page script and splits logic across apps.
- _Replay only:_ safe, but doesn't prove the live system works.

## Consequences

- Replays must be re-recorded when prompts change. Treat them as fixtures and note the recording date.
- Hosted mode stays disabled (HTTP 501) until rate limiting and spend tracking are implemented and tested.
- Any new code path that touches the BYOK key must extend the redaction test.
- The ACO agent's recorded answers are served in every mode, and only its live questions depend on the mode ([ADR-005](005-aco-agent-loop.md)).
