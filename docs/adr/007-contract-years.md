# ADR-007: Contract years come from gabriel1200/site_Data

**Status:** Accepted · **Date:** 2026-12-05

## Context

The plan ([front-office workflows](../prd/front-office-workflows.md)) needs each player's remaining contract: seasons left, salary by season, options and guarantees. That data drives cap over time, surplus by season and when to trade a player. Our salary source ([contracts-source](../data/contracts-source.md)) has 2026-27 only.

Searched on 2026-12-05:

| Source                                                                                                    | Future seasons                                        | Notes                                                                             |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| [gabriel1200/site_Data](https://github.com/gabriel1200/site_Data)                                         | Yes: salary by season to 2033-34, options, dead money | Updated 2026-11-18. No license; its docs say it's scraped from Spotrac and RealGM |
| ESPN's API (`sports.core.api.espn.com/.../contracts`)                                                     | Years remaining only, no salary for later seasons     | Disney's terms (§2.B.x) bar scripted extraction                                   |
| [AggieSportsAnalytics/NBASalaryAnalysis](https://github.com/AggieSportsAnalytics/NBASalaryAnalysis) (MIT) | Yes                                                   | Stopped in March 2024                                                             |
| Spotrac, Basketball-Reference, BallDontLie                                                                | Yes                                                   | Ruled out in contracts-source (blocks scripts / asks not to / paid plan)          |

## Decision

- **Use gabriel1200/site_Data** for seasons after 2026-27: `nba_salaries.csv` for salary by season and `nba_options.csv` for what each season is. Dan chose this on 2026-12-05, knowing it has no license.
- **Pipeline:** `pipelines/nba/contract_years_export.py` pins one commit, checks each file's SHA-256, and writes `data/nba/contract_years.json`. For each player it gives the seasons left (salary, and whether each is guaranteed, a player option, a team option or non-guaranteed), any dead money, and the season he becomes a free agent (UFA or RFA).
- **How rows are read:**
  - A row with any dead-money season is a waived contract, and all of its money is dead money. (Bradley Beal's Phoenix buyout shows its first season under the old option code.)
  - A waived player can have two rows: dead money on his old team and a contract on his new one. Jonathan Isaac has both on Orlando.
  - Salary and option rows are joined on player ID, team and name.
- **2026-27 stays with the current source** (`contracts.json`, MIT). The app joins the two by name and takes later seasons from this one. A player with no match shows 2026-27 only.

## Checks (2026-12-05)

- 463 rows: 30 teams, each with a 2026-27 total of $100M–$280M.
- 421 of our 449 standard contracts match by name, and every match is on the same team.
- 38 matched players' 2026-27 salaries differ by more than $100K. That fits salary versus cap hit and other gaps between sources.
- The 28 unmatched are mostly players who changed teams this season (this source has no salary on the new team yet) or whose names are spelled differently.
- Each team's total is within $5M of contracts.json, except 10 teams that are lower by $5–24M (LAC, POR and PHI the most).
- Spot checks: Stephen Curry runs through 2028-29 with a player option, Nikola Jokić through 2027-28 with a player option, and Jayson Tatum through 2029-30.

## Consequences

- Cap over time, surplus by season and the trade window can now be built for every team.
- The data can be wrong in ways we can't check against a second source. Pages that use future seasons cite this source and its date.
- Refresh: update `COMMIT`, the hashes and `AS_OF`, rerun, and redo the checks above.
