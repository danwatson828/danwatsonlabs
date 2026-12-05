# Plan: player and team projections

Spec: [PRD](../prd/nba-trade-machine.md) (v2 and v3). Data: [stats-source](../data/stats-source.md). Status: plan only. The model and value measure get an ADR before any build.

## Questions

1. **How good is this player, and how good will he be** over the next one to three seasons? With a range, not just a number.
2. **Is his contract worth it?** Projected value over the contract against what it costs.
3. **How good is this team**, now and after a set of moves?

## Principles

- **Simple first, then earn complexity.** Start with baselines anyone can check. A fancier model ships only if it beats them on held-out seasons.
- **Every projection has a range**, and the range is checked: an 80% range should hold the actual result about 80% of the time.
- **Say what the model can't see:** injuries, role changes, coaching, players with little NBA history.
- **Projections are data, not app logic.** A Python pipeline computes them; the app shows them with their ranges and backtest results.

## What it projects

| Output         | Per player-season                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| Availability   | Games played                                                                                         |
| Role           | Minutes per game                                                                                     |
| Production     | Per-100-possession rates: scoring, shooting efficiency, rebounds, assists, turnovers, steals, blocks |
| Overall value  | One impact measure (chosen in the ADR), then wins above replacement                                  |
| Contract value | Projected wins × market price of a win − cap hit                                                     |

## Method, in steps

1. **Baselines.** (a) last season repeated; (b) a weighted average of the last three seasons. These set the bar.
2. **Main model: weighted history, pulled toward average, adjusted for age.** For each rate:
   - weight the last three seasons by minutes and recency (weights fitted by backtest, not assumed);
   - pull toward the league average for similar players by an amount that shrinks as minutes grow (less history, more pull);
   - adjust for age with an aging curve estimated from our own data, corrected for the fact that players who decline drop out of the league.
3. **Minutes and games**, projected separately from rates: recent minutes, age, and recent games missed.
4. **Ranges** from the backtest's own errors, grouped by age and minutes played, so a 22-year-old with 800 minutes gets a wider range than a 28-year-old with 2,500.
5. **Value measure.** Combine rates into one impact number using a published, documented formula whose terms allow use, or our own fitted to point margin. Pick in the ADR. Convert to wins above replacement, with replacement level set by what minimum-salary players produce.
6. **Price of a win.** From recent seasons: league spending above the minimum against wins above replacement. Shown with its range; the reader can override it.
7. **Team projection.** Project each player's share of the team's minutes (capped at the minutes a season has), sum value to a projected point margin, then to wins with a points-to-wins relation fitted on past seasons. Compared with the team's actual results so far.

## How it's tested

- **Rolling backtest.** Fit on seasons up to year _t_, project _t_+1 to _t_+3, and repeat across about ten recent seasons.
- **Measures:** minutes-weighted error for each rate and for value; rank order of players; range coverage (does the 80% range hold 80%?); team-win error.
- **Bar to ship:** beats both baselines at _t_+1 on minutes-weighted error, and range coverage within five points of the stated level. If not, the hub shows the baseline and says so.
- Results are written to `docs/evals/nba-projections.md` with each run, the way the ACO app's evals are.

## Known limits (shown in the app)

- No injury or medical data. A player coming back from a major injury is projected like anyone else of his age and history.
- Rookies and players new to the NBA have little history, so their ranges are wide and labelled.
- Role and team changes move numbers more than the model knows.
- The CBA runs through 2029-30 (with an opt-out after 2028-29). Contract values past that carry a caveat.

## Build order

1. Stats pipeline (`pipelines/stats`), after the source is cleared.
2. Baselines and the backtest harness, with tests.
3. ADR: value measure and model.
4. Main model, backtested; results in `docs/evals/`.
5. Contract value and team projection.
6. Load to Neon; player and team pages in the app.
