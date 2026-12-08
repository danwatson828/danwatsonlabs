# Season simulation v1: the forecast during the season

v0 ([season-sim-v0.md](season-sim-v0.md)) simulates a season from rosters alone. It worked before opening night, but once games had been played it ignored them, and its ranges ran about 40 wins wide. v1 keeps what has happened and updates each team's strength with its results. It then plays only the games that are left. The live numbers are on `/lab#forecast` and are rebuilt from data on every deploy. The numbers below come from the build of 2026-12-08: ESPN box scores through 2026-12-07 (340 games played, 890 left), with history from 2013-14 to 2025-26. `pnpm --filter @dwl/trades eval` prints every one of them from the same code the site builds from (`apps/trades/scripts/eval-tables.ts`).

## Model

Code: `packages/player-model/src/season.ts`; fitting and replay in `apps/trades/lib/season.ts`.

1. **Banked results.** Every win and loss so far counts as it happened. Only the games left on the schedule are simulated.
2. **Strength** is a point margin per game against an average team on a neutral floor.
   - **Prior (the roster):** final rating ≈ 0.15 × centered top-8 projected Game Score + 0.48 × last season's rating. Fitted on every finished season before this one: R² 0.43, residual ±3.7.
   - **Evidence (the results):** the opponent-adjusted margin so far, computed with the Simple Rating System (least squares net of home edge).
   - **Combined** by precision (a normal–normal update). Weight on results = (g / s²) / (1 / p² + g / s²), where g is games played, s = 12.9 is one game's spread and p = 3.7 is the prior's miss. At about 24 games, results carry two-thirds of the weight.
3. **Drift.** True strength moves during a season: injuries, trades, minutes. Drift is measured as how far ratings move between halves beyond what sampling explains (±2.3), and is added to each team's uncertainty for the rest of the season. Without it, the ranges held only 66–77% of the time.
4. **Games.** Each run draws every team's strength once, then plays each remaining game: the home team wins with probability Φ((home − away + 1.84) / 12.9). The home edge comes from the three seasons before; it has shrunk since the 2010s.
5. **Seeds** are by wins within each conference. Ties go through the NBA's tiebreakers (NBA tiebreaker procedures, 2024-25): for two teams, head-to-head, then division leader, then division record (same division only), then conference record; for three or more, division leader first, then head-to-head among all of them, division record (all in one division), conference record. A step that splits the group restarts for each part, and whatever is still tied gets a coin flip. Banked games count toward every record. Seeds 1–6 make the playoffs and 7–10 the play-in. There are 10,000 runs and the generator is seeded.
   - Replayed with tiebreakers, the top-6 Brier score improves a little late in the season (0.0751 to 0.0745 at 60 games, 0.1001 to 0.0994 at 41), and earlier rows don't move.
