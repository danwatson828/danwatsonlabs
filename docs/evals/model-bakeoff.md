# Model bake-off: the app's models against regression, GLM, random forest and XGBoost

**Question:** are the trade hub's models the best this data supports, or would a standard learner do
better? **Answer, round 3 (2026-12-08):** yes, after one fix. With the history extended back to
2001-02, the team targets are scored on 16 seasons instead of 6, and a ridge regression on six inputs
first beat the app's preseason forecast. The gap came from how the app turns ratings into wins, not
from the prior's inputs; with that fixed, every app model ranks first or is tied with the best
challenger. Round 1 found two models losing clearly (the player projection, and future records two
and three seasons out); both were replaced, and the draft slot curve was added as a seventh target
and replaced too.

Code: `pipelines/models/` (`uv run python -m models.bakeoff`, about a minute). Results:
`data/nba/model_bakeoff.json`. Page: `frontoffice.danwatsonlabs.com/lab/bakeoff`. Tests:
`pipelines/tests/test_models_bakeoff.py`.

## Verdicts

| Forecast                     | App's miss | Best challenger            | Its miss | Gap, 95% range         | Call      |
| ---------------------------- | ---------: | -------------------------- | -------: | ---------------------- | --------- |
| Player Game Score, next year |    1.79 GS | Average of app + XGBoost   |  1.79 GS | −0.00 (−0.01 to +0.01) | Tie       |
| Team wins, preseason         |  7.44 wins | Ridge, 6 features          |     7.38 | −0.06 (−0.17 to +0.05) | Tie       |
| Team wins, in season         |  4.14 wins | GLM, binomial logit        |     4.26 | +0.12 (+0.04 to +0.19) | App best  |
| Record next season           |  7.94 wins | GLM, binomial logit        |     8.01 | +0.07 (−0.13 to +0.27) | App leads |
| Record 2 seasons out         |  9.23 wins | OLS, 5 features            |     9.17 | −0.06 (−0.24 to +0.11) | Tie       |
| Record 3 seasons out         |  9.75 wins | Average of ridge + XGBoost |     9.65 | −0.09 (−0.45 to +0.25) | Tie       |
| Draft slot value             |  7.75 GS-s | GLM, Poisson on log(slot)  |     7.80 | +0.05 (−0.01 to +0.11) | App leads |

Miss is mean absolute error. Gap is the challenger's miss minus the app's: below zero, the
challenger is better. "Replace" needs the whole 95% range below zero **and** a gain of at least 1%
of the app's miss; a real but smaller gain is called a tie, because it isn't worth more machinery.
"App best" means the range sits above zero; "App leads", that the app's miss is lowest but the range
crosses zero.

## Round 3: longer history (2026-12-08)

The box scores now start in 2001-02 (players) and 2004-05 (games, standings and playoffs), so the
app's own fits train on more seasons and the team targets are scored on 16 seasons (2007-08 to
2025-26, less 2011-12, 2019-20 and 2020-21) instead of 6. 2006-07 is replayed by the app but not
scored here: tuned challengers hold their latest training season out, so the harness scores a season
once there are two to train on. The player target stays on 2016-17 to 2025-26, so it compares with
round 2; only its training history grew.

