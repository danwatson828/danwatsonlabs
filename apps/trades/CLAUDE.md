# apps/trades: trades.danwatsonlabs.com

NBA trade machine: a CBA rules engine plus a player-value layer. See `docs/prd/trades.md`.

- **Rules logic lives in `packages/cba-rules`, never in this app.** The app renders verdicts; it doesn't compute them.
- Contract data comes from Neon Postgres (`DATABASE_URL`, server-only), loaded by `pipelines/nba`.
- AI features call `services/api` (`NEXT_PUBLIC_API_URL`). BYOK uses `KeyEntry` from `@dwl/ui`.
- Dev: `pnpm --filter @dwl/trades dev` (port 3002). The footer must keep `<CaseStudyLink slug="trades" />`.
