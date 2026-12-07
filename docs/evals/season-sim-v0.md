# Season simulation v0

What it is, how it was checked, and where it's weak. The live numbers are on `/lab`, rebuilt from data on every deploy. The ones below are from the build of 2026-12-07 (box scores 2013-14 to 2025-26, through 2026-06-13).

## Model

One simulated season, for every team at once (`packages/player-model/src/sim.ts`):

1. Each team's top 8 projected players. Each player's level is his projection plus a miss drawn at random from the projection's real backtest misses: 3,204 player-seasons, 2016-17 to 2025-26, each projected only from seasons before it. This is a bootstrap, not an assumed bell curve. The misses are centered on zero (see below).
2. The rotation total, measured against the league average that season, maps to net rating with a fitted line, plus normal noise for the scatter the player misses don't already explain. See `extraScatter`: the line's residuals already contain those misses, so adding the line's full scatter would count them twice.
3. Net rating maps to wins with a second fitted line. The 82 games are played as coin flips at that win rate.
4. Teams are ranked within each conference, ties broken at random. Seeds 1–6 make the playoffs, 7–10 the play-in.

The generator is seeded (Mulberry32). The same seed and run count reproduce a result exactly. The trade builder runs the league with and without a deal on the same seed (common random numbers), so the difference reflects the deal and not the dice.

## Checks (all out of sample)

| Check                                                  | Result                                                     | Reading                                                                              |
| ------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Player projection, 2025-26, with age curve             | MAE 2.19 Game Score vs 2.35 repeating last season          | A small edge.                                                                        |
| Player projection, 2018-19 to 2025-26, no age curve    | Ties repeating last season (1.94–2.28 vs 1.91–2.35)        | **No edge without aging.** Better in the two latest seasons, slightly worse in four. |
| 80% range, rolling origin, 8 seasons                   | 79% inside on average (74%–83% by season)                  | Calibrated. Each season tested against a range set only from the seasons before it.  |
| Wins from net rating, 390 team-seasons                 | R² 0.93, ±3.2 wins                                         | Solid; a known near-linear relation.                                                 |
| Rotation strength → net rating, 300 team-seasons       | R² 0.25, slope 0.22 net per Game Score, ±4.3               | **Weak.** A sum of 8 players' Game Score misses fit, defense and injuries.           |
| Retro: team wins, lines fitted on earlier seasons only | 2025-26: 9.9 wins off vs 11.6 guessing 41; 6.2–9.9 by year | Better than guessing 41 in 7 of 8 seasons, never by much.                            |

## Fixes these checks produced

- **Player team by season.** The first fit used each player's team today: R² 0.12. The stats export now records the team a player logged the most minutes for each season.
- **More history.** One season of misses set the first ranges, and they covered 67% out of sample. The data now runs from 2013-14, ranges pool every earlier season's misses, and rolling-origin coverage is 79% (`model.test.ts` holds it between 77% and 83%).
- **Minutes from the latest season.** A 3-2-1 average of minutes lost to simply repeating last season (2.10 vs 2.05 miss, pooled 2016-17 to 2025-26). Last season's minutes per game, with the 3-2-1 per-minute rates: 2.04. Roles change faster than skill.
- **Strength against the league that season.** Game Score levels drift with the era while net rating always averages zero, so pooling raw sums across seasons blurred the fit (R² 0.18). Centered by season: 0.25.
- **Centered misses.** Misses average above zero only because players who slump lose minutes and drop out of the backtest; uncentered, every simulated team gained about 2–3 wins.
- **Age curve window.** Birth dates come from this season's contracts, so in older seasons only players who lasted have an age; a curve fitted on them says players age better than they do. It's fitted on the last two season pairs only.

## Tried and not adopted

| Strength measure (same 300 team-seasons, centered) | R²    | Why not                                             |
| -------------------------------------------------- | ----- | --------------------------------------------------- |
| Top 8, summed                                      | 0.251 | In use                                              |
| Top 5, summed                                      | 0.281 | A trade for the 6th–8th man would count for nothing |
| Top 10, summed                                     | 0.207 | Worse                                               |
| Everyone, capped at 240 minutes a game             | 0.258 | About the same as top 8, more moving parts          |

## Engine tests

`sim.test.ts`:

- reproducibility by seed
- the mean matches expected wins when only the games are random
- wins stay in 0–82 and the histogram counts every run
- exactly 6 playoff and 4 play-in spots per conference
- stronger rosters win more
- ranges widen with noisier projections
- the scatter decomposition
- the 240-minute cap

## Next

- Rookies have no projection, so a team built on a rookie looks weak. A draft-slot prior would help.
- Players who change teams mid-season count for the team they played most for; a real preseason forecast wouldn't know that. Rebuild the retro from opening-night rosters.
- An age curve fitted on every player needs birth dates for players no longer under contract.
