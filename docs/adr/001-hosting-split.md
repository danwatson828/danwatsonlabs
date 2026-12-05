# ADR-001: Vercel for web apps, Cloud Run for the API, Neon for trades data

**Status:** Accepted · **Date:** 2026-12-01

## Context

The monorepo ships three Next.js apps on subdomains, a Python API (AI provider layer, data endpoints), and one app
(trades) that needs a relational store. It's a portfolio: traffic is low and spiky, cost should be near zero when idle,
and each piece should run on the platform a hiring reviewer would expect for it.

## Decision

- **Vercel** hosts `apps/web`, `apps/aco`, `apps/trades` as three projects from this repo (root domain, `aco.`, `frontoffice.`).
  It's Next.js-native, gives preview deploys per PR, and supports monorepo root-directory config.
- **Google Cloud Run** hosts `services/api` at `api.danwatsonlabs.com` from the `services/api/Dockerfile`.
  It's container-based, so Python and FastAPI run without a serverless-runtime shim. It scales to zero, and secrets come from Secret Manager.
- **Neon Postgres** backs `apps/trades` only (contracts, player values). It's serverless Postgres that scales to zero, and
  branching gives each PR a throwaway database. The ACO app reads prepared static/columnar outputs from `pipelines/` and needs no database in v1.

## Alternatives considered

- _Everything on Vercel (Python functions):_ Python cold starts, size limits, and a less natural fit for long AI calls.
- _Everything on Cloud Run:_ loses Vercel's Next.js previews and edge caching for the frontends.
- _Supabase / RDS:_ more than needed. Neon's branching fits the small-PR workflow.

## Consequences

- Three deploy targets to configure (Vercel, GCP, Neon) and CORS between subdomains and the API.
- Cloud Run cold starts on the first AI request after idle. That's acceptable, and replay mode keeps it cheap.
- `DATABASE_URL` is a server-only env var in `apps/trades`. It's never exposed to the browser.
- **Build and cache budget (added 2026-12-05).** Each Vercel project builds only when its app or a package it uses changes (`apps/*/vercel.json`, `turbo-ignore`). Before this, every push built every project and hit the Hobby deployment limit. Every production deploy also starts a fresh ISR cache, so crawlers re-rendered thousands of ACO pages after each one. `apps/aco/app/robots.ts` keeps crawlers on the ACO overview pages.
