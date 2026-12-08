# Model bake-off: the app's models against regression, GLM, random forest and XGBoost

**Question:** are the trade hub's models the best this data supports, or would a standard learner do
better? **Answer, round 2:** yes, within noise. Every app model now ranks first or is tied with the
best challenger. Round 1 found two models losing clearly (the player projection, and future records
two and three seasons out); both were replaced, and the draft slot curve was added as a seventh
target and replaced too.

Code: `pipelines/models/` (`uv run python -m models.bakeoff`, about a minute). Results:
`data/nba/model_bakeoff.json`. Page: `frontoffice.danwatsonlabs.com/lab/bakeoff`. Tests:
`pipelines/tests/test_models_bakeoff.py`.

## Verdicts

| Forecast                     | App's miss | Best challenger            | Its miss | Gap, 95% range         | Call     |
| ---------------------------- | ---------: | -------------------------- | -------: | ---------------------- | -------- |
| Player Game Score, next year |    1.81 GS | Average of app + XGBoost   |  1.80 GS | −0.01 (−0.02 to +0.00) | Tie      |
| Team wins, preseason         |  7.60 wins | Random forest              |     7.57 | −0.02 (−0.42 to +0.37) | Tie      |
| Team wins, in season         |  4.44 wins | Random forest              |     4.63 | +0.19 (−0.05 to +0.44) | App best |
| Record next season           |  7.95 wins | GLM, binomial logit        |     8.01 | +0.06 (−0.13 to +0.26) | App best |
| Record 2 seasons out         |  9.27 wins | OLS, 5 features            |     9.19 | −0.08 (−0.26 to +0.10) | Tie      |
| Record 3 seasons out         |  9.75 wins | Average of ridge + XGBoost |     9.64 | −0.11 (−0.45 to +0.22) | Tie      |
| Draft slot value             |  7.75 GS-s | GLM, Poisson on log(slot)  |     7.80 | +0.05 (−0.01 to +0.11) | App best |

Miss is mean absolute error. Gap is the challenger's miss minus the app's: below zero, the
challenger is better. "Replace" needs the whole 95% range below zero **and** a gain of at least 1%
of the app's miss; a real but smaller gain is called a tie, because it isn't worth more machinery.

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
  change; the better input did the work.
- **Future records.** The margin + roster-years model from PR #81. Its own backtest leaked
  (leave one season out, so later seasons trained earlier ones); it is now rolling origin, and
  the ranking held.
- **Draft slot value.** Per-slot averages are fitted as a weighted line in log(slot) per round,
  then held non-increasing. Starter, rotation and bust shares still use the kernel smoother.
  Priced at market value, the line also beats the kernel on worth and surplus at every market
  tried. Details: `docs/evals/draft-value-v0.md`.

## Method

- **The app's models, rebuilt exactly.** The Python ridge matches the TypeScript backtest's n and
  MAE in every season, 2016-17 to 2025-26. The in-season forecast is computed analytically (the
  expected final wins the simulation converges to) and matches the /lab replay at every
  checkpoint. The draft curve matches `draft.test.ts` (7.748). All three are pinned by tests, so
  the bake-off can't quietly race a weaker stand-in.
- **Rolling origin.** Each test season is predicted by models fitted only on seasons whose outcome
  was known before it. A forecast k seasons ahead trains only on outcomes known k seasons before.
  Each draft class is predicted from earlier classes only. The harness asserts this on every fit,
  and a test spies on it.
- **Tuning without peeking.** Challengers' ridge penalty, tree depth, leaf size and boosting
  rounds are tuned on the latest training season, then refitted on all training seasons.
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
season before.

