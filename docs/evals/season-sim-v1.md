# Season simulation v1: the forecast during the season

v0 ([season-sim-v0.md](season-sim-v0.md)) simulates a season from rosters alone. It worked before opening night, but once games had been played it ignored them, and its ranges ran about 40 wins wide. v1 keeps what has happened and updates each team's strength with its results. It then plays only the games that are left. The live numbers are on `/lab#forecast` and are rebuilt from data on every deploy. The numbers below come from the build of 2026-12-08: ESPN box scores through 2026-12-07, with player history from 2001-02 and games and playoffs from 2004-05 to 2025-26.

## Model

Code: `packages/player-model/src/season.ts`; fitting and replay in `apps/trades/lib/season.ts`.

1. **Banked results.** Every win and loss so far counts as it happened. Only the games left on the schedule are simulated.
2. **Strength** is a point margin per game against an average team on a neutral floor.
   - **Prior (the roster):** final rating ≈ 0.16 × centered top-8 projected Game Score + 0.49 × last season's rating. Fitted on every finished season before this one: R² 0.43, residual ±3.5. A final rating carries the luck of its own 82 games (±1.4), which the simulation draws again, so the prior's uncertainty about true strength is ±3.2 (√(3.5² − 1.4²); see "Who wins one game").
   - **Evidence (the results):** the opponent-adjusted margin so far, computed with the Simple Rating System (least squares net of home edge).
   - **Combined** by precision (a normal–normal update). Weight on results = (g / s²) / (1 / p² + g / s²), where g is games played, s = 13.7 is one game's margin spread and p = 3.2 is the prior's uncertainty. At 23 games, results carry a little over half of the weight.
3. **Drift.** True strength moves during a season: injuries, trades, minutes. Drift is measured as how far ratings move between halves beyond what sampling explains (±2.7), and is added to each team's uncertainty for the rest of the season. Without it, the ranges held only 66–77% of the time on the six seasons first replayed.
4. **Games.** Each run draws every team's strength once, then plays each remaining game: the home team wins with probability Φ((home − away + 1.84) / 12.6). The home edge comes from the three seasons before; it has shrunk since the 2010s. 12.6 is the spread that decides who wins, fitted on winners (`fitWinSd`); one game's margin spread, 13.7, is wider, because blowouts widen margins without changing who won (see "Who wins one game"). Both spreads and the drift come from the five full seasons before: the margin spread has widened with scoring, from 11.0–11.8 points a season before 2016 to 13.8–14.2 since 2023, so pooling every season since 2004-05 would put it at 12.3 and make today's forecast too sure of itself. On the replays the window made no measurable difference (forecast miss 4.73 vs 4.74 wins, postseason Brier 0.0788 vs 0.0786 averaged over checkpoints, measured before the who-wins spread), so it was chosen for today's game.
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
   |        0 |      29% |     22% |          16% |    15% |   13% |
   |       20 |      51% |     36% |          30% |    23% |   21% |
   |       41 |      65% |     44% |          33% |    23% |   23% |
   |       60 |      77% |     51% |          38% |    28% |   24% |

   By midseason the title odds beat equal odds by almost a quarter, and 13 of 17 champions were in the model's top three (all but 2010-11 Dallas, 9th; 2012-13 Miami, 4th; 2022-23 Denver, 6th; 2025-26 New York, 8th). On opening night they beat equal odds by about an eighth and had 8 of 17 in the top three: a roster alone picks a champion only loosely. On the first six seasons replayed, opening-night title odds showed no skill at all; with 17 seasons the edge is clearer.

   **Playoff rotations: tested, not yet in.** Rotations shorten in the playoffs and stars play more minutes, so a team whose strength sits in its top 3 might beat odds built on the regular season (`ROTATION_CHECK`). From 60 games in, on 272 playoff teams in the 17 replayed seasons: the most top-heavy third (top 3 = 57% of top-8 Game Score) won 0.14 rounds more than their odds said, the least top-heavy third (48%) 0.07 fewer. The slope is +0.27 ± 0.14 rounds per 10 points of share, just under two standard errors from zero (1.99; 2.1 before games were decided at the who-wins spread). Holding the odds themselves fixed it is +0.23 ± 0.14 (about 1.7), so part of it may be that strong teams are top-heavy and the odds undersell them a little. On six seasons it was +0.24 ± 0.29, inside the noise. The forecast still has no playoff term: one fitted on these same replays would be scored on the seasons it was fitted to, so it needs its own out-of-sample test first.

