# Season simulation v1: the forecast during the season

v0 ([season-sim-v0.md](season-sim-v0.md)) simulates a season from rosters alone. It worked before opening night, but once games had been played it ignored them, and its ranges ran about 40 wins wide. v1 keeps what has happened and updates each team's strength with its results. It then plays only the games that are left. The live numbers are on `/lab#forecast` and are rebuilt from data on every deploy. The numbers below come from the build of 2026-12-08: ESPN box scores through 2026-12-07, with player history from 2001-02 and games and playoffs from 2004-05 to 2025-26.

## Model

Code: `packages/player-model/src/season.ts`; fitting and replay in `apps/trades/lib/season.ts`.

1. **Banked results.** Every win and loss so far counts as it happened. Only the games left on the schedule are simulated.
2. **Strength** is a point margin per game against an average team on a neutral floor.
   - **Prior (the roster):** final rating ≈ 0.16 × centered top-8 projected Game Score + 0.49 × last season's rating. Fitted on every finished season before this one: R² 0.44, residual ±3.5.
   - **Evidence (the results):** the opponent-adjusted margin so far, computed with the Simple Rating System (least squares net of home edge).
   - **Combined** by precision (a normal–normal update). Weight on results = (g / s²) / (1 / p² + g / s²), where g is games played, s = 13.7 is one game's spread and p = 3.5 is the prior's miss. At 23 games, results carry about three-fifths of the weight.
3. **Drift.** True strength moves during a season: injuries, trades, minutes. Drift is measured as how far ratings move between halves beyond what sampling explains (±2.7), and is added to each team's uncertainty for the rest of the season. Without it, the ranges held only 66–77% of the time on the six seasons first replayed.
4. **Games.** Each run draws every team's strength once, then plays each remaining game: the home team wins with probability Φ((home − away + 1.84) / 13.7). The home edge comes from the three seasons before; it has shrunk since the 2010s. The spread and the drift come from the five full seasons before: one game's spread has widened with scoring, from 11.0–11.8 points a season before 2016 to 13.8–14.2 since 2023, so pooling every season since 2004-05 would put it at 12.3 and make today's forecast too sure of itself. On the replays the window makes no measurable difference (forecast miss 4.73 vs 4.74 wins, postseason Brier 0.0788 vs 0.0786 averaged over checkpoints), so it was chosen for today's game.
5. **Seeds** are by wins within each conference. Ties go through the NBA's tiebreakers (NBA tiebreaker procedures, 2024-25): for two teams, head-to-head, then division leader, then division record (same division only), then conference record; for three or more, division leader first, then head-to-head among all of them, division record (all in one division), conference record. A step that splits the group restarts for each part, and whatever is still tied gets a coin flip. Banked games count toward every record. Seeds 1–6 make the playoffs and 7–10 the play-in. There are 10,000 runs and the generator is seeded.
   - Replayed with tiebreakers on the six seasons first replayed, the top-6 Brier score improves a little late in the season (0.0751 to 0.0745 at 60 games, 0.1001 to 0.0994 at 41), and earlier rows don't move.
   - Before 2015-16, division winners were seeded in the top four (top three before 2006-07). The replays seed by record throughout, so a few first-round pairings in those seasons differ from the real ones.
