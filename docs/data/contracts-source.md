# NBA contract data source

Spec: [PRD](../prd/nba-trade-machine.md). Rules: [trade-rules](../cba/trade-rules.md). Pipeline: `pipelines/nba/contracts_export.py`. Output: `data/nba/contracts.json`.

## Status: in use (Dan chose this source on 2026-12-05)

| What            | Value                                                                                                                                                                                                     |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source          | [ruhickson/nba-sponsorships](https://github.com/ruhickson/nba-sponsorships), file `data/nba_players_2026_27.csv`                                                                                          |
| License         | MIT, "Copyright (c) 2026 Ru". The full notice is kept in `data/nba/LICENSE-nba-sponsorships.txt`                                                                                                          |
| Pinned          | Commit `5d781a2d`, file SHA-256 `aab91aae…f8bb55f4`. The pipeline stops if the hash changes                                                                                                               |
| As of           | 2026-11-25 (the repo's snapshot date)                                                                                                                                                                     |
| Where it's from | Per the repo's README: 2026-27 salaries from Basketball-Reference's contracts page, with ESPN as a fallback. Rosters, positions and birth dates from ESPN. We didn't get these from those sites ourselves |

## What it has, and doesn't

- **Has:** every rostered player (529), team, position, birth date, 2026-27 salary for the 449 standard contracts. Two-way and undisclosed contracts have no salary.
- **Doesn't have:** future seasons (they come from a second source: [ADR-007](../adr/007-contract-years.md)), options, guarantees, trade kickers, dead money for waived players, or cap holds. So a team's `salaryTotal` is **rostered players' salaries, not Team Salary** under the CBA. Pages that use it must say so.
- Salary as reported can differ from cap hit (bonuses, likely/unlikely incentives).

## Checks (`validate`)

The run writes nothing unless all of these pass:

- 30 teams; 10–18 standard contracts each.
- Each team's total is between $100M and $280M.
- No player on two teams; every standard contract has a positive salary.
- File hash matches the pinned one.

## Spot checks (2026-12-05)

- Stephen Curry $62,587,158 and Nikola Jokić $59,033,114 match their reported 2026-27 salaries.
- Knicks total $224.6M; a public payroll page shows $220.9M for Team Salary. The gap fits contract details this file doesn't carry.
- Memphis totals $120.8M, below the $148.5M minimum team salary. Teams may sit under the floor and pay the shortfall at season's end, and dead money isn't counted here. Not an error, but a page showing it should say why.

## Refresh

By hand: when the source repo publishes a newer snapshot, update `COMMIT`, `SHA256` and `AS_OF` in the pipeline, rerun, and redo the spot checks above.

## Sources considered and not used

- **Spotrac:** blocks automated clients (403/402) and its terms couldn't be read.
- **Basketball-Reference directly:** its data-use page asks people not to build sites or tools on scraped data.
- **BallDontLie contracts:** needs a paid plan.
- **nbasalaries.com, armchairgm.io:** no reuse terms and no download.
- **For future seasons** (ESPN's API, gabriel1200/site_Data, older MIT repos): see [ADR-007](../adr/007-contract-years.md).
