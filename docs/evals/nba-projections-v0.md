# NBA projections v0: backtest

Model: `packages/player-model` (ADR-006). Data: `data/nba/player_seasons.json` (BallDontLie via NBA Analytics, regular seasons, through 2026-04-12). Test: `packages/player-model/src/model.test.ts`.

| Target season | History used     | Min. minutes | Players | Model MAE | Last-season MAE | Model RMSE | 10th / 90th pct error |
| ------------- | ---------------- | ------------ | ------- | --------- | --------------- | ---------- | --------------------- |
| 2025-26       | 2023-24, 2024-25 | 500          | 335     | 2.28      | 2.35            | 2.87       | −2.96 / +4.10         |
| 2025-26       | 2023-24, 2024-25 | 1,000        | 252     | 2.27      | 2.33            | 2.86       | −2.52 / +4.60         |

Error = actual − projected, in Game Score per game. Players need a 2024-25 season to be in both columns.

**Read:** the model beats repeating last season, but only by about 3%. Errors skew positive: players who improve beat their projection by more than decliners miss it. That's what an age curve should fix. Only one target season is tested, because the export starts at 2023-24.