| Model                      | Miss (GS) | Gap vs app             | Seasons better |
| -------------------------- | --------: | ---------------------- | -------------: |
| Average of app + XGBoost   |     1.798 | −0.01 (−0.02 to +0.00) |           9/10 |
| Average of ridge + XGBoost |     1.803 | −0.01 (−0.02 to +0.01) |           5/10 |
| **App: ridge, 47 inputs**  | **1.810** |                        |                |
| Ridge, 33 inputs (round 1) |     1.824 | +0.01 (+0.00 to +0.03) |           2/10 |
| XGBoost                    |     1.829 | +0.02 (−0.01 to +0.04) |           3/10 |
| OLS, 8 features            |     1.834 | +0.02 (+0.01 to +0.04) |           1/10 |
| Random forest              |     1.847 | +0.04 (+0.02 to +0.06) |           1/10 |
| GLM, gamma log link        |     1.906 | +0.10 (+0.06 to +0.13) |           0/10 |
| Old 3-2-1, recalibrated    |     2.002 | +0.19 (+0.16 to +0.23) |           0/10 |
| Old app: 3-2-1 + prior     |     2.038 | +0.23 (+0.19 to +0.26) |           0/10 |
| Repeat last season         |     2.047 | +0.24 (+0.20 to +0.27) |           0/10 |

- **Why not ship the blend?** It wins 9 of 10 seasons but by 0.012 GS, under 1% of the miss, and
  the range touches zero. Shipping it means running XGBoost in the browser build or serving it
  from the API, for a gain no reader would see.
- **Selection.** On every player with 100+ minutes (3,916 rows) the ranking holds: blend 1.90,
  app 1.91.
- **Bias.** The old app ran 0.41 GS low on average; ridge runs 0.03 low.
- In the app, the miss on 2025-26 is 1.99 GS (old model 2.19, repeat last season 2.35), and the
  80% range catches 79% of players across seasons.

## Team wins

180 team-seasons in the seasons the app replays (2018-19, 2021-22 to 2025-26). The in-season
target scores each team at 10, 20, 30, 41 and 60 games (900 forecasts).

**Preseason: tie.** Random forest (7.57) and XGBoost (7.64) are level with the app (7.60); the
linear models and GLM now trail it. Six seasons can't separate them. Also tried: adding roster
experience, youth, last season's win% or margin to the prior. None helped, so the prior is
unchanged.

**In season: the app is best.** Its Bayesian update of a preseason prior with results so far
leads from 20 games on and ties random forest at 10:

| After    |  App | Random forest | Pace |
| -------- | ---: | ------------: | ---: |
| 10 games | 6.15 |          6.13 | 9.31 |
| 20 games | 5.36 |          5.56 | 6.40 |
| 30 games | 4.59 |          4.77 | 5.12 |
| 41 games | 3.77 |          4.15 | 3.93 |
| 60 games | 2.35 |          2.53 | 2.55 |

The app knows the remaining schedule, home edge and opponent strength. A learner on season-level
summaries doesn't.

## Future records (where a team's later picks land)

Every team, scored only on seasons with at least three seasons of outcomes known at forecast time.

| Model                          | Next season | 2 out | 3 out |
| ------------------------------ | ----------: | ----: | ----: |
| **App: margin + roster years** |    **7.95** |  9.27 |  9.75 |
| OLS, 5 features                |        8.01 |  9.19 |  9.83 |
| Ridge, 5 features              |        8.11 |  9.22 |  9.74 |
| Average of ridge + XGBoost     |        8.12 |  9.22 |  9.64 |
| Old app: win% carried forward  |        8.13 |  9.94 | 10.26 |
| .500 for everyone              |       10.14 | 10.15 | 10.12 |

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

- One data source (BallDontLie box scores via the NBA Analytics database), 2013-14 onward. Game
  Score is the target because it's what the app projects. It isn't a full measure of value.
- 2019-20 and 2020-21 were short seasons. They're left out of the preseason and in-season team
  targets. Player and future-record targets are per game or win%, so they stay in.
- **The player model was chosen with these test seasons in view.** The 14 extra inputs and the
  penalty were picked after round 1, so the app's 0.01 edge over round 1's 33-input ridge is
  partly selection. The 0.23 gain over the old model isn't: every reasonable challenger family
  gets most of it.
- Fewer seasons for the team targets (5 to 9) make those ranges wide. "Tie" there means the data
  can't tell, not that the models are the same.