6. **Injuries** (from 2026-12-08). A player who's out comes off his team's games until he's back, at a price fitted on real games.
   - **Who sat.** Past seasons: every team game each rotation player (12+ minutes a game when he played) missed, 2016-17 to 2025-26 (`pipelines/nba/games_missed_export.py`, `data/nba/games_missed.json`). The box scores list who was out only from 2022-23, so a game missed is one inside his stretch with the team that he didn't play: the whole season with one team, first to last game with each after a trade. This season: which games each player played (`data/nba/season_played.json`, from the daily ESPN box scores).
   - **What a game missed costs** is the drop in the team's top-8 projected Game Score with everyone who sat gone (`rotationLoss`; the next men in take their places), times a price per point. The price is fitted on real margins: margin = home rating − away rating + edge − price × (Game Score the home side lost − the away side's), with each season's ratings fitted alongside (`fitAbsenceCost`). On 9,840 games (the full seasons, 2016-17 to 2025-26) it's 0.233 ± 0.011 rating points per point of Game Score. Fitted only on the seasons before each replayed one, it runs 0.227 to 0.252, so it holds steady. The trade slope (see Trades) comes from a different fit, whole rosters against season ratings, and lands close at 0.26.
   - **In the forecast.** Each player listed Out or suspended on the latest ESPN injury report (`data/nba/injuries.json` from the daily refresh, else the report in `player_profiles.json`) comes off his team's games before his expected return. Players out together cost the drop with all of them gone (`absenceSteps`), which is more than adding each alone when the next men in are thin. Day-to-day players are left in, since most of them play. The replays do the same with whoever sat each team's last game before the cut, back on the day he next played. That treats the report's return dates as right, so the replays flatter the live forecast a little.
   - **Checked game by game** (`ABSENCE_CHECK`, on `/lab#forecast`): every game left after each point in the six replayed seasons, called from the strengths at that point, with each price fitted only on earlier seasons. Brier score (lower is better):

     | Games in | Games | Before | Who sat taken off | Also full-strength ratings |
     | -------: | ----: | -----: | ----------------: | -------------------------: |
     |       20 | 5,596 |  0.223 |             0.214 |                      0.214 |
     |       41 | 3,719 |  0.218 |             0.207 |                      0.207 |
     |       60 | 2,008 |  0.212 |             0.200 |                      0.200 |

     Taking off who sat cuts the Brier score by 4–6% and the log loss by 3–5%. That's what a game-day injury report is worth.

   - **Checked over whole seasons.** With who was out at each cut, the forecast's final-wins miss drops at every point but one, where it ties: 7.63 to 7.59 on opening night, 3.76 to 3.66 at midseason, 2.35 to 2.29 at 60 games. The top-6 Brier score at 60 games drops from 0.0745 to 0.0711.
   - **Full-strength ratings: tested, left out.** A team whose star missed half the season could be rated as if he hadn't, and credited when he returns. It adds nothing to the game calls (last column above), and over whole seasons it misses final wins by more. These are one-off replays with the switch flipped; the lab reruns only the game-by-game check:

     | Ratings                             | Opening night | 20 games | 41 games | 60 games | Top-6 Brier, 60 games |
     | ----------------------------------- | ------------: | -------: | -------: | -------: | --------------------: |
     | As played, no one out (before)      |          7.63 |     5.36 |     3.76 |     2.35 |                0.0745 |
     | As played, who's out (the forecast) |          7.59 |     5.34 |     3.66 |     2.29 |                0.0711 |
     | Full strength, who's out            |          7.64 |     5.41 |     3.69 |     2.34 |                0.0675 |
     | Full strength, no one out           |          7.67 |     5.47 |     3.86 |     2.48 |                0.0723 |
     | Last season's at full strength only |          7.64 |     5.36 |     3.67 |     2.30 |                0.0715 |

     The likely reason: teams that lose players keep losing them. A team's Game Score lost in its first 41 games against its last 41 correlates at r = 0.60 (240 team-seasons). Ratings as played carry that load forward; full-strength ratings throw it away. Full strength with who's out does have the best top-6 Brier score, but it misses final wins by more at every point, so it stays out.

