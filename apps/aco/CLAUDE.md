# apps/aco: aco.danwatsonlabs.com

MSSP ACO performance explorer. See `docs/prd/aco-explorer.md`.

- Data: CMS public use files only (MSSP ACO PUFs), prepared by `pipelines/`. No PHI, no beneficiary-level data.
- Every metric shown must name its source file and performance year. Show the caveats CMS publishes.
- AI features call `services/api` (`NEXT_PUBLIC_API_URL`). This app never calls Anthropic directly.
- `/api/scenario` is the one API route: read-only, the payment engine for the agent's scenario tool (ADR-004). Change its reply and `services/api/app/aco/engine.py` together.
- `/ask` needs `NEXT_PUBLIC_API_URL`. Without it the page is a 404 and the nav link is left out. Its shapes in `lib/ask.ts` mirror `services/api/app/aco/routes.py`.
- Dev: `pnpm --filter @dwl/aco dev` (port 3001). The footer must keep `<CaseStudyLink slug="aco" />`.
- Gap-closing counts (`gap_closing` in `model_results.json`, `lib/closing.ts`) are shown only where `docs/methods/aco-gap-closing.md` passed them. They never discount, rank or forecast a dollar.
- `data/aco/market.json` holds only measures that passed `docs/methods/aco-market.md`. The app never picks measures or ACOs itself, and never uses a market ratio to adjust or rank anything. Its `expected` rates (part 2) may be shown as a target and the gap priced at the ACO's own cost, like a peer target. Its `prices` are context beside spending, never a divisor.
