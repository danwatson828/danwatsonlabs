# danwatsonlabs

Portfolio monorepo for danwatsonlabs.com: a personal site plus two demo apps. The audience is hiring managers for
senior product/AI/analytics roles in health tech and sports tech, so the code, docs, and decisions are part of the work being shown.

## Layout

| Path                                 | What                                                               | Deploys to                            |
| ------------------------------------ | ------------------------------------------------------------------ | ------------------------------------- |
| `apps/web`                           | Personal site + "How I built it" case studies (`/projects/<slug>`) | Vercel: danwatsonlabs.com             |
| `apps/aco`                           | MSSP ACO performance explorer (CMS public data)                    | Vercel: aco.danwatsonlabs.com         |
| `apps/trades`                        | NBA front office hub (CBA rules, payroll, value)                   | Vercel: frontoffice.danwatsonlabs.com |
| `apps/gameto11`                      | Game to 11: any two NBA players, one-on-one to 11, and why         | Vercel: gameto11.danwatsonlabs.com    |
| `apps/gamecall`                      | NFL fourth-down tool. Unlisted preview, no case-study link yet     | Vercel: gamecall.danwatsonlabs.com    |
| `packages/ui`                        | Shared shadcn/ui components, `CaseStudyLink`, BYOK `KeyEntry`      | n/a                                   |
| `packages/cba-rules`                 | NBA CBA rules engine (pure TS, Vitest)                             | n/a                                   |
| `packages/mssp-rules`                | MSSP payment engine (pure TS, Vitest)                              | n/a                                   |
| `packages/player-model`              | NBA player projections and value (pure TS, Vitest)                 | n/a                                   |
| `packages/gameto11-engine`           | Game to 11 simulation, win odds and the "why" (pure TS, Vitest)    | n/a                                   |
| `packages/gamecall-engine`           | Gamecall engine: a port of `pipelines/nfl`, checked against it     | n/a                                   |
| `packages/config`                    | Shared tsconfig + ESLint configs                                   | n/a                                   |
| `services/api`                       | FastAPI: AI provider layer + data endpoints                        | Cloud Run: api.danwatsonlabs.com      |
| `pipelines/`                         | Python data pipelines (CMS ACO files, NBA contracts)               | run locally / scheduled               |
| `docs/prd`, `docs/adr`, `docs/evals` | Product specs, architecture decisions, AI eval notes               | n/a                                   |

Stack: pnpm workspaces + Turborepo · Next.js (App Router) + TypeScript + Tailwind v4 + shadcn/ui · FastAPI + uv · Neon Postgres (trades only).
Why this split: `docs/adr/001-hosting-split.md`. AI modes: `docs/adr/002-ai-modes.md`.

## Commands

| Task                               | Command                                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| Install                            | `pnpm install` (Node 24+, pnpm 12)                                                        |
| Dev, all apps                      | `pnpm dev` (web :3000 … gameto11 :3003, gamecall :3004)                                   |
| Dev, one app                       | `pnpm --filter @dwl/trades dev`                                                           |
| TS lint / typecheck / test / build | `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm build`                               |
| Format TS                          | `pnpm format`                                                                             |
| API dev                            | `cd services/api && uv run fastapi dev app/main.py`                                       |
| API test / lint                    | `cd services/api && uv run pytest && uv run ruff check . && uv run ruff format --check .` |
| Pipelines test                     | `cd pipelines && uv run pytest`                                                           |

CI (`.github/workflows/ci.yml`) runs all of the above on every PR and push to `main`.

## Conventions

- **Tests before rules logic.** Anything in `packages/cba-rules` (and any eligibility or financial calc in aco) starts as a
  failing test that cites its source (CBA article, CMS methodology doc). Apps render verdicts; they don't compute them.
- **Small PRs.** Each PR does one thing, has green CI, and has a description that says _why_. Prefer several small PRs to one big one.
- **Secrets only via env vars.** Never commit keys, never log them, never hardcode them. Every new variable gets added
  to the relevant `.env.example` without a value. Server-only secrets never get a `NEXT_PUBLIC_` prefix.
- **BYOK keys are request-scoped.** Browser: `sessionStorage` only, via `@dwl/ui/lib/user-key`. API: header
  `X-User-Anthropic-Key`, used for one request, never logged or persisted (`services/api/tests/test_byok_redaction.py`).
- **AI mode defaults to `replay`.** Demos must work with no key and cost nothing.
- **Every demo app links to its case study.** The aco and trades footers render `<CaseStudyLink slug="…" />` pointing to `danwatsonlabs.com/projects/<slug>`. The site itself has no such link.
- **Design tokens live once**, in `packages/ui/src/styles/globals.css` (spec: `docs/design-brief.md`). No hard-coded hex in components.
- **Decisions get an ADR.** Anything hard to reverse (hosting, data store, AI provider behavior) goes in `docs/adr/NNN-*.md`.
- **Data honesty.** ACO: CMS public, aggregate files only, no PHI. NBA: example data is fictional, and real data comes from a named source.
- Shared UI goes in `packages/ui`. Import as `@dwl/ui/components/<name>`.