- **Preseason wins: a challenger won, and the fix was elsewhere.** On the first run a ridge
  regression on six inputs (roster strength, last season's rating, win% and margin, roster years and
  youth) missed by 7.38 wins against the app's 7.51, better in 11 of 16 seasons, the 95% range on
  the gap (−0.26 to −0.01) just below zero: **replace**.
  - Moving those inputs into the app's prior didn't help. Fitted to the final rating by OLS or by
    ridge, then simulated as usual, the six-input prior moved the miss by under 0.03 wins, inside
    the noise.
  - What the ridge had right was the spread. Actual wins sat 1.11 times as far from 41 as the
    app's forecasts (slope of actual on forecast, 16 seasons), though its prior rating was on target
    (slope 0.99 against the final rating). The win mapping squeezed the forecasts toward 41.
  - Two steps did the squeezing. Each game was decided at the margin spread (13.7 points today),
    but who wins is surer than margins: fitted on winners, the spread is 12.6, because blowouts
    widen margins without changing who won. And the prior's uncertainty (±3.5) counted the luck in
    a final rating, which the simulation draws again game by game; without it, ±3.2. Details:
    `docs/evals/season-sim-v1.md`, "Who wins one game".
  - With both, the app misses by 7.44 (slope 1.01) and the ridge leads by 0.06 (−0.17 to +0.05,
    better in 8 of 16): a tie.
  - The six inputs on top of the fix gain another 0.06 in the Python mirror, with a range of
    −0.16 to +0.04: inside the noise, so they aren't in (the same bar the playoff rotation term
    hasn't cleared).
  - **Selection.** Seven variants were scored on these same seasons before choosing: the six
    inputs by OLS, by ridge at penalty 10 and 100, four inputs without roster years, the who-wins
    spread, the prior without the rating's luck, and the two combined with the six inputs. The two
    that shipped came from a diagnosis rather than a search, but the test seasons were in view, so
    some of the 0.07 is selection. The next seasons are the clean test.
- **In season: the app is clearly best** (+0.12, range +0.04 to +0.19 over the best challenger).
  The who-wins spread moved it from 4.17 to 4.14.
