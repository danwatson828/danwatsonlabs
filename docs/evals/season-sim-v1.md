# Season simulation v1: the forecast during the season

v0 ([season-sim-v0.md](season-sim-v0.md)) simulates a season from rosters alone. It worked before opening night, but once games had been played it ignored them, and its ranges ran about 40 wins wide. v1 keeps what has happened and updates each team's strength with its results. It then plays only the games that are left. The live numbers are on `/lab#forecast` and are rebuilt from data on every deploy. The numbers below come from the build of 2026-12-08: ESPN box scores through 2026-12-07 (340 games played, 890 left), with player history from 2001-02 and games and playoffs from 2004-05 to 2025-26. `pnpm --filter @dwl/trades eval` prints every one of them from the same code the site builds from (`apps/trades/scripts/eval-tables.ts`).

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
6. **Injuries** (from 2026-12-08). A player who's out comes off his team's games until he's back, at a price fitted on real games.
   - **Who sat.** Past seasons: every team game each rotation player (12+ minutes a game when he played) missed, 2016-17 to 2025-26 (`pipelines/nba/games_missed_export.py`, `data/nba/games_missed.json`). The box scores list who was out only from 2022-23, so a game missed is one inside his stretch with the team that he didn't play: the whole season with one team, first to last game with each after a trade. This season: which games each player played (`data/nba/season_played.json`, from the daily ESPN box scores).
   - **What a game missed costs** is the drop in the team's top-8 projected Game Score with everyone who sat gone (`rotationLoss`; the next men in take their places), times a price per point. The price is fitted on real margins: margin = home rating − away rating + edge − price × (Game Score the home side lost − the away side's), with each season's ratings fitted alongside (`fitAbsenceCost`). On 9,840 games (the full seasons, 2016-17 to 2025-26) it's 0.233 ± 0.011 rating points per point of Game Score. Fitted only on the seasons before each replayed one, it runs 0.225 to 0.251, so it holds steady (2016-17, with no season before it, gets none). The trade slope (see Trades) comes from a different fit, whole rosters against season ratings, and lands close at 0.27.
   - **In the forecast.** Each player listed Out or suspended on the latest ESPN injury report (`data/nba/injuries.json` from the daily refresh, else the report in `player_profiles.json`) comes off his team's games before his expected return. Players out together cost the drop with all of them gone (`absenceSteps`), which is more than adding each alone when the next men in are thin. Day-to-day players are left in, since most of them play. The replays do the same with whoever sat each team's last game before the cut, back on the day he next played. That treats the report's return dates as right, so the replays flatter the live forecast a little.
   - **Checked game by game** (`ABSENCE_CHECK`, on `/lab#forecast`): every game left after each point in the eight replayed seasons with who-sat data (2016-17 on), called from the strengths at that point, with each price fitted only on earlier seasons. Brier score (lower is better):

     | Games in | Games | Before | Who sat taken off | Also full-strength ratings |
     | -------: | ----: | -----: | ----------------: | -------------------------: |
     |       20 | 7,461 |  0.222 |             0.215 |                      0.215 |
     |       41 | 4,955 |  0.218 |             0.209 |                      0.209 |
     |       60 | 2,679 |  0.213 |             0.202 |                      0.202 |

     Taking off who sat cuts the Brier score by 3–5% and the log loss by 3–4%. That's what a game-day injury report is worth.

   - **Checked over whole seasons** (one-off replays on the six seasons 2018-19 and 2021-22 on, before the longer history and the who-wins spread). With who was out at each cut, the forecast's final-wins miss drops at every point but one, where it ties: 7.63 to 7.59 on opening night, 3.76 to 3.66 at midseason, 2.35 to 2.29 at 60 games. The top-6 Brier score at 60 games drops from 0.0745 to 0.0711.
   - **Full-strength ratings: tested, left out.** A team whose star missed half the season could be rated as if he hadn't, and credited when he returns. It adds nothing to the game calls (last column above), and over whole seasons it misses final wins by more. These are one-off replays with the switch flipped; the lab reruns only the game-by-game check:

     | Ratings                             | Opening night | 20 games | 41 games | 60 games | Top-6 Brier, 60 games |
     | ----------------------------------- | ------------: | -------: | -------: | -------: | --------------------: |
     | As played, no one out (before)      |          7.63 |     5.36 |     3.76 |     2.35 |                0.0745 |
     | As played, who's out (the forecast) |          7.59 |     5.34 |     3.66 |     2.29 |                0.0711 |
     | Full strength, who's out            |          7.64 |     5.41 |     3.69 |     2.34 |                0.0675 |
     | Full strength, no one out           |          7.67 |     5.47 |     3.86 |     2.48 |                0.0723 |
     | Last season's at full strength only |          7.64 |     5.36 |     3.67 |     2.30 |                0.0715 |

     The likely reason: teams that lose players keep losing them. A team's Game Score lost in its first 41 games against its last 41 correlates at r = 0.59 (240 team-seasons). Ratings as played carry that load forward; full-strength ratings throw it away. Full strength with who's out does have the best top-6 Brier score, but it misses final wins by more at every point, so it stays out.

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
   |        0 |      30% |     23% |          17% |    16% |   12% |
   |       20 |      51% |     37% |          30% |    24% |   21% |
   |       41 |      66% |     43% |          32% |    23% |   22% |
   |       60 |      78% |     51% |          38% |    28% |   24% |

   By midseason the title odds beat equal odds by a little over a fifth, and 13 of 17 champions were in the model's top three (all but 2010-11 Dallas, 9th; 2012-13 Miami and 2022-23 Denver, 4th; 2025-26 New York, 6th). On opening night they beat equal odds by about an eighth and had 8 of 17 in the top three: a roster alone picks a champion only loosely. On the first six seasons replayed, opening-night title odds showed no skill at all; with 17 seasons the edge is clearer.

   **Playoff rotations: tested, not yet in.** Rotations shorten in the playoffs and stars play more minutes, so a team whose strength sits in its top 3 might beat odds built on the regular season (`ROTATION_CHECK`). From 60 games in, on 272 playoff teams in the 17 replayed seasons: the most top-heavy third (top 3 = 57% of top-8 Game Score) won 0.14 rounds more than their odds said, the least top-heavy third (48%) 0.07 fewer. The slope is +0.27 ± 0.14 rounds per 10 points of share, just under two standard errors from zero (2.0 rounded; 2.1 before games were decided at the who-wins spread). Holding the odds themselves fixed it is +0.23 ± 0.14 (about 1.7), so part of it may be that strong teams are top-heavy and the odds undersell them a little. On six seasons it was +0.24 ± 0.29, inside the noise. The forecast still has no playoff term: one fitted on these same replays would be scored on the seasons it was fitted to, so it needs its own out-of-sample test first.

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