6. **Injuries** (from 2026-12-08). Each player listed Out or suspended on the latest ESPN injury report (`data/nba/injuries.json` from the daily refresh, else the report in `player_profiles.json`) lowers his team's strength in every game before his expected return. The amount is `rotationShift` with him gone: the drop in the top-8 projected Game Score (the next man in takes his place) at the trade slope (see Trades). A star out costs about 2–3.6 points a game. Day-to-day players are left in, since most of them play. It can't be backtested: no injury report was saved for past seasons.
7. **Rookies** (from 2026-12-08). A player with no NBA seasons has nothing to project from, so he counts for what players taken at his slot averaged as rookies (`slotGameScore`: a line in log(slot) for each round, from drafts before the season, zeros for picks who didn't play): 10.1 Game Score at No. 1, 6.6 at No. 5, 2.8 at No. 30. The slot comes from the draft data (`draft_history.json`, `recent` for drafts since 2023) or, for this June's picks, from the rookie-scale salary read back to its slot (`rookieScalePick`, Exhibit B). Second-round and undrafted players with no NBA seasons get nothing.
   - Out of sample (drafts 2010–2022, each from earlier drafts), the slot misses a rookie season by 1.95 Game Score against 2.51 for one average for everyone, and 2.82 against 4.38 for the top 10 picks.
   - The replays add each season's rookies the same way. Few rookies reach a top 8, so the replays barely moved: 7.61 to 7.63 wins of miss on opening night on the six seasons first replayed, the same after.
8. **Playoffs** (from 2026-12-07; `packages/player-model/src/postseason.ts`). After each run's regular season, the postseason is played with the strengths that run drew:
   - Play-in (from 2020-21): 7 hosts 8 and the winner is the 7 seed; 9 hosts 10; the loser of 7-8 hosts the winner of 9-10 for the 8 seed. One game each. Replays of earlier seasons play none (`SeasonModel.playIn` false): seeds 7 and 8 go straight to the first round, as they did.
   - Four rounds of best-of-seven, 2-2-1-1-1, home court to the better seed (the better record in the Finals). A series is decided by its exact win chance from the same game model, not game by game.
   - The postseason draws from its own random stream, so the regular-season numbers are unchanged (pinned by a test).

   The start screen leads with the resulting title odds, and each conference table shows them. Playoff results come from the same database (`pipelines/nba/playoffs_export.py`, `data/nba/playoffs.json`: round reached by team, every season checked as a full 16-8-4-2-1 bracket).

   **Backtest.** The same replays (below) play the postseason and are scored on how far each team got, with the Brier score against equal odds for every team (skill = 1 − Brier / equal-odds Brier; `scorePostseason`):

   | Games in | Playoffs | Round 2 | Conf. finals | Finals | Title |
   | -------: | -------: | ------: | -----------: | -----: | ----: |
   |        0 |      30% |     23% |          16% |    15% |   12% |
   |       20 |      51% |     37% |          31% |    23% |   21% |
   |       41 |      65% |     43% |          32% |    23% |   21% |
   |       60 |      77% |     50% |          37% |    27% |   23% |

   By midseason the title odds beat equal odds by about a fifth, and 13 of 17 champions were in the model's top three (all but 2010-11 Dallas, 10th; 2012-13 Miami and 2022-23 Denver, 4th; 2025-26 New York, 6th). On opening night they beat equal odds by about an eighth and had 9 of 17 in the top three: a roster alone picks a champion only loosely. On the first six seasons replayed, opening-night title odds showed no skill at all; with 17 seasons the edge is clearer.

   **Playoff rotations: tested, not yet in.** Rotations shorten in the playoffs and stars play more minutes, so a team whose strength sits in its top 3 might beat odds built on the regular season (`ROTATION_CHECK`). From 60 games in, on 272 playoff teams in the 17 replayed seasons: the most top-heavy third (top 3 = 57% of top-8 Game Score) won 0.15 rounds more than their odds said, the least top-heavy third (48%) 0.08 fewer. The slope is +0.29 ± 0.14 rounds per 10 points of share, about two standard errors from zero. Holding the odds themselves fixed it is +0.24 ± 0.14 (about 1.7), so part of it may be that strong teams are top-heavy and the odds undersell them a little. On six seasons it was +0.24 ± 0.29, inside the noise. The forecast still has no playoff term: one fitted on these same replays would be scored on the seasons it was fitted to, so it needs its own out-of-sample test first.

## Checks (all out of sample)

The same forecast was replayed on 17 finished seasons (2006-07 to 2025-26) from fixed points in the schedule. Every parameter was fitted only on seasons before the replayed one, and each forecast was scored on how that season ended. 2011-12 (66 games after the lockout), 2019-20 (stopped) and 2020-21 (72 games) are left out; 2004-05 and 2005-06 only feed the first fits. Each row covers 510 team-seasons. Until 2026-12-08 the replay had six seasons (2018-19 and 2021-22 on), because the box scores started in 2013-14.

| Games in | Forecast miss (wins) | Roster only | Record pace | 80% range held | Range width |
| -------- | -------------------- | ----------- | ----------- | -------------- | ----------- |
| 0        | 7.5                  | 7.5         | –           | 81%            | 22.9        |
| 10       | 5.9                  | 7.5         | 9.4         | 82%            | 19.3        |
| 20       | 5.0                  | 7.5         | 6.4         | 85%            | 15.7        |
| 30       | 4.3                  | 7.5         | 5.2         | 82%            | 13.1        |
| 41       | 3.6                  | 7.5         | 3.9         | 82%            | 10.7        |
| 60       | 2.2                  | 7.5         | 2.4         | 84%            | 6.7         |

How to read it:

- From 10 games in, the forecast beats both the roster alone and the record pace. Pace is today's win rate × 82, which is what most people eyeball.
- Its edge over pace is largest early, when the record is noisiest (5.9 vs 9.4 at 10 games), and fades by midseason, as it should.
- The 80% ranges hold 81–85% of the time: calibrated, leaning a little wide. They are about 16 wins wide at 20 games. Pages also show the likely range (the middle 50%), which is about half as wide.
- A tighter range would look more confident and miss more often. The width reflects real uncertainty: injuries, trades and the schedule.

## Trades

`rotationShift` turns a roster change into a change in strength. It takes the change in the team's top-8 projected Game Score and multiplies it by 0.27 rating points per point of Game Score (0.23 when the fit had only 2016-17 on). That slope comes from a fit on rosters only: last season's rating can't see who left, so it can't price a trade.

The change is only as certain as the projections of the players who enter or leave a top 8. Each one adds a miss with spread ±2.3 Game Score (the centered spread of every backtested player projection). Players who stay in both top 8s cancel out.

The trade lab then plays the rest of the season 2,000 times with the deal and 2,000 times without it, on the same draws. Shifted and unshifted runs draw the same random numbers (`z2` is drawn for every team in every run), so the difference between the two forecasts comes from the deal, not from luck. "Chance it makes you stronger" is Φ(shift / spread).

What the trade view doesn't see: fit, position, minutes beyond the top 8, and how a coach would use the new player.

## Timing

A deal made later helps fewer games. `simulateRest` takes `shiftFrom`, a date: games before it use the team's strength without the deal, and games on or after it use the strength with it. Both draw the same random numbers, so a deal that starts after the last game equals no deal, and one that starts before the first game equals the plain shift.

The calendar page uses this to price waiting. It plays a +1 point change starting today, on Dec 15, on Jan 15 and the day after the trade deadline, 2,000 runs each, and reports the wins and top-6 odds each start adds. The forecast's miss at each date comes from the backtest (miss by games played), interpolated at the games each team will have played by then. On Dec 7, 2026, a +1 point deal for a bubble team is worth about 1.6 wins today and 0.8 at the deadline, while the forecast miss narrows from ±5.2 to ±2.7 wins. Waiting buys certainty and costs games.

**Calibration.** The Brier skill says the odds beat equal odds; it doesn't say a 30% call comes true 30% of the time. The replays' odds of reaching each round are grouped into nine bands and set against how often teams got there, each band with a 90% Wilson interval (`calibration`, `wilson` in `packages/player-model/src/stats.ts`; shown on `/lab#forecast`). At midseason, 510 team-seasons × 5 rounds:

| Odds given | Calls | Average | Happened | Chance allows |
| ---------: | ----: | ------: | -------: | ------------: |
|       0–2% |  1037 |      0% |       0% |          0–0% |
|      2–10% |   482 |      5% |       5% |          3–6% |
|     10–25% |   333 |     17% |      16% |        13–20% |
|     25–40% |   172 |     32% |      33% |        28–39% |
|     40–60% |   166 |     49% |      49% |        43–56% |
|     60–75% |    95 |     67% |      66% |        58–74% |
|     75–90% |    94 |     83% |      84% |        77–89% |
|     90–98% |    69 |     94% |      97% |        92–99% |
|    98–100% |   102 |    100% |     100% |       97–100% |

All 9 bands hold the odds given, at every point from 10 games in. On the first six seasons replayed, teams given 60–90% got there about 8 points less often than the odds said; with 17 seasons that lean is gone. A team counts once per round, so its five calls are related and the intervals are somewhat too narrow.

**On the start screen.** Three more views come from the same engine:

- _How the title race got here._ From December 9, 2026 the daily refresh saves each morning's forecast (`data/nba/forecast_history.json`), and the chart draws those as they were. Before that it replays the forecast from opening night and each week since, with only the results before each date and the same model (3,000 runs a week; 10,000 for today). A replay uses today's rosters: player projections come from last season's stats and don't move, but a trade or signing since then shows up early. The chart shades the replayed dates and says so.
- _Games that matter this week._ Each game in the next seven days played out twice, once with each result banked, over 2,000 runs on the same random draws (`gameSwing`), so the gap between the two is the game's and not the dice's. Games are ranked by the top-6 odds that change hands across the whole league (half the sum of every team's gap), which counts the rivals: a 6-7 game also moves the 5 and 8 seeds. Ranked on the two teams' own swings alone, every bubble game came out at about 10 points and the ranking was noise. A cheap screen first (both teams' top-6 odds near even, a close game) picks 12 to run in full; the four that move the most are shown.
- _The likeliest bracket._ Seeds by forecast wins, each series' odds at today's strengths, the favorite through every round (`chalkBracket`). It is one path, not a forecast: the title odds are the forecast. The page says both numbers for the Finals favorite (its chance in that series, and its lower chance to get there and win it).

  The start screen's four views of the forecast are pinned to agree with each other in `apps/trades/lib/start-screen.test.ts`: the chart ends on the headline odds, the bracket's seeds are the top 8 by forecast wins, and each game's result moves at least what the two teams gain.

## Engine tests

`season.test.ts` (35 tests):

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

`postseason.test.ts` (21 tests): the Brier score and skill by stage, worked by hand; best-of-seven against the closed form, the 2-2-1-1-1 home pattern, 16-8-4-2-1 teams per round, seeds 1–6 always in and 11–15 never, seeds 1–8 straight in with no play-in (before 2020-21), the 7-8 loser's second chance, a team that wins every game always wins the title, odds that shrink round by round and sum to the slots in each; the chalk bracket's 1-8, 4-5, 3-6, 2-7 pairs, its series odds from `bestOfSeven`, and the favorite advancing; and a banked result that counts once and helps both teams' top-6 odds when they win it.

## Next

- Absences are costed one at a time, so two starters out together cost a little less than they should. Results while a player sat still count fully in his team's rating, so a team gets nothing back when he returns.
- Absences can't be checked against the past until the daily refresh has saved a season of injury reports.
- Second-round and undrafted players with no NBA seasons have no stand-in.
- Top-heavy teams beat their playoff odds by about two standard errors on 17 seasons. Next: fit a playoff term on earlier seasons only and score it on later ones.
- Seeding before 2015-16 gave division winners a top-four seed; the replays seed by record.
