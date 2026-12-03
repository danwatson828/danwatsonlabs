# ADR-004: How the ACO agent reaches the data and the payment engine

**Status:** Accepted · **Date:** 2026-12-03

## Context

The agent (`docs/prd/aco-explorer.md`) runs in `services/api` (Python, Cloud Run). It needs two things that live elsewhere in the repo:

- The clean dataset, `data/aco/json`, about 3 MB. The API's Docker build context is `services/api`, so the image can't see it.
- The payment engine, `packages/mssp-rules`, which is TypeScript. Scenario answers must come from it.

The query tools and their tests read the dataset from the repo today. Nothing in the running API uses them yet.

## Decision

1. **Data: build the image from the repo root** and copy `data/aco/json` to `/app/data/aco/json`, where `app/aco/dataset.py` already looks. One copy, pinned to the same commit as the code.
2. **Engine: a small read-only route in `apps/aco`** that takes an ACO, a year and levers, and returns the engine's result. The scenario tool calls it. One engine, already tested there against CMS's own payments.

## Alternatives considered

- _Commit a copy of the data under `services/api`:_ two copies that can disagree.
- _Fetch the data from the site at startup:_ slower cold starts, and the API fails when the site does.
- _Port the engine to Python:_ two engines to keep equal, for money math.
- _Run Node inside the Python container:_ a second runtime and a bigger image for one function.

## Consequences

- The build context is the whole repo. A root `.dockerignore` sends only the API's files and `data/aco/json`. CI's image job builds it and checks the data is inside.
- Deploying from source with `services/api` as the folder no longer works: it can't see the data. Build with `docker build -f services/api/Dockerfile .` from the root, or a Cloud Build config that does, and deploy that image. The repo has no deploy config yet.
- A live scenario depends on `apps/aco` being up. Replay doesn't, and replay is the default.
- The app and the API deploy separately, so they can briefly hold different data. The route returns the benchmark, spend and payment it started from, and the tool refuses a result that doesn't match its own copy.
- The route is public and read-only. It takes one ACO, one year and named levers, rejects anything else, and reads no secrets.
