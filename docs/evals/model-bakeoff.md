# Model bake-off: the app's models against regression, GLM, random forest and XGBoost

**Question:** are the trade hub's models the best this data supports, or would a standard learner do
better? **Answer:** it depends on the model. The player projection loses clearly. The in-season wins
forecast wins clearly. The preseason forecast is a tie. Carrying win% forward for future records
loses from two seasons out.

Code: `pipelines/models/` (`uv run python -m models.bakeoff`, about a minute). Results:
`data/nba/model_bakeoff.json`. Page: `frontoffice.danwatsonlabs.com/lab/bakeoff`. Tests:
`pipelines/tests/test_models_bakeoff.py`.

## Verdicts

| Forecast                     | App's miss | Best challenger             | Its miss | Gap, 95% range         | Seasons better | Call            |
| ---------------------------- | ---------: | --------------------------- | -------: | ---------------------- | -------------: | --------------- |
| Player Game Score, next year |    2.04 GS | Ridge + XGBoost average     |  1.80 GS | −0.23 (−0.27 to −0.20) |          10/10 | Replace the app |
| Team wins, preseason         |  7.76 wins | OLS, 6 features             |     7.58 | −0.19 (−0.56 to +0.20) |            4/6 | Tie             |
| Team wins, in season         |  4.48 wins | Random forest               |     4.75 | +0.28 (+0.07 to +0.48) |            1/6 | Keep the app    |
| Record next season           |  8.13 wins | Margin + roster years (#81) |     7.95 | −0.19 (−0.53 to +0.14) |            7/9 | Tie             |
| Record 2 seasons out         |  9.94 wins | OLS, 5 features             |     9.19 | −0.75 (−1.31 to −0.22) |            7/7 | Replace the app |
| Record 3 seasons out         | 10.26 wins | Ridge + XGBoost average     |     9.64 | −0.62 (−1.16 to −0.08) |            4/5 | Replace the app |

Miss is mean absolute error. Gap is the challenger's miss minus the app's: below zero, the
challenger is better.

## Method

- **The app's models, rebuilt exactly.** The Python rebuild of the 3-2-1 player projection matches
  the TypeScript backtest's n and MAE in every season, 2016-17 to 2025-26. The in-season forecast
  is computed analytically (the expected final wins the simulation converges to), and matches the
  /lab replay at every checkpoint: 7.76, 6.24, 5.40, 4.61, 3.79, 2.35. Both are pinned by tests,
  so the bake-off can't quietly race a weaker stand-in.
- **Rolling origin.** Each test season is predicted by models fitted only on seasons whose outcome
  was known before it. A forecast k seasons ahead trains only on outcomes known k seasons before.
  The harness asserts this on every fit, and a test spies on it.
- **Tuning without peeking.** Ridge penalty, tree depth, leaf size and boosting rounds are tuned on
  the latest training season, then refitted on all training seasons.
- **Paired, clustered bootstrap.** Every model is scored on the same rows. The 95% range on a
  gap comes from 4,000 draws that resample whole clusters (a player's seasons, a team-season
  across its checkpoints), so correlated rows don't count as independent evidence.
- **Challengers.** OLS, ridge, GLMs (gamma with a log link for Game Score, binomial logit for win
  share weighted by games), random forest, XGBoost, and an even blend of ridge and XGBoost. Player
  challengers can use the app's 3-2-1 number as one of 33 inputs. Team challengers get the inputs
  the app has (roster strength, last season's rating, record, margin, roster age), never its
  simulated forecast.
- **Baselines.** Repeat last season, last season's wins, 41 for everyone, pace so far, .500 for
  everyone. A model that can't beat these isn't a model.

## Players

3,204 player-seasons, 2016-17 to 2025-26: every player with 500+ minutes in the season and in the
season before, as the app's backtest scores them.

| Model                     | Miss (GS) | Gap vs app             | Seasons better |
| ------------------------- | --------: | ---------------------- | -------------: |
| Ridge + XGBoost average   |     1.803 | −0.23 (−0.27 to −0.20) |          10/10 |
| Ridge, 33 features        |     1.824 | −0.21 (−0.25 to −0.18) |          10/10 |
| XGBoost                   |     1.829 | −0.21 (−0.25 to −0.17) |          10/10 |
| OLS, 8 features           |     1.834 | −0.20 (−0.24 to −0.17) |          10/10 |
| Random forest             |     1.847 | −0.19 (−0.23 to −0.16) |          10/10 |
| GLM, gamma log link       |     1.906 | −0.13 (−0.18 to −0.08) |          10/10 |
| App formula, recalibrated |     2.002 | −0.04 (−0.06 to −0.01) |           7/10 |
| **App: 3-2-1 + prior**    | **2.038** |                        |                |
| Repeat last season        |     2.047 | +0.01 (−0.02 to +0.04) |           6/10 |

- Every challenger family beats the app in every season, so picking the best after the fact
  doesn't explain the result.
- **It isn't just a level fix.** The app's projection runs 0.41 GS low on average. Refitting the
  app's own number to the outcome (OLS on it alone) only gets to 2.00. Ridge still beats that
  recalibrated version by 0.18 (0.14 to 0.21), 10 of 10 seasons. The extra inputs (minutes
  trend, years in the league, draft slot, the shape of a player's box score) carry signal the
  3-2-1 formula ignores.
- **Selection.** Scoring only players who reach 500 minutes conditions on the future. On every
  player with 100+ minutes (3,916 rows) the blend still wins, 1.91 vs 2.07, 10 of 10 seasons.
- The app is barely better than repeating last season. That alone says the formula leaves
  signal on the table.

## Team wins

180 team-seasons in the seasons the app replays (2018-19, 2021-22 to 2025-26). The in-season
target scores each team at 10, 20, 30, 41 and 60 games (900 forecasts).

**Preseason: tie.** OLS on six raw inputs (7.58) and the binomial GLM (7.62) edge the app's
roster-plus-rating simulation (7.76), but the range on the gap crosses zero, and ridge and random
forest do worse than the app. Six seasons can't separate them.

**In season: the app wins.** Its Bayesian update of a preseason prior with results so far beats
every learner at every checkpoint:

| After    |  App | Random forest | Pace |
| -------- | ---: | ------------: | ---: |
| 10 games | 6.24 |          6.29 | 9.31 |
| 20 games | 5.40 |          5.69 | 6.40 |
| 30 games | 4.61 |          4.93 | 5.12 |
| 41 games | 3.79 |          4.24 | 3.93 |
| 60 games | 2.35 |          2.62 | 2.55 |

Every challenger is worse than the app with 95% confidence. The app knows the remaining schedule,
home edge and opponent strength. A learner on season-level summaries doesn't.

## Future records (where a team's later picks land)

Every team, scored only on seasons with at least three seasons of outcomes known at forecast
time. The app carries win% forward with a fitted shrink toward .500.

| Model                       | Next season | 2 out | 3 out |
| --------------------------- | ----------: | ----: | ----: |
| App: win% carried forward   |        8.13 |  9.94 | 10.26 |
| Margin + roster years (#81) |        7.95 |  9.27 |  9.75 |
| OLS, 5 features             |        8.01 |  9.19 |  9.83 |
| Ridge, 5 features           |        8.11 |  9.22 |  9.74 |
| Ridge + XGBoost average     |        8.12 |  9.22 |  9.64 |
| .500 for everyone           |       10.14 | 10.15 | 10.12 |

- Next season it's a tie. Two seasons out, six of seven challengers beat the app with 95%
  confidence. Three seasons out the app is worse than calling every team .500.
- Point margin and roster age carry information win% doesn't. The model in PR #81 (margin plus
  roster years) gets most of the gain with two inputs. OLS on five inputs adds a little more at
  two seasons out.
- Fewer seasons (7 and 5) make these ranges wide. The direction is consistent. The size is
  uncertain.

## What to change

1. **Player projection:** replace 3-2-1 with ridge regression. It gets 90% of the blend's gain,
   it's linear (coefficients export to `packages/player-model` and test like the rest), and it
   beats the app in every season on every cut tried. XGBoost adds 0.02 for a lot more machinery.
2. **In-season wins:** keep the app's model.
3. **Preseason wins:** keep. A tie isn't worth a change, and the simulation gives ranges the
   regression doesn't.
4. **Future records:** ship PR #81's margin + roster-years model, and refit it as OLS on the five
   inputs if two-seasons-out accuracy matters more than simplicity.

## Caveats

- One data source (BallDontLie box scores via the NBA Analytics database), 2013-14 onward. Game
  Score is the target because it's what the app projects. It isn't a full measure of value.
- 2019-20 and 2020-21 were short seasons. They're left out of the preseason and in-season team
  targets. Player and future-record targets are per game or win%, so they stay in.
- The best challenger in each row was picked after seeing the results. Where several challengers
  clear zero (players, two seasons out) that doesn't matter. Where only the best does (three
  seasons out), treat the call as likely, not settled.
