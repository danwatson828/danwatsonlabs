# apps/aco: aco.danwatsonlabs.com

MSSP ACO performance explorer. See `docs/prd/aco-explorer.md`.

- Data: CMS public use files only (MSSP ACO PUFs), prepared by `pipelines/`. No PHI, no beneficiary-level data.
- Every metric shown must name its source file and performance year. Show the caveats CMS publishes.
- AI features call `services/api` (`NEXT_PUBLIC_API_URL`). This app never calls Anthropic directly.
- `/api/scenario` is the one API route: read-only, the payment engine for the agent's scenario tool (ADR-004). Change its reply and `services/api/app/aco/engine.py` together.
- Dev: `pnpm --filter @dwl/aco dev` (port 3001). The footer must keep `<CaseStudyLink slug="aco" />`.
