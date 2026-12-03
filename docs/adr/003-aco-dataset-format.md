# ADR-003: ACO data ships as committed, versioned files

**Status:** Proposed · **Date:** 2026-12-02

## Context

`apps/aco` reads 5,948 ACO-period rows that change once or twice a year. ADR-001 already rules out a database for v1. CMS reissues past files (PY2024 was revised in July 2026), so a build must be repeatable from known inputs.

## Decision

- The pipeline pins each CMS file by URL and SHA-256. Raw files stay out of git.
- Clean outputs (Parquet, plus JSON for the app) and a manifest with hashes and row counts are committed under `data/aco/`.
- A changed CMS file fails the build until someone re-pins it on purpose.

## Alternatives considered

- _Query the CMS API at runtime:_ each year has a different schema, and results could change under the app.
- _Postgres:_ more to run than this read-only data needs.
- _Regenerate at deploy:_ ties Vercel builds to CMS availability.

## Consequences

- Data changes are reviewable in a PR.
- Repo size grows by each refresh. Revisit if the outputs pass about 20 MB.
