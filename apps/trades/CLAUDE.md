# apps/trades: frontoffice.danwatsonlabs.com

NBA front office hub: payroll, a CBA rules engine, trades, and (later) player and team projections. See `docs/prd/nba-trade-machine.md`.

- **Rules logic lives in `packages/cba-rules`, never in this app.** The app renders verdicts; it doesn't compute them.
- Contract data comes from Neon Postgres (`DATABASE_URL`, server-only), loaded by `pipelines/nba`.
- AI features call `services/api` (`NEXT_PUBLIC_API_URL`). BYOK uses `KeyEntry` from `@dwl/ui`.
- Dev: `pnpm --filter @dwl/trades dev` (port 3002). The footer must keep `<CaseStudyLink slug="trades" />`.
