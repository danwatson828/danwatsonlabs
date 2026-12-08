# NBA projections v0: backtest

Model: `packages/player-model` (ADR-006). Data: `data/nba/player_seasons.json` (BallDontLie via NBA Analytics, regular seasons, through 2026-04-12). Test: `packages/player-model/src/model.test.ts`.

| Target season | History used     | Min. minutes | Players | Model MAE | Last-season MAE | Model RMSE | 10th / 90th pct error |
| ------------- | ---------------- | ------------ | ------- | --------- | --------------- | ---------- | --------------------- |
| 2025-26       | 2023-24, 2024-25 | 500          | 335     | 2.28      | 2.35            | 2.87       | −2.96 / +4.10         |
| 2025-26       | 2023-24, 2024-25 | 1,000        | 252     | 2.27      | 2.33            | 2.86       | −2.52 / +4.60         |

Error = actual − projected, in Game Score per game. Players need a 2024-25 season to be in both columns.

**Read:** the model beats repeating last season, but only by about 3%. Errors skew positive: players who improve beat their projection by more than decliners miss it. That's what an age curve should fix. Only one target season is tested, because the export starts at 2023-24.

## v1: age curve (2026-12-05)

Adds one season of aging to each projection (`packages/player-model/src/aging.ts`, tests in `aging.test.ts`). The curve uses the delta method: each player's change in Game Score per 36 from one season to the next, at his age in the first, weighted by the harmonic mean of his minutes, then smoothed with a weighted quadratic. Birth dates come from `data/nba/contracts.json`, matched by name: 429 of 678 players. Unmatched players, mostly ones out of the league now, get no adjustment.

For the 2025-26 backtest, the curve is fitted only on 2023-24 to 2024-25 pairs (271), so it never sees the season it projects.

| Target season | Min. minutes | Players | Model MAE | Without age | Last-season MAE | Model RMSE | 10th / 90th pct error |
| ------------- | ------------ | ------- | --------- | ----------- | --------------- | ---------- | --------------------- |
| 2025-26       | 500          | 335     | 2.20      | 2.28        | 2.35            | 2.79       | −3.07 / +4.02         |
| 2025-26       | 1,000        | 252     | 2.15      | 2.27        | 2.33            | 2.75       | −2.50 / +4.15         |

**Read:** the age curve cuts the error by about 4% (5% at 1,000+ minutes), more than the rest of the model gained over repeating last season. It helps most at the ends. Among players with a birth date, the average miss for those under 24 drops from 1.47 too low to 0.99, and for those 30 and over from 0.94 too high to 0.43. Errors still skew positive.

**Limits:**

- One held-out season.
- Only players who played the next season are in the curve, so it's likely kind to older players.
- That survivor effect bent the fitted curve back up after its low point: in the 2026-27 fit, −0.37 at 34 but −0.17 at 38. Since 2026-12-07 the curve holds at its low point past the bottom, so an older player never declines more slowly than a 34-year-old. The backtest above is unchanged; it matters for projections several seasons out, on the player page.
- The curve moves Game Score only; points, rebounds and assists stay unadjusted.

## v2: ridge regression (2026-12-07)

The 3-2-1 average with an age curve lost to every standard learner in the model bake-off (`docs/evals/model-bakeoff.md`), in every season. It's replaced by ridge regression on 47 inputs (`packages/player-model/src/ridge.ts`, tests in `ridge.test.ts`): last three seasons' Game Score, minutes and starts, years in the league, draft slot, age, the shape of the box score, plus squares, products and trends of the strongest ones. Inputs are standardized and the penalty is 10, as scikit-learn fits it.

The app fits it at build time on every player with 500+ minutes and a season before, refitting for each target season on earlier seasons only. Age is an input, so the separate age curve isn't applied on top. Players with no games last season keep the 3-2-1 projection with the age curve.

| Target season              | Players | Ridge MAE | 3-2-1 + age (v1) | Last-season MAE |
| -------------------------- | ------- | --------- | ---------------- | --------------- |
| 2025-26                    | 335     | 1.99      | 2.19             | 2.35            |
| 2016-17 to 2025-26, pooled | 3,204   | 1.81      | 2.04             | 2.05            |

**Read:** about 9% less error than v1 in the latest season and 11% across ten, beating it in all ten. The 80% range, set from the spread of past misses, caught 79% of players on average. The per-season misses match the Python rebuild in `pipelines/models/players.py`, pinned by tests on both sides. The stat line on the player page (points, rebounds, assists) is still the 3-2-1 average.
