# ACO pipeline and scenario model: plan

**Status:** Built. This is the plan as approved on 2026-12-02, kept as written; the code and its tests are the record of what was built. · Spec: [aco-explorer](aco-explorer.md) · Data: [aco-sources](../data/aco-sources.md)

Pilot figures below came from a one-off, in-memory read of the live files on 2026-12-02. Since then the pipeline has reproduced the PY2024–25 totals (`pipelines/tests/test_aco_outputs.py`), and the payment engine is checked against every PY2022–25 ACO (`packages/mssp-rules/src/golden.test.ts`). The fitted figures are in `data/aco/model_results.json`; the pilot ones below are as first read.

Where the build differs from this plan:

- `analyze.py` writes `model_results.json`, which holds every fitted model and study, not only coefficients.
- No pydantic: the dependencies are httpx, openpyxl, polars and statsmodels.
- No `validate.py`. The build stops where bad data is read (`parse.py`, `normalize.py`, `build.py`), and the rest are tests in `pipelines/tests/`.
- Later work set its rules first, in `docs/methods/`: case mix, drivers, market, returning care and gap closing.

## Pipeline

Layout under `pipelines/aco/` (reuse the existing uv project, Ruff and CI job; `package = false` stays, so add `pythonpath = ["."]` to pytest config):

- `sources.toml`: per file, year, period, URL, SHA-256, dictionary URL, retrieved date
- `download.py`: fetch to gitignored `data/raw/`, verify hash, fail on change; `--accept-update` re-pins deliberately; separate `check` lists new catalog entries
- `schemas.py`: per-year column map, required fields, and **declared** units (never inferred from values)
- `parse.py`: encoding, commas, `%`, missing tokens → value plus reason (`suppressed`, `not_applicable`, `not_reported`)
- `analyze.py`: panel models and unit-cost tables, seeded and versioned; writes `model_coefficients.json` with SEs, N and years
- `normalize.py`: IDs, years, tracks, units; `build.py`: orchestrates; `validate.py`: checks
- Dependencies: polars, pydantic, openpyxl (crosswalk only), httpx, statsmodels; pytest with fixtures

Run: `uv run python -m aco.build` (stages also runnable alone).

Outputs (Parquet + JSON for the app, committed under `data/aco/`, plus `manifest.json` with hashes and row counts):

- `aco_year`: one row per ACO × performance period (`aco_id`, `performance_year`, `period` = `full|2019|2019A|2013`, months, `definition_regime`); money in dollars, rates as fractions, quality 0–100
- `aco`: stable ID, legacy ID, latest name, name history, first/last year
- `quality_measure`: long form; `value_status`: long form missing-reason table
- Every row keeps source file and raw ID. No raw files committed.

Tests (written first, each citing its CMS source, no network in CI):

- Units per year, all missing tokens, `P4R`, both PY2019 files, 18/21-month PY2013, ID crosswalk (unmatched ID fails the build), track mapping, duplicate keys
- Schema: missing or renamed column fails; unknown new column is reported, not silently dropped
- Invariants: benchmark − actual identity; savings rate = difference ÷ benchmark within rounding; rates in range; unique ACO × period
- Golden totals, marked `live` and run locally against pinned files: PY2024 and PY2025 figures above, row counts for all 14 files (220, 333, 392, 432, 472, 548, 475, 205, 513, 475, 482, 453, 476, 472)

Suggested PRs: (1) these docs, (2) sources + download, (3) parse + schemas, (4) normalize + outputs, (5) validation and golden totals, (6) `packages/mssp-rules` payment engine, (7) statistics, (8) scenario levers.

## Statistics and scenario model

### Payment engine: feasible, tested on public data

Pilot on live files: for ACOs with generated savings, `GenSaveLoss × FinalShareRate`, less 2% sequestration, capped at 10% (BASIC) or 20% (ENHANCED) of total benchmark, matches `EarnSaveLoss` within 0.5% for **1,355 of 1,356 ACO-years in PY2022–25** (303/304, 313/313, 360/360, 379/379). The miss is a mid-year termination. Spec v14 (PY2026) applies sequestration first, then the payment limit; the pilot accepted either order, so test this one and check the PY2022–25 editions. The loss side is only sampled: most losses are near `GenSaveLoss × FinalLossRate` in 2024–25, but loss limits and a ~0.58 EUC-like factor in 2023 need modelling.