## Who wins one game (2026-12-08)

The model bake-off (`docs/evals/model-bakeoff.md`, round 3) found a ridge regression on six season-level inputs beating the preseason forecast by 0.13 wins (7.38 vs 7.51, 95% range −0.26 to −0.01). The same six inputs in the prior gained under 0.03, so the inputs weren't the reason. The forecast's preseason wins were too close to 41: actual wins sat 1.11 times as far out (slope of actual on forecast over 16 seasons), though the prior rating itself was on target (slope 0.99 against the final rating). Two steps did it:

- **Who wins is surer than the margin.** Each game was decided at Φ(gap / 13.7), the margin spread. A probit fit of every winner on the two final ratings plus the edge (`fitWinSd`, maximum likelihood, five seasons pooled) gives 12.6 today, 1.0 to 1.6 points under the margin spread in every window since 2006-07: blowouts and garbage time widen margins without changing who won. The margin spread stays where it belongs, in how much one result says about a rating (the update, the drift).
- **The prior counted luck twice.** Its miss (±3.5) is measured against final ratings, and a final rating carries the luck of its 82 games (variance = margin spread² ÷ games, ±1.4). The simulation draws that luck again game by game. Taking it out leaves ±3.2 for true strength.

Scored in the Python mirror (exact expectations; the bake-off's rows, 16 seasons from 2007-08; 95% ranges from the paired bootstrap):

| Change                | Preseason miss | vs before              | In season | vs before              |
| --------------------- | -------------: | ---------------------- | --------: | ---------------------- |
| Before                |           7.51 |                        |      4.17 |                        |
| Who-wins spread       |           7.44 | −0.07 (−0.13 to −0.01) |      4.15 | −0.03 (−0.06 to +0.01) |
| Both (shipped)        |           7.44 | −0.07 (−0.14 to −0.01) |      4.14 | −0.03 (−0.06 to +0.01) |
| Both + the six inputs |           7.37 | −0.13 (−0.24 to −0.03) |      4.14 | −0.03 (−0.07 to +0.00) |

The spread alone does most of the work on the miss. The prior without the rating's luck does little to the miss (−0.01) but keeps the ranges honest: with the spread alone, the replay's 80% ranges held 83–86% and the opening-night range widened to 24.6 wins; with both, 82–86% and 23.1 (before either, 81–85% and 22.9). The six inputs on top gain another 0.06, with a range from −0.16 to +0.04 against the shipped model, inside the noise, so they aren't in. Seven variants were scored on these seasons before choosing (bake-off doc, "Selection"), so part of the gain is selection.

## Checks (all out of sample)

The same forecast was replayed on 17 finished seasons (2006-07 to 2025-26) from fixed points in the schedule. Every parameter was fitted only on seasons before the replayed one, and each forecast was scored on how that season ended. 2011-12 (66 games after the lockout), 2019-20 (stopped) and 2020-21 (72 games) are left out; 2004-05 and 2005-06 only feed the first fits. Each row covers 510 team-seasons. Until 2026-12-08 the replay had six seasons (2018-19 and 2021-22 on), because the box scores started in 2013-14.

| Games in | Forecast miss (wins) | Roster only | Record pace | 80% range held | Range width |
| -------- | -------------------- | ----------- | ----------- | -------------- | ----------- |
| 0        | 7.4                  | 7.4         | –           | 82%            | 23.1        |
| 10       | 5.9                  | 7.4         | 9.4         | 83%            | 20.0        |
| 20       | 5.0                  | 7.4         | 6.4         | 86%            | 16.4        |
| 30       | 4.3                  | 7.4         | 5.2         | 84%            | 13.6        |
| 41       | 3.5                  | 7.4         | 3.9         | 83%            | 11.0        |
| 60       | 2.2                  | 7.4         | 2.4         | 86%            | 6.8         |

How to read it:

- From 10 games in, the forecast beats both the roster alone and the record pace. Pace is today's win rate × 82, which is what most people eyeball.
- Its edge over pace is largest early, when the record is noisiest (5.9 vs 9.4 at 10 games), and fades by midseason, as it should.
- The 80% ranges hold 82–86% of the time: calibrated, leaning a little wide. They are about 16 wins wide at 20 games. Pages also show the likely range (the middle 50%), which is about half as wide.
- A tighter range would look more confident and miss more often. The width reflects real uncertainty: injuries, trades and the schedule.

## Trades

`rotationShift` turns a roster change into a change in strength. It takes the change in the team's top-8 projected Game Score and multiplies it by 0.27 rating points per point of Game Score (0.23 when the fit had only 2016-17 on). That slope comes from a fit on rosters only: last season's rating can't see who left, so it can't price a trade.

The change is only as certain as the projections of the players who enter or leave a top 8. Each one adds a miss with spread ±2.3 Game Score (the centered spread of every backtested player projection). Players who stay in both top 8s cancel out.

The trade lab then plays the rest of the season 2,000 times with the deal and 2,000 times without it, on the same draws. Shifted and unshifted runs draw the same random numbers (`z2` is drawn for every team in every run), so the difference between the two forecasts comes from the deal, not from luck. "Chance it makes you stronger" is Φ(shift / spread).

What the trade view doesn't see: fit, position, minutes beyond the top 8, and how a coach would use the new player.

## Timing

A deal made later helps fewer games. `simulateRest` takes `shiftFrom`, a date: games before it use the team's strength without the deal, and games on or after it use the strength with it. Both draw the same random numbers, so a deal that starts after the last game equals no deal, and one that starts before the first game equals the plain shift.

The calendar page uses this to price waiting. It plays a +1 point change starting today, on Dec 15, on Jan 15 and the day after the trade deadline, 2,000 runs each, and reports the wins and top-6 odds each start adds. The forecast's miss at each date comes from the backtest (miss by games played), interpolated at the games each team will have played by then. On Dec 8, 2026, a +1 point deal for a bubble team is worth about 1.6 wins today and 0.7–0.8 at the deadline, while the forecast miss narrows from ±4.8 to ±2.5 wins. Waiting buys certainty and costs games.

**Calibration.** The Brier skill says the odds beat equal odds; it doesn't say a 30% call comes true 30% of the time. The replays' odds of reaching each round are grouped into nine bands and set against how often teams got there, each band with a 90% Wilson interval (`calibration`, `wilson` in `packages/player-model/src/stats.ts`; shown on `/lab#forecast`). At midseason, 510 team-seasons × 5 rounds:

| Odds given | Calls | Average | Happened | Chance allows |
| ---------: | ----: | ------: | -------: | ------------: |
|       0–2% |  1067 |      0% |       0% |          0–1% |
|      2–10% |   462 |      5% |       4% |          3–6% |
|     10–25% |   316 |     16% |      16% |        13–20% |
|     25–40% |   175 |     32% |      31% |        26–37% |
|     40–60% |   170 |     50% |      50% |        44–56% |
|     60–75% |    90 |     68% |      69% |        60–76% |
|     75–90% |   100 |     83% |      83% |        76–88% |
|     90–98% |    68 |     95% |      99% |       94–100% |
|    98–100% |   102 |    100% |      99% |       96–100% |

All 9 bands hold the odds given at midseason, and 44 of 45 across the five points from 10 games in. The miss: at 10 games, teams given under 2% (0.5% on average) never got there, 0 of 780, so the earliest long shots get a little too much. An honest forecast misses about 1 band in 10. On the first six seasons replayed, teams given 60–90% got there about 8 points less often than the odds said; with 17 seasons that lean is gone. A team counts once per round, so its five calls are related and the intervals are somewhat too narrow.

**On the start screen.** Three more views come from the same engine:

- _How the title race got here._ From December 9, 2026 the daily refresh saves each morning's forecast (`data/nba/forecast_history.json`), and the chart draws those as they were. Before that it replays the forecast from opening night and each week since, with only the results before each date and the same model (3,000 runs a week; 10,000 for today). A replay uses today's rosters: player projections come from last season's stats and don't move, but a trade or signing since then shows up early. The chart shades the replayed dates and says so.
- _Games that matter this week._ Each game in the next seven days played out twice, once with each result banked, over 2,000 runs on the same random draws (`gameSwing`), so the gap between the two is the game's and not the dice's. Games are ranked by the top-6 odds that change hands across the whole league (half the sum of every team's gap), which counts the rivals: a 6-7 game also moves the 5 and 8 seeds. Ranked on the two teams' own swings alone, every bubble game came out at about 10 points and the ranking was noise. A cheap screen first (both teams' top-6 odds near even, a close game) picks 12 to run in full; the four that move the most are shown.
- _The likeliest bracket._ Seeds by forecast wins, each series' odds at today's strengths, the favorite through every round (`chalkBracket`). It is one path, not a forecast: the title odds are the forecast. The page says both numbers for the Finals favorite (its chance in that series, and its lower chance to get there and win it).

  The start screen's four views of the forecast are pinned to agree with each other in `apps/trades/lib/start-screen.test.ts`: the chart ends on the headline odds, the bracket's seeds are the top 8 by forecast wins, and each game's result moves at least what the two teams gain.

## Engine tests

`season.test.ts` (39 tests):

- records and the home edge
- SRS recovers exact ratings and credits a hard schedule
- the normal table and the normal–normal update, including before any games
- win probability: home edge and symmetry
- `fitWinSd`: recovers the spread winners were drawn with; comes out under the margin spread when blowouts widen margins but not who wins; stays at its floor when every favorite wins. `winSpread` uses it where fitted, else the margin spread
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

`postseason.test.ts` (23 tests): the Brier score and skill by stage, worked by hand; best-of-seven against the closed form, the 2-2-1-1-1 home pattern, 16-8-4-2-1 teams per round, seeds 1–6 always in and 11–15 never, seeds 1–8 straight in with no play-in (before 2020-21), the 7-8 loser's second chance, a team that wins every game always wins the title, odds that shrink round by round and sum to the slots in each; the chalk bracket's 1-8, 4-5, 3-6, 2-7 pairs, its series odds from `bestOfSeven`, and the favorite advancing; a banked result that counts once and helps both teams' top-6 odds when they win it; and every game, regular season and playoffs, and every bracket series decided at the who-wins spread, however wide the margin spread.

## Next

- Absences are costed one at a time, so two starters out together cost a little less than they should. Results while a player sat still count fully in his team's rating, so a team gets nothing back when he returns.
- Absences can't be checked against the past until the daily refresh has saved a season of injury reports.
- Second-round and undrafted players with no NBA seasons have no stand-in.
- Top-heavy teams beat their playoff odds by just under two standard errors on 17 seasons. Next: fit a playoff term on earlier seasons only and score it on later ones.
- Last season's win% and margin and the roster's years and youth gain about 0.06 wins on the preseason prior, inside the noise. Worth rescoring once more seasons are in.
- Seeding before 2015-16 gave division winners a top-four seed; the replays seed by record.
