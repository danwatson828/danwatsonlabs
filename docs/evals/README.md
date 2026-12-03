# Evals

AI feature evaluations for aco and trades: datasets, grading method, results by date.

Planned structure: one folder per feature (`aco-qa/`, `trades-explain/`), each with the prompt set, a grading rubric,
and a results log. Replay recordings in `services/api/app/ai/replays/` double as regression fixtures.

- [`aco-qa/`](aco-qa/README.md): the ACO agent. Key and grader built, no runs yet.
