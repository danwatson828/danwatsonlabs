# Evals

AI feature evaluations for aco and trades: datasets, grading method, results by date.

Planned structure: one folder per feature (`aco-qa/`, `trades-explain/`), each with the prompt set, a grading rubric,
and a results log. Replay recordings in `services/api/app/ai/replays/` double as regression fixtures.

- [`aco-qa/`](aco-qa/README.md): the ACO agent. Key and grader built, no runs yet.
- [`draft-value-v0.md`](draft-value-v0.md): what each draft slot is worth and where each pick lands. A line in log(slot) per round beats the old kernel smoother and raw slot averages out of sample (7.75 vs 7.89 vs 8.11 GS-seasons).
- [`gameto11-v0.md`](gameto11-v0.md): Game to 11's 1-on-1 model against real box scores. After calibration, efficiency ranks like real effective FG% (0.69), turnovers like real turnover ratios (0.85), and blocks rise with height at 82% of the real rate. The shot mix still drifts against an average defender.
- [`model-bakeoff.md`](model-bakeoff.md): every model in the trade hub against OLS, ridge, GLM, random forest and XGBoost, rolling-origin with bootstrap ranges. Round 2: after replacing the player projection (ridge, 47 inputs), the future-record model and the draft curve, every app model ranked first or tied the best challenger. Round 3 (history from 2001-02): a six-input ridge first beat the preseason forecast; the gap was the win mapping, and with games decided at a spread fitted on who won, every app model again ranks first or ties.
- [`nfl-team-strength-v0.md`](nfl-team-strength-v0.md): Whether team ratings or how a team is playing today would improve Gamecall. Neither passes the rule set in advance, so nothing changes.
- [`nfl-fourth-down-outcomes-v0.md`](nfl-fourth-down-outcomes-v0.md): Gamecall's go, field goal and punt models on 2024–25. Go and field goals beat the plain rate for the distance, and punts land within half a yard. Misses: conversions ran 3.1 points above predictions, and kicks from 60 and longer went in far more often than expected.
- [`nfl-range-coverage-v0.md`](nfl-range-coverage-v0.md): Whether Gamecall's 90% ranges hold the truth, on simulated seasons where it's known. The first ones held about half the time, because every refit shares the same mistakes. With a margin for that they hold 90%, though later parts of the fourth quarter are less certain.
- [`nfl-late-scores-v0.md`](nfl-late-scores-v0.md): A try at fixing Gamecall's win model late in close games. It cuts late errors by a quarter in simulated seasons, but real games from 2010 to 2023 show no gain, so it doesn't ship.
- [`nfl-agreement-v0.md`](nfl-agreement-v0.md): Gamecall's clear calls against nfl4th, another public model. They pick the same option 99.4% of the time. Both learned from the same plays, so it's a second opinion, not proof.
- [`nfl-whole-engine-v0.md`](nfl-whole-engine-v0.md): Gamecall's whole engine on real fourth downs from 2022–23. Teams won as often as their choice's value said, and 48% of calls are clear. Where teams kicked and the model preferred going, kicking did better than it expected, so its edge for going isn't confirmed.
- [`nfl-win-probability-v0.md`](nfl-win-probability-v0.md): Gamecall's chance of winning from first downs, kickoffs and overtime, on 2024–25. Calibration error is 1.1 points (target 1.5). Log loss narrowly misses its target: 0.0015 worse than nflfastR's `vegas_wp`, after a second round cut the gap from 0.0027. That model very likely trained on those seasons, and trained on ours alone its public recipe is no better.
- [`season-sim-v1.md`](season-sim-v1.md): the in-season forecast and trade impact. Replayed on 17 seasons (2006-07 on); ranges and playoff odds calibrated.
