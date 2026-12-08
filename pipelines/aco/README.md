# pipelines/aco

Ingests CMS Medicare Shared Savings Program ACO public use files for `apps/aco`. Public, aggregate data only, no PHI.
Plan: `docs/prd/aco-pipeline-plan.md`. Sources and definition changes: `docs/data/aco-sources.md`.

Built so far: source list, hash-checked downloads, a catalog check, typed parsing of every results file (`results.py`, with per-period columns and units in `schemas.py`), and the clean dataset (`normalize.py`, `build.py`). Run from `pipelines/`:

| Command                                        | What it does                                                                      |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `uv run python -m aco.download`                | Fetch to `aco/data/raw/` (gitignored). Fails if a file differs from its pin       |
| `uv run python -m aco.download --accept-update` | Re-pin on purpose. The old hash is kept in the lock file's `history`             |
| `uv run python -m aco.check`                   | Compare the CMS catalog with `sources.toml`. Exits 1 on new or replaced files     |
| `uv run python -m aco.build`                   | Verify input hashes, normalize, write the dataset to `data/aco/`. Deterministic   |
| `uv run python -m aco.analyze`                 | Fit the models on the clean dataset, write `data/aco/model_results.json`. Not causal |

Outputs: `aco_year` (one row per ACO and period), `aco` (IDs, names, years), `value_status` (why a value is missing), per-period JSON for the app, and `manifest.json` (hashes, row counts). `quality_measure` (long form, PY2022–25) keeps each collection type apart; `quality.py` holds the measure names and directions and the quality-utilization tests. `analyze` also writes `case_mix.json`: each ACO's composition, its 30 most similar ACOs, sampling noise, and expected rates only where a model passed (`casemix.py` fits, `casemix_proof.py` judges, rules in `docs/methods/aco-case-mix.md`). It takes about three minutes; `pytest -m live` reruns it.

`aco_market` (one row per ACO, PY2022–24) is Medicare use in the counties each ACO's people live in (`market.py`). Context, never an adjustment. Which measures may be shown is decided by `market_proof.py`, rules and results in `docs/methods/aco-market.md`. `analyze` writes those, and nothing else, to `market.json`: ratios to the typical ACO, or the reason an ACO has none. A county whose name doesn't match fails the build; exceptions are listed by name.

`county_spend` (one row per county and year, 2014–24, 5,000+ people) is standardized Medicare payments per person by category. `returning.py` uses it to test the app's assumption about avoided care that returns as other care. Rules and results: `docs/methods/aco-returning-care.md`.

Each results row also carries care use (admission kinds, ER, primary care by clinician type, imaging), spending by setting, race and sex counts, and the clinician and site counts, as CMS names them in the PY2024 data dictionary. Tests check that the parts add up where CMS says they should (primary care, race, sex, age) and stay within truncation where they can't (spending by setting); ambulance spending is inside Part B, never added to it.

`uv run pytest` uses no raw data; it checks the committed dataset's row counts, CMS totals, and absence of contact details. `uv run pytest -m live` checks all 14 downloaded results files. `headers.json` records each file's full header, so renamed columns fail and new ones are reported.

The crosswalk isn't in the catalog, so `check` can't see it change. `download` can, but only when it refetches (delete
the local copy first).

The roster files include named contacts, emails and phone numbers. They stay in the raw folder; those columns must never reach clean outputs.