The spread alone does most of the work on the miss. The prior without the rating's luck does little to the miss (−0.01) but keeps the ranges honest. In the app's replay (with who was out, as below), the 80% ranges held 83–86% with the spread alone, 81–86% with both, and 80–85% with neither. The postseason odds score a little better with both (Brier 0.0782 against 0.0784, averaged over the checkpoints; better at 5 of 6), and the game-by-game calls don't move. The calibration bands hold less often, 39 of 45 against 44 of 45 (see Calibration). The six inputs on top gain another 0.06, with a range from −0.16 to +0.04 against the shipped model, inside the noise, so they aren't in. Seven variants were scored on these seasons before choosing (bake-off doc, "Selection"), so part of the gain is selection.

## Checks (all out of sample)

The same forecast was replayed on 17 finished seasons (2006-07 to 2025-26) from fixed points in the schedule, with who was out at each point from 2016-17 on (see Injuries; there's no who-sat data before). Every parameter was fitted only on seasons before the replayed one, and each forecast was scored on how that season ended. 2011-12 (66 games after the lockout), 2019-20 (stopped) and 2020-21 (72 games) are left out; 2004-05 and 2005-06 only feed the first fits. Each row covers 510 team-seasons. Until 2026-12-08 the replay had six seasons (2018-19 and 2021-22 on), because the box scores started in 2013-14.

| Games in | Forecast miss (wins) | Roster only | Record pace | 80% range held | Range width |
| -------- | -------------------- | ----------- | ----------- | -------------- | ----------- |
| 0        | 7.4                  | 7.4         | –           | 81%            | 23.1        |
| 10       | 5.8                  | 7.4         | 9.4         | 83%            | 20.0        |
| 20       | 5.0                  | 7.4         | 6.4         | 86%            | 16.4        |
| 30       | 4.3                  | 7.4         | 5.2         | 84%            | 13.6        |
| 41       | 3.5                  | 7.4         | 4.0         | 84%            | 11.0        |
| 60       | 2.2                  | 7.4         | 2.4         | 86%            | 6.8         |

How to read it:

- From 10 games in, the forecast beats both the roster alone and the record pace. Pace is today's win rate × 82, which is what most people eyeball.
- Its edge over pace is largest early, when the record is noisiest (5.8 vs 9.4 at 10 games), and fades by midseason, as it should.
- The 80% ranges hold 81–86% of the time: calibrated, leaning a little wide. They are about 16 wins wide at 20 games. Pages also show the likely range (the middle 50%), which is about half as wide.
- A tighter range would look more confident and miss more often. The width reflects real uncertainty: injuries, trades and the schedule.

## Rest (2027-01-01)

Does the second night of a back-to-back matter, beyond what the home edge already holds?

- **Cost.** 2.7 points going into 2026-27 by the database fit, and growing: 1.4 in 2016, 2.6 in 2025 by the app's own fit (`restBefore`, five full seasons, the same least squares as an absence's cost). It includes stars who sit those nights.
- **Single games: kept.** Replayed on eight seasons, each with a cost fitted on earlier seasons only. Log loss, lower is better:

| Games in | Games | No rest | Rest   | Better in | Who sat known | Plus rest | Better in |
| -------- | ----- | ------- | ------ | --------- | ------------- | --------- | --------- |
| 20       | 7,461 | 0.6355  | 0.6330 | 8 of 8    | 0.6183        | 0.6166    | 7 of 8    |
| 30       | 6,263 | 0.6317  | 0.6300 | 7 of 8    | 0.6124        | 0.6115    | 6 of 8    |
| 41       | 4,955 | 0.6262  | 0.6245 | 7 of 8    | 0.6041        | 0.6031    | 5 of 8    |
| 60       | 2,679 | 0.6144  | 0.6116 | 7 of 8    | 0.5880        | 0.5859    | 5 of 8    |

- **Final wins: dropped.** In the full replay the average miss didn't improve (4.96 to 4.97 wins at 20 games, 3.48 to 3.49 at 41, 2.159 to 2.156 at 60). Teams have similar numbers of back-to-backs, so it evens out. The season forecast leaves rest out.

## Trades

`rotationShift` turns a roster change into a change in strength. It takes the change in the team's top-8 projected Game Score and multiplies it by 0.27 rating points per point of Game Score (0.23 when the fit had only 2016-17 on). That slope comes from a fit on rosters only: last season's rating can't see who left, so it can't price a trade.

The change is only as certain as the projections of the players who enter or leave a top 8. Each one adds a miss with spread ±2.3 Game Score (the centered spread of every backtested player projection) before he plays, narrowing to ±2.05 once he has 20 games ([team-fit-v0](team-fit-v0.md)). Players who stay in both top 8s cancel out.

The trade lab then plays the rest of the season 2,000 times with the deal and 2,000 times without it, on the same draws. Shifted and unshifted runs draw the same random numbers (`z2` is drawn for every team in every run), so the difference between the two forecasts comes from the deal, not from luck. "Chance it makes you stronger" is Φ(shift / spread).

What the trade numbers don't count: fit (shown beside them, see [team-fit-v0.md](team-fit-v0.md)), position, minutes beyond the top 8, and how a coach would use the new player.

## Timing

A deal made later helps fewer games. `simulateRest` takes `shiftFrom`, a date: games before it use the team's strength without the deal, and games on or after it use the strength with it. Both draw the same random numbers, so a deal that starts after the last game equals no deal, and one that starts before the first game equals the plain shift.

The calendar page uses this to price waiting. It plays a +1 point change starting today, on Dec 15, on Jan 15 and the day after the trade deadline, 2,000 runs each, and reports the wins and top-6 odds each start adds. The forecast's miss at each date comes from the backtest (miss by games played), interpolated at the games each team will have played by then. On Dec 8, 2026, a +1 point deal for a bubble team is worth about 1.6 wins today and 0.7–0.8 at the deadline, while the forecast miss narrows from ±4.8 to ±2.5 wins. Waiting buys certainty and costs games.

**Calibration.** The Brier skill says the odds beat equal odds; it doesn't say a 30% call comes true 30% of the time. The replays' odds of reaching each round are grouped into nine bands and set against how often teams got there, each band with a 90% Wilson interval (`calibration`, `wilson` in `packages/player-model/src/stats.ts`; shown on `/lab#forecast`). At midseason, 510 team-seasons × 5 rounds:

| Odds given | Calls | Average | Happened | Chance allows |
| ---------: | ----: | ------: | -------: | ------------: |
|       0–2% |  1079 |      0% |       0% |          0–1% |
|      2–10% |   450 |      5% |       4% |          3–6% |
|     10–25% |   319 |     16% |      16% |        13–20% |
|     25–40% |   166 |     31% |      33% |        27–39% |
|     40–60% |   172 |     49% |      49% |        43–56% |
|     60–75% |    90 |     67% |      67% |        58–74% |
|     75–90% |   104 |     83% |      83% |        76–88% |
|     90–98% |    69 |     95% |      99% |       94–100% |
|    98–100% |   101 |    100% |     100% |       97–100% |