Build as a pure TypeScript package, `packages/mssp-rules` (tests first, like `cba-rules`; the app renders, it doesn't compute). Pipeline exports the inputs and golden cases.

**Net savings** per scenario = earned payment (or loss owed) after MSR/MLR, sharing rate, quality, sequestration and limits, minus an optional user-entered program cost. Medicare's side (`BnchmkMinExp − earned`) is shown next to it.

### Lever 1: utilization

- Inputs: change in admissions, SNF stays, ED visits, SNF length of stay. CMS reports rates per 1,000 person-years.
- **Primary estimate, accounting:** Δrate × the ACO's own unit cost (e.g. `CapAnn_INP_All` ÷ `ADM`), with partial-offset assumptions (care shifted to outpatient/PCP) as low/base/high. ED uses care, since ED visits that end in admission are already in inpatient spend: avoid double counting.
- **Cross-check, statistics:** ACO first-difference panel (year effects, ACO-clustered errors). Pilot, PY2022–25, 1,241 ACO-year changes, on per-capita spend: admissions **$23.7 (SE 2.5)** per +1 per 1,000; SNF stays $9.5 (2.2); ED $2.4 (1.2); PCP visits $0.18 (0.07); R² 0.72. Admissions are ~$24k each vs roughly $14k average inpatient cost in the one 2025 ACO I spot-checked, so the coefficient also absorbs sicker-year mix.
- **Important:** the _benchmark_ moves with admissions too ($20.1, SE 3.5) in the pilot, so lower use does not flow 1:1 into savings if it reflects population or market change. The model holds the benchmark fixed for an ACO-specific change, and shows the regression on `BnchmkMinExp` as the sobering check. Not causal.

### Lever 2: quality

- The rules make this a **threshold**, not a slope. At or above the standard, a better score adds nothing to the sharing rate. Below it, the alternative standard scales the rate by score; below both, no shared savings. ENHANCED losses also scale with score.
- Pilot: 94% (2024) and 96% (2025) met the standard; only 29 and 20 ACOs did not. So the scenario reports both the gain for ACOs below the line and the **downside of falling below** for the rest.
- Quality score vs savings rate correlation: 0.16 (2024), 0.07 (2025). That is one of the "doesn't matter much for savings" results to show. Measure-level analysis (quality ↔ utilization) is included, with multiple-testing correction.
- Standard is year-specific (40th percentile; PY2025 76.70, PY2026 73.85 per CMS). Measure rates to total score needs MIPS measure benchmarks; v1 takes the total score as the input.

### Lever 3: risk coding (CMS rules)

Source: [MSSP methodology spec v14](https://www.cms.gov/files/document/medicare-shared-savings-program-shared-savings-losses-assignment-methodology-specifications-version.pdf-0) (PY2026 edition; check v12/v13 for PY2024/25), 42 CFR 425.605(a)(1), 425.610(a)(2).

1. Coding changes the **benchmark**, not spend. Risk ratio = renormalized PY ÷ BY3 prospective HCC score, by enrollment type.
2. Agreements starting **2024+**: cap = weighted demographic growth + 3 points. Applied only if the ACO's _aggregate_ HCC ratio reaches the cap; then each type above the cap is set to it.
3. Agreements starting **before 2024**: 3% cap on positive growth, per enrollment type.
4. Uses prior-year diagnoses, so coding done this year moves _next_ year's score. Scores are renormalized nationally; regional growth cap and market-share effect also apply. Population aging shows up in demographic growth.
5. `ΔBenchmark ≈ ABtotBnchmk × Σ(weight × Δcapped ratio)`, using `RR_weight_*` (published for 2024+ agreements). Approximate: CMS doesn't publish benchmark by type after update, and regional-adjustment interactions are held fixed. Older agreements need proxy weights, so they're labelled lower confidence.

- Pilot (published scores, untransformed): 6 of 140 eligible ACOs at the cap in PY2024, **63 of 332 in PY2025**; median headroom about 3 points. The median PY/BY3 ratio is below 1 for every type in 2024–25, so most ACOs aren't capped.
- Shown as "documentation completeness" with the cap visible. Accurate documentation only; the UI says so.

### Combining levers and uncertainty

- Levers interact through MSR and caps, so the engine recomputes all together; the waterfall orders them explicitly.
- Range = Monte Carlo over coefficient error plus offset assumptions; report median and 80% interval. Not presented as a forecast.
- Statistics pass/fail: cluster-robust errors, year and track effects, holdout (fit 2022–24, test 2025), outlier and multicollinearity checks, sensitivity to excluding spend components (spend is partly built from utilization, so part of any R² is arithmetic), and a results page that lists nulls.
- Evals add: golden payment cases, scenario monotonicity (fewer admissions never lowers savings), cap boundary cases, threshold cases.

## Definitions

The default is in bold. **All defaults accepted by Dan, 2026-12-02.** Two stay provisional: the offsets in 15 have no source yet and must stay a visible, user-adjustable assumption; 17 is strongly supported but not stated outright by CMS (see 17).

### Changes the numbers

0. **"Net savings": confirmed 2026-12-02.** The ACO's earned payment (or loss owed) after all sharing rules, optionally less program cost, with Medicare's net beside it.
1. **"Value"** = gross savings (`BnchmkMinExp`) and earned payment (`EarnSaveLoss`), shown separately and per person-year. **Don't collapse to one figure.** Is value to the ACO, to Medicare, or both?
2. **Headline savings:** `BnchmkMinExp` counts all ACOs; `GenSaveLoss` only those past MSR/MLR. **`BnchmkMinExp` as gross, `GenSaveLoss` as "counted toward sharing".** Net to Medicare = `BnchmkMinExp − EarnSaveLoss`, which reproduces CMS's headline for PY2024–25; untested for earlier years.
3. **PY2019:** **keep two periods, never sum or annualize, and draw 2019 as a break.** OK?
4. **PY2013:** **include in the dataset, exclude from trend lines and default view.** OK?
5. **Quality:** **comparable only within a regime (2013–20, 2021–23, 2024+); break the line.** Are those the right cut points? 2014 `P4R` **stays null with a reason, not 100%**.
6. **Denominator:** **person-years for per-capita, `N_AB` for displayed size.**
7. **PC Flex 2025:** **use the standard columns, show `_FLEX` separately.** Per the PY2025 dictionary, `EarnSaveLoss_FLEX` adds the final PC Flex settlement and is the actual payment for those ACOs (before advance recoupment). Their detail page must show both.
8. **Restatements:** **use the latest CMS file and note the revision,** keeping the old hash. OK?

### Scope

9. **Identity:** **one ACO per `ACO_ID`;** renamed or re-entering ACOs with a new ID are separate (PY2024 vs earlier name changes are kept as history).
10. **State:** PUF state (2014–2021) means beneficiary residence; roster state means service area. **Label them differently and use service area for the 2022+ filter.**
11. **Peer group:** **same year, track family, revenue category, and size band;** region added in v1.1.
12. **Statistics years:** **fit 2022–24, test on 2025, then refit on 2022–25** (quality regime break at 2024).
13. **Launch years:** **load all 14 files, default UI to 2022–2025.**
14. Committing cleaned outputs (a few MB expected) to git vs. regenerating at deploy: **commit.**

### Scenario model

15. **Utilization offsets:** what share of an avoided admission or SNF stay returns as other care? **Low/base/high 10/25/50%** are placeholders, not sourced. Tested since, and unchanged: [returning care](../methods/aco-returning-care.md).
16. **Benchmark held fixed** when utilization changes? **Yes**, with the regression check displayed.
17. **Risk scores renormalized: treated as yes.** Spec v14 renormalizes each enrollment type to a national assignable mean of 1.0. Person-year-weighted means in the PY2025 file are 0.96–1.01 for every type, both years, which fits. The dictionary says only "final, mean", so the build tests this and shows a caveat.
18. **Risk scope:** **2024+ agreements first**, older ones flagged lower confidence.
19. **Quality input:** **total score**, not individual measures, in v1.
20. **Engine in TypeScript (`packages/mssp-rules`)** so the app can run live. Or Python in `services/api`?