- **Players:** more history lowers the app's miss from 1.81 to 1.79 GS on the same 3,204 rows.
- **A bug the older seasons found.** The TypeScript ridge gave an input scale 1 only when its
  variance was exactly zero. In the 2002-03 rows no player has a draft slot, and that column's
  variance came out 1e-26, so the 2004-05 backtest projected 2003's top picks about 9 Game Score
  too high (miss 2.32 vs scikit-learn's 1.96). It now uses scikit-learn's test for a constant input,
  and the two agree to four decimals in all 22 seasons. The shipped model wasn't affected: its
  training rows always vary.

## What changed since round 1

| Model                | Round 1 (app)         | Now                          | Miss, before → after |
| -------------------- | --------------------- | ---------------------------- | -------------------: |
| Player projection    | 3-2-1 average + prior | Ridge regression, 47 inputs  |   2.04 → **1.81** GS |
| Team wins, preseason | Roster from 3-2-1     | Roster from ridge            |      7.76 → **7.60** |
| Team wins, in season | Same prior            | Same, better prior           |      4.48 → **4.44** |
| Record 2 seasons out | Win% carried forward  | Margin + roster years        |      9.94 → **9.27** |
| Record 3 seasons out | Win% carried forward  | Margin + roster years        |     10.26 → **9.75** |
| Draft slot value     | Kernel smoother       | Line in log(slot), per round |      7.89 → **7.75** |

- **Player projection.** Ridge regression (penalty 10) on 47 inputs: the 33 from round 1 (the
  3-2-1 number, last three seasons' Game Score and minutes, games started, years in the league,
  draft slot, age, the shape of the box score) plus 14 more (squares and products of the strongest
  ones, the change in minutes and starts, log games, young and old flags). It is fitted in
  TypeScript at build time (`packages/player-model/src/ridge.ts`), refitted each season on
  every earlier one. The TS fit matches scikit-learn's miss in every test season,
  pinned by tests on both sides. Players with no games last season still get the 3-2-1 projection
  with the age curve.
- **Team wins.** Roster strength is now the top 8 ridge projections. The model itself didn't
  change in round 2; the better input did the work. In round 3 (16 seasons) the who-wins spread and
  the prior without the rating's luck took the preseason miss from 7.51 to 7.44 and the in-season
  miss from 4.17 to 4.14.
- **Future records.** The margin + roster-years model from PR #81. Its own backtest leaked
  (leave one season out, so later seasons trained earlier ones); it is now rolling origin, and
  the ranking held.
- **Draft slot value.** Per-slot averages are fitted as a weighted line in log(slot) per round,
  then held non-increasing. Starter, rotation and bust shares still use the kernel smoother.
  Priced at market value, the line also beats the kernel on worth and surplus at every market
  tried. Details: `docs/evals/draft-value-v0.md`.

## Method

- **The app's models, rebuilt exactly.** The Python ridge matches the TypeScript backtest's n and
  MAE in every season, 2004-05 to 2025-26. The in-season forecast is computed analytically (the
  expected final wins the simulation converges to) and matches the /lab replay at every
  checkpoint. The draft curve matches `draft.test.ts` (7.748). All three are pinned by tests, so
  the bake-off can't quietly race a weaker stand-in.
- **Rolling origin.** Each test season is predicted by models fitted only on seasons whose outcome
  was known before it. A forecast k seasons ahead trains only on outcomes known k seasons before.
  Each draft class is predicted from earlier classes only. The harness asserts this on every fit,
  and a test spies on it.
- **Tuning without peeking.** Challengers' ridge penalty, tree depth, leaf size and boosting
  rounds are tuned on the latest training season, then refitted on all training seasons. A season
  is scored only once there are two to train on.
- **Paired, clustered bootstrap.** Every model is scored on the same rows. The 95% range on a gap
  comes from 4,000 draws that resample whole clusters (a player's seasons, a team-season across
  its checkpoints, a draft class), so correlated rows don't count as independent evidence.
- **Challengers.** OLS, ridge, GLMs (gamma with a log link for Game Score, binomial logit for win
  share, Poisson for draft output), random forest, XGBoost (monotone for the draft curve),
  isotonic regression, and even blends. Team challengers get the inputs the app has, never its
  simulated forecast. The old app models stay in as "previous", shown but never picked as the
  challenger.
- **Baselines.** Repeat last season, last season's wins, 41 for everyone, pace so far, .500 for
  everyone, raw slot averages. A model that can't beat these isn't a model.

## Players

3,204 player-seasons, 2016-17 to 2025-26: every player with 500+ minutes in the season and in the
season before. Every model trains on every season before the one it predicts, back to 2002-03.

| Model                      | Miss (GS) | Gap vs app             | Seasons better |
| -------------------------- | --------: | ---------------------- | -------------: |
| Average of app + XGBoost   |     1.789 | −0.00 (−0.01 to +0.01) |           6/10 |
| **App: ridge, 47 inputs**  | **1.791** |                        |                |
| Average of ridge + XGBoost |     1.796 | +0.01 (−0.01 to +0.02) |           4/10 |
| Ridge, 33 inputs (round 1) |     1.808 | +0.02 (+0.01 to +0.03) |           2/10 |
| XGBoost                    |     1.814 | +0.02 (+0.00 to +0.04) |           0/10 |
| Random forest              |     1.827 | +0.04 (+0.02 to +0.06) |           0/10 |
| OLS, 8 features            |     1.828 | +0.04 (+0.02 to +0.06) |           1/10 |
| GLM, gamma log link        |     1.936 | +0.14 (+0.09 to +0.21) |           1/10 |
| Old 3-2-1, recalibrated    |     2.005 | +0.21 (+0.18 to +0.25) |           0/10 |
| Old app: 3-2-1 + prior     |     2.038 | +0.25 (+0.21 to +0.28) |           0/10 |
| Repeat last season         |     2.047 | +0.26 (+0.22 to +0.29) |           0/10 |

- **Why not ship the blend?** It wins 6 of 10 seasons by 0.002 GS, and the range straddles zero.
  (In round 2, on 2013-14 data, it won 9 of 10 by 0.012.) Shipping it means running XGBoost in the browser build or serving it
  from the API, for a gain no reader would see.
- **Selection.** On every player with 100+ minutes (3,916 rows) the ranking holds: blend 1.89,
  app 1.90.
- **Bias.** The old app ran 0.41 GS low on average; ridge runs 0.08 low.
- In the app, the miss on 2025-26 is 1.99 GS (old model 2.19, repeat last season 2.35), and the
  80% range catches 79% of players across seasons.

## Team wins

480 team-seasons in 16 of the seasons the app replays (2007-08 to 2025-26, less the short ones).
The in-season target scores each team at 10, 20, 30, 41 and 60 games (2,400 forecasts). Until
round 3 this was 180 team-seasons in six seasons.

**Preseason: too close to call.** Ridge on six inputs 7.38, OLS 7.43 and the binomial GLM 7.44
against the app's 7.44; random forest (7.85) and XGBoost (7.75) trail it. No range clears zero.
Before the who-wins spread (round 3, above) the app missed by 7.51 and the ridge's range did. On
six seasons, round 2 found random forest level with the app and no gain from the extra inputs.

**In season: the app is best.** Its Bayesian update of a preseason prior with results so far
leads at every checkpoint:

| After    |  App | Best challenger (GLM) | Pace |
| -------- | ---: | --------------------: | ---: |
| 10 games | 5.86 |                  6.10 | 9.30 |
| 20 games | 4.95 |                  4.98 | 6.43 |
| 30 games | 4.24 |                  4.28 | 5.23 |
| 41 games | 3.52 |                  3.66 | 3.94 |
| 60 games | 2.15 |                  2.28 | 2.35 |

The app knows the remaining schedule, home edge and opponent strength. A learner on season-level
summaries doesn't.

## Future records (where a team's later picks land)

Every team, scored only on seasons with at least three seasons of outcomes known at forecast time.

| Model                          | Next season | 2 out | 3 out |
| ------------------------------ | ----------: | ----: | ----: |
| **App: margin + roster years** |    **7.94** |  9.23 |  9.75 |
| OLS, 5 features                |        8.01 |  9.17 |  9.84 |
| Ridge, 5 features              |        8.11 |  9.21 |  9.74 |
| Average of ridge + XGBoost     |        8.14 |  9.22 |  9.65 |
| Old app: win% carried forward  |        8.13 |  9.94 | 10.26 |
| .500 for everyone              |       10.14 | 10.15 | 10.12 |

Still fitted from 2013-14 on, as in the app: before that, years in the league are unknown for
veterans drafted before 2003. Round 3 moved these by under 0.05, because a player's first season
in the data now reaches back to 2001-02.

- The app is best next season and within noise of the best at two and three seasons out, where
  the old model was beaten with 95% confidence.
- Also tried: adding each team's projected roster strength (ridge). No gain at any lag. Only next
  season's actual roster helps, and that isn't known when the forecast is made.

## Draft slot value

823 picks, 1-60, classes 2009-2022, each predicted from the classes before it. Target: Game
Score-seasons over the first four seasons (Game Score × share of 82 games, summed).

| Model                           | Miss (GS-seasons) | Gap vs app             |
| ------------------------------- | ----------------: | ---------------------- |
| **App: log-slot line**          |         **7.748** |                        |
| GLM, Poisson on log(slot)       |             7.802 | +0.05 (−0.01 to +0.11) |
| GLM, Poisson, exponential decay |             7.835 | +0.09 (+0.03 to +0.14) |
| Isotonic regression             |             7.855 | +0.11 (−0.01 to +0.24) |
| XGBoost, monotone               |             7.855 | +0.11 (−0.01 to +0.24) |
| Old app: kernel smoother        |             7.886 | +0.14 (+0.04 to +0.23) |
| Raw slot average                |             8.110 | +0.36 (+0.14 to +0.59) |

## Caveats

- One data source (BallDontLie box scores via the NBA Analytics database), 2001-02 onward (2013-14
  until round 3). Game Score is the target because it's what the app projects. It isn't a full
  measure of value.
- 2011-12, 2019-20 and 2020-21 were short seasons. They're left out of the preseason and in-season
  team targets. Player and future-record targets are per game or win%, so they stay in.
- **The player model was chosen with these test seasons in view.** The 14 extra inputs and the
  penalty were picked after round 1, so the app's 0.01 edge over round 1's 33-input ridge is
  partly selection. The 0.23 gain over the old model isn't: every reasonable challenger family
  gets most of it.
- Fewer seasons for the future-record targets (5 to 9) make those ranges wide. "Tie" there means the data
  can't tell, not that the models are the same.
