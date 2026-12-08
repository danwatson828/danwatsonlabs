# Evals

AI feature evaluations for aco and trades: datasets, grading method, results by date.

Planned structure: one folder per feature (`aco-qa/`, `trades-explain/`), each with the prompt set, a grading rubric,
and a results log. Replay recordings in `services/api/app/ai/replays/` double as regression fixtures.

- [`aco-qa/`](aco-qa/README.md): the ACO agent. Key and grader built, no runs yet.
- [`draft-value-v0.md`](draft-value-v0.md): what each draft slot is worth and where each pick lands. Smoothed curve beats raw slot averages out of sample (RMSE 3.61 vs 4.77).
- [`model-bakeoff.md`](model-bakeoff.md): every model in the trade hub against OLS, ridge, GLM, random forest and XGBoost, rolling-origin with bootstrap ranges. Ridge beats the player projection in 10 of 10 seasons; the in-season wins forecast beats every challenger.
- [`season-sim-v1.md`](season-sim-v1.md): the in-season forecast and trade impact. Replayed on six seasons; ranges calibrated.