All 9 bands hold the odds given at midseason; across the five points from 10 games in, 39 of 45 do. With 90% ranges an honest forecast misses about 1 band in 10 (4–5 of 45), so that alone isn't a warning, but the three misses at 60 games lean the same way: teams given 25–40% got there 25% of the time and teams given 60–75%, 77%, so late in the season the odds are a little timid. Drift is added on top of who's out, and part of what drift measured was absences, so the late uncertainty is likely counted twice. Next to fix. On the first six seasons replayed, teams given 60–90% got there about 8 points less often than the odds said; with 17 seasons that lean is gone. A team counts once per round, so its five calls are related and the intervals are somewhat too narrow.

**On the start screen.** Three more views come from the same engine:

- _How the title race got here._ From December 9, 2026 the daily refresh saves each morning's forecast (`data/nba/forecast_history.json`), and the chart draws those as they were. Before that it replays the forecast from opening night and each week since, with only the results before each date and the same model (3,000 runs a week; 10,000 for today). A replay uses today's rosters: player projections come from last season's stats and don't move, but a trade or signing since then shows up early. The chart shades the replayed dates and says so.
- _Games that matter this week._ Each game in the next seven days played out twice, once with each result banked, over 2,000 runs on the same random draws (`gameSwing`), so the gap between the two is the game's and not the dice's. Games are ranked by the top-6 odds that change hands across the whole league (half the sum of every team's gap), which counts the rivals: a 6-7 game also moves the 5 and 8 seeds. Ranked on the two teams' own swings alone, every bubble game came out at about 10 points and the ranking was noise. A cheap screen first (both teams' top-6 odds near even, a close game) picks 12 to run in full; the four that move the most are shown.
- _The likeliest bracket._ Seeds by forecast wins, each series' odds at today's strengths, the favorite through every round (`chalkBracket`). It is one path, not a forecast: the title odds are the forecast. The page says both numbers for the Finals favorite (its chance in that series, and its lower chance to get there and win it).

  The start screen's four views of the forecast are pinned to agree with each other in `apps/trades/lib/start-screen.test.ts`: the chart ends on the headline odds, the bracket's seeds are the top 8 by forecast wins, and each game's result moves at least what the two teams gain.

## Engine tests

`season.test.ts` (47 tests):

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
- `tiredGap`: who played the night before, across months and years, for home teams and visitors
- `rotationShift`: no change, a bumped 8th man, a lost starter, and the chance it helps
- a shift that starts later: equal to the plain shift before the first game, to no shift after the last, and in between halfway
- tiebreakers: head-to-head first for two teams; a division leader over a team that isn't; division record before conference record in one division; conference record across divisions; for three, the division leader first and then head-to-head for the other two; and a coin flip when nothing separates them
- absences: a player out costs his team wins in the games before he's back, nothing once he's back before the first game, and less when he's back halfway
- `rotationLoss` and `absenceSteps`: a lost player's Game Score less the next man in's; two starters out together cost more than each alone; each stretch is charged for who is still out in it
- `srs` with who sat taken out recovers full-strength ratings, and `fitAbsenceCost` recovers a known price from margins built with it

`postseason.test.ts` (23 tests): the Brier score and skill by stage, worked by hand; best-of-seven against the closed form, the 2-2-1-1-1 home pattern, 16-8-4-2-1 teams per round, seeds 1–6 always in and 11–15 never, seeds 1–8 straight in with no play-in (before 2020-21), the 7-8 loser's second chance, a team that wins every game always wins the title, odds that shrink round by round and sum to the slots in each; the chalk bracket's 1-8, 4-5, 3-6, 2-7 pairs, its series odds from `bestOfSeven`, and the favorite advancing; a banked result that counts once and helps both teams' top-6 odds when they win it; and every game, regular season and playoffs, and every bracket series decided at the who-wins spread, however wide the margin spread.

## Next

- Who sat counts every game a player didn't play, so a coach's decision counts as an absence. Before 2022-23 the data can't tell them apart.
- Injury report return dates are taken at face value. The daily refresh saves each morning's report (`injuries.json` in git history), so after a season they can be checked against when players really came back.
- A rating at full strength, less each team's own expected injury load, might beat both versions above. Not tried yet.
- This June's second-round and undrafted players have no stand-in.
- Late-season playoff odds lean timid (three calibration misses at 60 games, all one way). Drift likely counts some absences twice now that who's out is in; refit drift net of who sat.
- Top-heavy teams beat their playoff odds by just under two standard errors on 17 seasons. Next: fit a playoff term on earlier seasons only and score it on later ones.
- Last season's win% and margin and the roster's years and youth gain about 0.06 wins on the preseason prior, inside the noise. Worth rescoring once more seasons are in.
- Seeding before 2015-16 gave division winners a top-four seed; the replays seed by record.
