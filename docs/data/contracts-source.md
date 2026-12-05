# NBA contract data source

Spec: [PRD](../prd/nba-trade-machine.md). Rules: [trade-rules](../cba/trade-rules.md). Pipeline: `pipelines/nba/contracts_bdl.py` (built).

## Status: waiting on an API plan (2026-12-05)

**Source: the BallDontLie API contracts endpoints**, the same provider as the player stats ([stats-source](stats-source.md)).

- **Endpoints:** `/v1/contracts/teams?team_id&season` (per-season cap hit, base salary, total cash) and `/v1/contracts/players/aggregate?player_id` (contract years, guarantees, signing method, free-agent year, option notes).
- **Terms** (balldontlie.io/terms, updated 2026-10-20, read 2026-12-05): Section 6 allows storing and showing the data in an app. Section 7(f) bars presenting it as official league data, so the app labels it "not official". Data is best-effort (Section 8).
- **Blocker:** Dan's key returns **401** on the contracts endpoints. Its plan doesn't include them (the docs list them for GOAT). Dan decides whether to change plans.
- **When it works:** `cd pipelines && BALLDONTLIE_API_KEY=… uv run python -m nba.contracts_bdl 2026`. It makes one request per team and one per player, a second apart, and stops on 401, 403 or 429. It writes `data/nba/contracts.json` only if every check passes: 30 teams, 10–25 contracts each, team cap-hit totals between $100M and $280M, no player on two teams. Tests: `pipelines/tests/test_nba_contracts_bdl.py`.
- **Still to check on the first real pull:** whether `season=2026` means 2026-27 (stats endpoints use the start year); why `cap_hit` and `base_salary` sometimes differ; and team totals against the NBA's published team salaries, where available.

Basketball-Reference's contracts page was considered and rejected: its data-use page says not to build sites or tools on scraped data, and its terms bar using content to prompt AI models.

## Earlier plan: Spotrac (dropped)

**Checked 2026-12-04.** The plan's first step is to read Spotrac's robots.txt and stop if access is disallowed. That step fails today:

| Request                                     | Result                                |
| ------------------------------------------- | ------------------------------------- |
| `https://www.spotrac.com/robots.txt` (curl) | **403**, CloudFront "Request blocked" |
| Same URL, via a web-fetch tool              | **402** Payment Required              |
| `https://www.spotrac.com/terms/`            | **402** Payment Required              |

The site refuses automated clients before robots.txt can be read, and its terms couldn't be read either. A refusal at robots.txt counts as "disallowed". **The pipeline must not be built against Spotrac until Dan:**

1. reads `spotrac.com/robots.txt` and Spotrac's terms of use in his own browser, and
2. records here what they allow (automated access, reuse, republishing), with the date, or gets Spotrac's written permission or a licensed feed.

If either says no, pick another source and update this doc first. Nothing in the pipeline tries to get around a block (no browser automation, rotating agents or proxies).

## Sources

| Source                                                               | Role                                            | robots.txt (2026-12-04)                                                                                                                                                       | Terms                  |
| -------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Spotrac NBA team pages (one per team)                                | Primary: cap hit by season, guarantees, options | **Not readable** (403/402)                                                                                                                                                    | **Not readable** (402) |
| Spotrac NBA league cap page                                          | Team totals to check our sums against           | Same                                                                                                                                                                          | Same                   |
| ESPN NBA salaries pages                                              | Cross-check of player salaries                  | Readable. Blocks `anthropic-ai`, `GPTBot`, `CCBot` and others from the whole site. For all other agents, `/nba/salaries/` isn't disallowed; `*/year/200*` and `/*&sort=*` are | Not reviewed           |
| [NBA release, June 30, 2026](https://pr.nba.com/2026-27-salary-cap/) | 2026-27 cap, tax and apron lines                | n/a (read once by hand)                                                                                                                                                       | n/a                    |

ESPN shows salary, which can differ from cap hit (bonuses, trade kickers, waived-player stretch). So the ESPN check reports differences; it doesn't define the truth.

## What gets committed

- **Committed:** normalized facts only. One row per player per season (team, player, season, cap hit, guarantee status, option), plus `as_of` (the date pages were fetched) and `source` (site name). Validation reports. A manifest of fetched URLs with their SHA-256 and fetch time.
- **Never committed:** raw HTML, at `pipelines/contracts/data/raw/<as_of>/`, git-ignored, the way `pipelines/aco/data/raw/` is.
- Test fixtures are small hand-written HTML in the page's shape, never copied pages.

Whether committing even normalized facts is allowed depends on the terms in step 2 above.

## Pipeline plan (`pipelines/contracts`, uv)

Same layout and tooling as `pipelines/aco`: Python 3.13, httpx, polars, pytest, ruff, in the existing `pipelines` uv project. Network tests carry the `live` marker so CI never fetches.

### Steps

1. **`robots.py` — check first, stop if not allowed.** Fetch `robots.txt` for each host and parse it with `urllib.robotparser`. Stop with a clear error if the fetch isn't a 200, if our user agent is disallowed for any planned path, or if a `Crawl-delay` is set longer than we'd wait. No fallback. The decision and the robots.txt hash go in the run log.
2. **`sources.toml` — what to fetch.** The 30 team-page URLs, the league cap page, the ESPN salary pages, the season (`2026-27`), and the user agent: an honest name for this project (`dwl-pipelines/0.1`), no impersonated browser, no personal email.
3. **`fetch.py` — one request per page, slowly.** One GET per team page, in sequence, never in parallel, with a delay of 15–30 s plus jitter (or the robots.txt crawl delay if longer). Pages already saved for this `as_of` aren't fetched again. On 403, 402 or 429, stop the whole run. On a 5xx, wait and retry once, then stop. About 32 requests to the primary site and a handful to ESPN per refresh.
4. **`parse.py` — HTML to rows.** Pure functions, tested against the hand-written fixtures. Fails loudly if the page's table shape changes, rather than guessing.
5. **`normalize.py` — to the shared schema.** The columns of `pipelines/nba/contracts_template.csv`, plus `as_of` and `source`. Those two new columns go into `packages/cba-rules/src/types.ts` in the same PR, per the "change both together" rule.
6. **`validate.py` — checks that stop a bad refresh:**
   - **Team totals:** for each team, player cap hits for 2026-27 sum to the team total on the league cap page. Any difference fails unless it's on an allowlist file with a reason (dead money, a cap hold, a two-way exclusion).
   - **ESPN cross-check:** match players by normalized name and team; report each 2026-27 salary that differs from the cap hit. Fail if more than a set share differ or any differs by more than a set amount (both set after the first run, in the allowlist file, with reasons).
   - **Shape:** 30 teams; seasons look like `YYYY-YY`; enums are valid; no duplicate (team, player, season); every salary a positive whole number.
7. **`build.py` — run it all.** Writes `pipelines/contracts/out/contracts_<season>_<as_of>.csv`, the validation report and the fetch manifest. Loading into Neon is a separate, later step.

### PR sequence (after the source is cleared)

1. `.gitignore` entry for raw pages, `sources.toml`, `robots.py` with tests (fake robots.txt files, including the 403 case).
2. `fetch.py` with tests against a fake transport: order, delays, cache, stop on 403/402/429.
3. `parse.py` + `normalize.py` with fixtures; schema change in `types.ts` and the template.
4. `validate.py` with the team-total and ESPN checks.
5. First live run by Dan, locally. Commit the normalized CSV and reports.
6. Load to Neon for `apps/trades`.

### Refresh

By hand, before each app update, and after the deadline (Feb 11, 2027) and the July moratorium. The app shows `as_of` next to every number.
