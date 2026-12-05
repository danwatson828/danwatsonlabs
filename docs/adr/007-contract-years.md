# ADR-007: Contract years come from the user, not a scraped source

**Status:** Accepted · **Date:** 2026-12-05

## Context

The plan ([front-office workflows](../prd/front-office-workflows.md)) needs each player's remaining contract: seasons left, salary by season, options and guarantees. That data drives cap over time, surplus by season and when to trade a player. Our salary source ([contracts-source](../data/contracts-source.md)) has 2026-27 only. Searched on 2026-12-05 for a source that has future seasons and allows a public site to reuse it:

| Source                                                                                                    | Future seasons                                        | Why not                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ruhickson/nba-sponsorships](https://github.com/ruhickson/nba-sponsorships) (MIT, in use)                 | No                                                    | Only `current_salary_usd` for 2026-27                                                                                                                                         |
| [gabriel1200/site_Data](https://github.com/gabriel1200/site_Data)                                         | Yes, with options                                     | No license, so no right to reuse. Its docs say it's scraped from Spotrac and RealGM                                                                                           |
| [AggieSportsAnalytics/NBASalaryAnalysis](https://github.com/AggieSportsAnalytics/NBASalaryAnalysis) (MIT) | Yes                                                   | Last updated March 2024, so its contracts are out of date                                                                                                                     |
| ESPN's public API (`sports.core.api.espn.com/.../contracts`)                                              | Years remaining, but no salary for each future season | Disney's terms of use (§2.B.x) bar extracting data with a script or compiling a data set from it. §2.A and §2.B.viii bar public or business use                               |
| Spotrac, Basketball-Reference, BallDontLie                                                                | Yes                                                   | Already ruled out (contracts-source): Spotrac blocks scripts, Basketball-Reference asks people not to build tools on its data, and BallDontLie's contracts need its paid plan |
| Paid feeds (e.g. Sportradar)                                                                              | Yes                                                   | Paid, and they need a license to show the data publicly. Not pursued                                                                                                          |

So no source we found has both future seasons and terms that let us use them.

## Decision

- **Contract terms are an input.** On the team workspace, the user enters each player's final season, any option (player or team, and which season) and whether each season is guaranteed. Real front offices have their own contracts, so asking for them fits an executive tool. Entries stay in the browser (`localStorage`), like "Your team".
- **Salary by season comes from rules, not data.** From the 2026-27 salary, later seasons rise by a raise the user picks: 0%, 5% or 8% of the 2026-27 salary. These are the raise limits in Art. VII §5(a)(1)–(2). The default is 5%. Every number built this way is marked _estimated_.
- **With no entry, we show only 2026-27.** Charts of salary over time start empty, with a prompt to add contract years. Value over time doesn't need contracts (it comes from projections plus the age curve), so it always shows.
- **Rookie-scale deals can be filled from the CBA.** The CBA fixes the length of a first-round pick's deal (two years plus two team options, Art. VIII), so these can default once we know who was a first-round pick. That's a later, separate change.

## Consequences

- League-wide views ("surplus by season" for all 30 teams) only cover 2026-27 until a source that allows reuse turns up. The page says so.
- The trade-window model and scenarios work on any team whose contracts the user has entered, and on the example data.
- If a licensed source appears, a pipeline can fill the same fields and the inputs become overrides. No app change is needed.