7. **Rookies** (from 2026-12-08). A player with no NBA seasons has nothing to project from, so he counts for what players taken at his slot averaged as rookies (`slotGameScore`: a line in log(slot) for each round, from drafts before the season, zeros for picks who didn't play): 10.1 Game Score at No. 1, 6.6 at No. 5, 2.8 at No. 30. The slot comes from the draft data (`draft_history.json`, `recent` for drafts since 2023) or, for this June's picks, from the rookie-scale salary read back to its slot (`rookieScalePick`, Exhibit B). An earlier second-round pick gets his slot's average too; this June's second-round and undrafted players get nothing, since their contracts don't say where they were picked.
   - Out of sample (drafts 2010–2022, each from earlier drafts), the slot misses a rookie season by 1.95 Game Score against 2.51 for one average for everyone, and 2.82 against 4.38 for the top 10 picks.
   - The replays add each season's rookies the same way. Few rookies reach a top 8, so the replays barely move: 7.61 to 7.63 wins of miss on opening night, the same after.
8. **Playoffs** (from 2026-12-07; `packages/player-model/src/postseason.ts`). After each run's regular season, the postseason is played with the strengths that run drew:
   - Play-in: 7 hosts 8 and the winner is the 7 seed; 9 hosts 10; the loser of 7-8 hosts the winner of 9-10 for the 8 seed. One game each.
   - Four rounds of best-of-seven, 2-2-1-1-1, home court to the better seed (the better record in the Finals). A series is decided by its exact win chance from the same game model, not game by game.
   - The postseason draws from its own random stream, so the regular-season numbers are unchanged (pinned by a test).

   The start screen leads with the resulting title odds, and each conference table shows them. Playoff results come from the same database (`pipelines/nba/playoffs_export.py`, `data/nba/playoffs.json`: round reached by team, every season checked as a full 16-8-4-2-1 bracket).

   **Backtest.** The same replays (below) play the postseason and are scored on how far each team got, with the Brier score against equal odds for every team (skill = 1 − Brier / equal-odds Brier; `scorePostseason`):

   | Games in | Playoffs | Round 2 | Conf. finals | Finals | Title |
   | -------: | -------: | ------: | -----------: | -----: | ----: |
   |        0 |      28% |     19% |           7% |     4% |    0% |
   |       20 |      45% |     26% |          18% |    10% |   15% |
   |       41 |      61% |     35% |          20% |    10% |   17% |
   |       60 |      71% |     44% |          23% |    16% |   20% |

   On opening night the title odds have no skill: a roster alone can't pick a champion. By midseason they beat equal odds by about a sixth, and 4 of the 6 champions (2018-19, 2021-22, 2023-24 and 2024-25) were in the model's top three. Six seasons is a small sample. 2018-19 had no play-in, which the replay plays anyway.

   **Playoff rotations: tested, left out.** Rotations shorten in the playoffs and stars play more minutes, so a team whose strength sits in its top 3 might beat odds built on the regular season (`ROTATION_CHECK`). From 60 games in, on 96 playoff teams in the six replayed seasons: the most top-heavy third (top 3 = 56% of top-8 Game Score) won 0.14 rounds more than their odds said, the least top-heavy third (48%) 0.07 fewer. That leans the expected way, but the slope is +0.25 ± 0.29 rounds per 10 points of share, inside the noise. The forecast has no playoff term; the lab reruns the check on every build.

## Checks (all out of sample)

The same forecast was replayed on six finished seasons (2018-19 and 2021-22 to 2025-26) from fixed points in the schedule, with who was out at each point (see Injuries). Every parameter was fitted only on seasons before the replayed one, and each forecast was scored on how that season ended. 2019-20 (stopped) and 2020-21 (72 games) are left out. Each row covers 180 team-seasons.

| Games in | Forecast miss (wins) | Roster only | Record pace | 80% range held | Range width |
| -------: | -------------------: | ----------: | ----------: | -------------: | ----------: |
|        0 |                  7.6 |         7.6 |           – |            76% |        21.2 |
|       10 |                  6.1 |         7.6 |         9.3 |            83% |        19.1 |
|       20 |                  5.3 |         7.6 |         6.4 |            84% |        15.9 |
|       30 |                  4.6 |         7.6 |         5.1 |            80% |        13.3 |
|       41 |                  3.7 |         7.6 |         3.9 |            82% |        10.9 |
|       60 |                  2.3 |         7.6 |         2.6 |            86% |         6.8 |

How to read it:

- From 10 games in, the forecast beats both the roster alone and the record pace. Pace is today's win rate × 82, which is what most people eyeball.
- Its edge over pace is largest early, when the record is noisiest (6.1 vs 9.3 at 10 games), and fades by midseason, as it should.
- The 80% ranges hold 76–86% of the time, so they are close to calibrated, a little wide late in the season. They are about 16 wins wide at 20 games. Pages also show the likely range (the middle 50%), which is about half as wide.
- A tighter range would look more confident and miss more often. The width reflects real uncertainty: injuries, trades and the schedule.

## Trades

`rotationShift` turns a roster change into a change in strength. It takes the change in the team's top-8 projected Game Score and multiplies it by 0.26 rating points per point of Game Score. That slope comes from a fit on rosters only: last season's rating can't see who left, so it can't price a trade.

The change is only as certain as the projections of the players who enter or leave a top 8. Each one adds a miss with spread ±2.3 Game Score (the centered spread of every backtested player projection). Players who stay in both top 8s cancel out.

The trade lab then plays the rest of the season 2,000 times with the deal and 2,000 times without it, on the same draws. Shifted and unshifted runs draw the same random numbers (`z2` is drawn for every team in every run), so the difference between the two forecasts comes from the deal, not from luck. "Chance it makes you stronger" is Φ(shift / spread).

What the trade view doesn't see: fit, position, minutes beyond the top 8, and how a coach would use the new player.

## Timing

A deal made later helps fewer games. `simulateRest` takes `shiftFrom`, a date: games before it use the team's strength without the deal, and games on or after it use the strength with it. Both draw the same random numbers, so a deal that starts after the last game equals no deal, and one that starts before the first game equals the plain shift.

The calendar page uses this to price waiting. It plays a +1 point change starting today, on Dec 15, on Jan 15 and the day after the trade deadline, 2,000 runs each, and reports the wins and top-6 odds each start adds. The forecast's miss at each date comes from the backtest (miss by games played), interpolated at the games each team will have played by then. On Dec 7, 2026, a +1 point deal for a bubble team is worth about 1.6 wins today and 0.8 at the deadline, while the forecast miss narrows from ±5.2 to ±2.7 wins. Waiting buys certainty and costs games.

**Calibration.** The Brier skill says the odds beat equal odds; it doesn't say a 30% call comes true 30% of the time. The replays' odds of reaching each round are grouped into nine bands and set against how often teams got there, each band with a 90% Wilson interval (`calibration`, `wilson` in `packages/player-model/src/stats.ts`; shown on `/lab#forecast`). At midseason, 180 team-seasons × 5 rounds:

| Odds given | Calls | Average | Happened | Chance allows |
| ---------: | ----: | ------: | -------: | ------------: |
|       0–2% |   331 |      0% |       0% |          0–1% |
|      2–10% |   182 |      5% |       7% |         4–10% |
|     10–25% |   135 |     16% |      13% |         9–19% |
|     25–40% |    65 |     31% |      34% |        25–44% |
|     40–60% |    73 |     51% |      53% |        44–63% |
|     60–75% |    30 |     69% |      60% |        45–73% |
|     75–90% |    29 |     82% |      76% |        61–86% |
|     90–98% |    22 |     94% |     100% |       89–100% |
|    98–100% |    33 |     99% |     100% |       92–100% |

9 of 9 bands hold the odds given (9 of 9 at 10 and 30 games in, 8 of 9 at 20 and 60). Teams given 60–90% got there about 7 points less often than the odds said: a small lean toward overconfidence on favorites, inside the noise for now. A team counts once per round, so its five calls are related and the intervals are somewhat too narrow.

**On the start screen.** Three more views come from the same engine:

- _How the title race got here._ From December 9, 2026 the daily refresh saves each morning's forecast (`data/nba/forecast_history.json`), and the chart draws those as they were. Before that it replays the forecast from opening night and each week since, with only the results before each date and the same model (3,000 runs a week; 10,000 for today). A replay uses today's rosters: player projections come from last season's stats and don't move, but a trade or signing since then shows up early. The chart shades the replayed dates and says so.
- _Games that matter this week._ Each game in the next seven days played out twice, once with each result banked, over 2,000 runs on the same random draws (`gameSwing`), so the gap between the two is the game's and not the dice's. Games are ranked by the top-6 odds that change hands across the whole league (half the sum of every team's gap), which counts the rivals: a 6-7 game also moves the 5 and 8 seeds. Ranked on the two teams' own swings alone, every bubble game came out at about 10 points and the ranking was noise. A cheap screen first (both teams' top-6 odds near even, a close game) picks 12 to run in full; the four that move the most are shown.
- _The likeliest bracket._ Seeds by forecast wins, each series' odds at today's strengths, the favorite through every round (`chalkBracket`). It is one path, not a forecast: the title odds are the forecast. The page says both numbers for the Finals favorite (its chance in that series, and its lower chance to get there and win it).

  The start screen's four views of the forecast are pinned to agree with each other in `apps/trades/lib/start-screen.test.ts`: the chart ends on the headline odds, the bracket's seeds are the top 8 by forecast wins, and each game's result moves at least what the two teams gain.

## Engine tests

`season.test.ts` (41 tests):

- records and the home edge
- SRS recovers exact ratings and credits a hard schedule
- the normal table and the normal–normal update, including before any games
- win probability: home edge and symmetry
- banked wins stay banked; only games left are added; same seed, same result
- expected wins match when strength is known
- six playoff and four play-in teams per conference
- a shift on the same draws moves only what it touches
- drift widens the range of every team with games left
- `splitAt`, `fitLinear` and `driftBetweenHalves` on constructed data
- `rotationShift`: no change, a bumped 8th man, a lost starter, and the chance it helps
- a shift that starts later: equal to the plain shift before the first game, to no shift after the last, and in between halfway
- tiebreakers: head-to-head first for two teams; a division leader over a team that isn't; division record before conference record in one division; conference record across divisions; for three, the division leader first and then head-to-head for the other two; and a coin flip when nothing separates them
- absences: a player out costs his team wins in the games before he's back, nothing once he's back before the first game, and less when he's back halfway
- `rotationLoss` and `absenceSteps`: a lost player's Game Score less the next man in's; two starters out together cost more than each alone; each stretch is charged for who is still out in it
- `srs` with who sat taken out recovers full-strength ratings, and `fitAbsenceCost` recovers a known price from margins built with it

`postseason.test.ts` (19 tests): the Brier score and skill by stage, worked by hand; best-of-seven against the closed form, the 2-2-1-1-1 home pattern, 16-8-4-2-1 teams per round, seeds 1–6 always in and 11–15 never, the 7-8 loser's second chance, a team that wins every game always wins the title, odds that shrink round by round and sum to the slots in each; the chalk bracket's 1-8, 4-5, 3-6, 2-7 pairs, its series odds from `bestOfSeven`, and the favorite advancing; and a banked result that counts once and helps both teams' top-6 odds when they win it.

## Next

- Who sat counts every game a player didn't play, so a coach's decision counts as an absence. Before 2022-23 the data can't tell them apart.
- Injury report return dates are taken at face value. The daily refresh saves each morning's report (`injuries.json` in git history), so after a season they can be checked against when players really came back.
- A rating at full strength, less each team's own expected injury load, might beat both versions above. Not tried yet.
- This June's second-round and undrafted players have no stand-in.
