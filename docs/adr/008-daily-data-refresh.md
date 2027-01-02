# ADR-008: The NBA season data refreshes itself each morning, through a pull request

**Status:** Accepted · **Date:** 2026-12-08

## Context

The front office hub's start screen says "this week" and "today", but its results came from a pipeline run by hand (`pipelines/nba/espn_feed.py`). On 2026-12-08 the site showed results through Dec 6, with four Dec 7 games listed as still to come. A page that is two days behind undercuts every number on it.

The title-race chart also had no record of what the forecast said at the time. It could only replay past weeks with today's rosters.

Constraints:

- `main` takes changes only through pull requests, with four required CI checks (ruleset `protect-main`).
- A push made with a workflow's own token starts no other workflow, so CI wouldn't check it.
- The repository doesn't let GitHub Actions open pull requests (Settings > Actions > General). That is Dan's setting to change, not the workflow's.
- Dan merges pull requests. A bot merging its own every day is a different rule and needs his say.
- Data rule: commit normalized facts with an as-of date; raw responses stay local and git-ignored.

## Decision

- **A scheduled workflow, `.github/workflows/data-refresh.yml`, runs at 11:00 UTC every day** (6 a.m. Eastern, after the night's games are final), and on demand.
  - It runs the ESPN feed, which writes this season's results and schedule (`data/nba/season_games.json`) and, new, the injury report as facts only: team, status, injury and expected return, without ESPN's write-ups (`data/nba/injuries.json`).
  - It brings the player pages' season under way up to date from the same box scores (`profiles_export.py --refresh`, added 2026-12-08): this season's lines, missed stretches, last 10 games and injury status in `data/nba/player_profiles.json`. Earlier seasons come from the last full export, which needs the database. On the same data the refresh writes exactly what the full export does (checked on all 777 profiles). A database player who passes 100 minutes this season without a profile waits for the next full export; the refresh prints how many.
  - It runs `apps/trades/scripts/snapshot-forecast.ts`, which appends the morning's forecast to `data/nba/forecast_history.json`: each team's mean wins, top-6 odds and odds of reaching each round, from the same `lib/season.ts` the site builds from. Each morning gets one entry, so the chart can show the forecast as it stood each day.
  - It downloads the public player ratings behind the second opinion page (`nba.impact_export`, added 2027-01-01). They come from another project, so if the file is missing, older or short of players, the step fails alone and yesterday's ratings stay.
  - ESPN's responses are cached between runs (`actions/cache`), so a final game's box score is fetched once.
- **It goes to `main` the same way as any other change.** The refresh is force-pushed to one branch, `data/daily-refresh`. The workflow opens a pull request if none is open, then dispatches CI on the branch (`ci.yml` gained `workflow_dispatch` for this), so the new numbers are built and tested before they can merge.
- **Merging is opt-in.** With the repository variable `DATA_AUTOMERGE` set to `true`, the workflow waits for CI and squash-merges its own pull request. Otherwise the pull request waits for a person, and the start screen marks results more than a day old.

## To turn it on (Dan)

1. Settings > Actions > General > Workflow permissions: tick "Allow GitHub Actions to create and approve pull requests". Without it the branch is still pushed and checked, but someone has to open the pull request. Since 2027-01-01 the run fails when that happens, because passing hid it: the site sat on December 7's results for 25 days.
2. To have it merge itself: Settings > Secrets and variables > Actions > Variables: `DATA_AUTOMERGE` = `true`.

## Consequences

- From the first run, the title-race chart draws saved mornings as they were. Earlier dates stay replayed, and the chart shades them.
- Each refresh that merges is one Vercel production deploy a day, well inside the free plan's limit.
- If ESPN refuses scripted requests (HTTP 401 or 403), the workflow fails and the data stops at its last good day; per the data rule, the source is then dropped, not worked around. The start screen shows the results' age either way.
- Player projections, contracts and past seasons on the player pages still refresh by hand: they need the local NBA database snapshot.
