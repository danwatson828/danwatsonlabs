# Season simulation v0

What it is, how it was checked, and where it's weak. The live numbers are on `/lab`, rebuilt from data on every deploy. The ones below are from the first build (data through 2026-04-12).

## Model

One simulated season, for every team at once (`packages/player-model/src/sim.ts`):

1. Each team's top 8 projected players. Each player's level is his projection plus a miss drawn at random from the projection's real backtest misses: 335 players, 2025-26 projected only from earlier seasons. This is a bootstrap, not an assumed bell curve.
2. The rotation total maps to net rating with a fitted line, plus normal noise for the scatter the player misses don't already explain. See `extraScatter`: the line's residuals already contain those misses, so adding the line's full scatter would count them twice.
3. Net rating maps to wins with a second fitted line. The 82 games are played as coin flips at that win rate.
4. Teams are ranked within each conference, ties broken at random. Seeds 1–6 make the playoffs, 7–10 the play-in.

The generator is seeded (Mulberry32). The same seed and run count reproduce a result exactly. The trade builder runs the league with and without a deal on the same seed (common random numbers), so the difference reflects the deal and not the dice.

## Checks

| Check                                          | Result                                            | Reading                                                                             |
| ---------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Player projection, 2025-26 backtest            | MAE 2.20 Game Score vs 2.35 repeating last season | A small edge.                                                                       |
| 80% range, set on 2024-25, tested on 2025-26   | 67% inside (16% below, 16% above)                 | **Too narrow out of sample.** The range shown on player pages is the in-sample one. |
| Wins from net rating, 90 team-seasons          | R² 0.95, ±2.9 wins                                | Solid; this is a known near-linear relation.                                        |
| Rotation strength → net rating, 2025-26        | R² 0.27, slope 0.32 net per Game Score, ±5.3      | **Weak.** A sum of 8 players' Game Score misses fit, minutes, defense and injuries. |
| Retro: 2025-26 wins from preseason projections | 9.2 wins off on average vs 11.6 guessing 41       | Better than nothing, not good. In-sample for the net-rating line.                   |

One fix came out of these checks. The first fit used each player's team today, not the one he played for in 2025-26: R² 0.12. The stats export now records the team a player logged the most minutes for each season (`pipelines/nba/stats_export.py`). With that, R² rose to 0.27.

## Engine tests

`sim.test.ts`:

- reproducibility by seed
- the mean matches expected wins when only the games are random
- wins stay in 0–82 and the histogram counts every run
- exactly 6 playoff and 4 play-in spots per conference
- stronger rosters win more
- ranges widen with noisier projections
- the scatter decomposition

## Next

- Weight rotation players by projected minutes instead of a flat top 8. This is the likeliest gain in R².
- Widen player ranges until out-of-sample coverage reaches 80%, for example from pooled misses over more seasons.
- Hold out a season for the net-rating line when a fourth season of data exists.
