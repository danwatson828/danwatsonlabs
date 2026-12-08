# Where an ACO's savings come from

**Status:** Rules set, not yet run.

Code: `pipelines/aco/savings_sources.py` (pieces, checks, study). Results: `data/aco/model_results.json` under `savings_sources`. Data for the app: `data/aco/savings_sources.json`.

## The problem

An ACO saves when its spending comes in under its benchmark. The app has been reading that as a story about care: fewer admissions, fewer nursing-facility stays. But the top savers by savings rate are often not low users of care. Some sit near the bottom of the program on admissions, nursing-facility stays and ER visits, and still save the most.

So the benchmark side needs to be explained as carefully as the spending side. Savings can come from any of these:

- a **regional or prior-savings adjustment** that adds money to the target
- **risk-score growth** that CMS credits to the target
- **spending that grew slower than its own trended history**
- a target that is simply **high for the patients it has**, which usually reflects where it is and what it spent before it joined

This protocol splits each ACO's savings into those pieces, using CMS's own columns, and sets the rules for any claim about which piece separates the high savers.

## Data

CMS public, aggregate files only: the [Shared Savings Program performance year financial and quality results](https://data.cms.gov/medicare-shared-savings-program/performance-year-financial-and-quality-results), PY2022–2025. No county or claims data.

| Symbol | Meaning                                                                                                        | Column                                                                        |
| ------ | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| B      | Benchmark per person-year, PY dollars                                                                          | `ABtotBnchmk` ÷ `N_AB_Year_PY` (≈ `UpdatedBnchmk`, which it uses)             |
| S      | Spending per person-year, PY dollars                                                                           | `ABtotExp` ÷ `N_AB_Year_PY`                                                   |
| H      | Historical benchmark per person-year, **after** the adjustment, BY3 dollars                                    | `HistBnchmk`                                                                  |
| A      | The adjustment applied, per person-year, BY3 dollars                                                           | `RegAdj` (2022–23: `PosRegAdj` dollars), `PriorSavAdj` or 0, by `FinalAdjCat` |
| HCC    | Mean prospective CMS-HCC risk score, by enrollment type (ESRD, disabled, aged dual, aged non-dual), BY3 and PY | `CMS_HCC_RiskScore_*`                                                         |
| D      | Mean demographic risk score, same types, BY3 and PY (2024+)                                                    | `Demog_RiskScore_*`                                                           |
| w      | CMS's weights for combining risk growth across types (2024+)                                                   | `RR_weight_*_PY`                                                              |
| s      | Per-capita spending by type, BY3 and PY                                                                        | `Per_Capita_Exp_ALL_*`                                                        |

Savings per person-year is B − S, which equals `BnchmkMinExp` ÷ `N_AB_Year_PY`. The savings rate is (B − S) ÷ B.

## What was known before the rules were set

**`HistBnchmk` already includes the adjustment.** The PY2024 dictionary calls it the "single per capita historical benchmark value reflecting ACO's applicable benchmarking methodology", which doesn't say. The data does. Within each group of ACOs with the same performance year and agreement start, the update factor B ÷ H is tighter than B ÷ (H + A) in all 16 groups with more than 20 ACOs. For PY2025 ACOs starting in 2025, for example, the spread falls from 0.027 to 0.017 on the log scale. Read as "including", log(B ÷ H) is unrelated to A ÷ H (correlation −0.05). Read as "excluding", the adjustment is subtracted twice (−0.27). So the unadjusted history is H − A.

**The adjustment is mostly regional.** In PY2025, 348 ACOs had a regional adjustment, 81 a prior-savings adjustment, 14 a population adjustment and 29 none. The median regional adjustment was $287 per person-year in BY3 dollars, about 2% of the historical benchmark.

**The 2025 population adjustment** (`PopulationAdj`) isn't kept by the pipeline yet. The 14 ACOs whose `FinalAdjCat` is "population" get no split of the adjustment from the rest, and are counted in the study as "adjustment not known".

## Part 1: the pieces of one ACO's savings

**Update factor.** f = B ÷ H. This is CMS's trend from BY3 to the PY times the risk adjustment.

**Risk ratio.** r is the ratio CMS applies for changes in risk, from `packages/mssp-rules` `applyRiskCap` (spec v14 section 3.2.4). Each type's PY ÷ BY3 HCC score is capped:

- at 1.03 for agreements from July 2019 to 2023
- for 2024+ agreements, at aggregate demographic growth + 0.03, applied only if aggregate HCC growth reaches it

The types are combined with CMS's weights w in 2024+. In 2022–23, BY3 spending by type × PY person-years stands in for them.

**The trend** is f ÷ r.

**Pieces**, per person-year in PY dollars, summing to B − S exactly:

| Piece                                 | Formula                   | Reads as                                                                        |
| ------------------------------------- | ------------------------- | ------------------------------------------------------------------------------- |
| Adjustment                            | A × f                     | Money added (or taken) because of where it is or what it saved before           |
| Risk growth credited                  | (H − A) × f × (1 − 1 ÷ r) | Money its patients' rising risk scores added to the target, after the cap       |
| Spending against its own trended past | (H − A) × f ÷ r − S       | What its own history, grown at CMS's trend, would have cost, less what it spent |

Each piece ÷ B is in savings-rate points. The three sum to the savings rate.

This is accounting, not a model. It says where the dollars sit in CMS's own formula. It doesn't say why the spending piece is what it is. Better care, healthier patients, regression to the mean and the luck of the base years all land there. It is also approximate in two places:

- r is rebuilt from published scores, which are taken as already renormalized (plan definition 17).
- In 2022–23 the weights are a stand-in.

**Checks, set before running.** An ACO-year gets the three-piece split only if all pass. Otherwise it gets two pieces: the adjustment, and the rest.

- **P1. The totals reconcile.** |B − `UpdatedBnchmk`| ≤ $2. B − S must match `BnchmkMinExp` ÷ person-years within $1, which is rounding.
- **P2. The risk ratio explains the update.** Groups are ACOs with the same performance year and agreement start, at least 20 of them. Within each group, the spread (standard deviation) of log(f ÷ r) must be smaller than the spread of log f. Trend is set nationally and regionally, and risk is the ACO's own. So taking out the right risk ratio must tighten every group. A group that fails loses the split for all its ACOs.
- **P3. The trend is plausible.** f ÷ r is between 0.85 and 1.50.
- **P4. Risk is known.** Every type the ACO has person-years in has an HCC score for BY3 and the PY. Where demographic scores are needed (2024+ agreements), they're present too.

## Part 2: money for its patients, and its risk

**Composite risk score.** Each type's HCC score, weighted by the ACO's PY person-years in that type. CMS normalizes each type to about 1.0 nationally, so 1.00 is the national level and the mix of types doesn't move it (`apps/aco/lib/care.ts` `riskScore`). Measured for BY3 and the PY, with growth computed holding the PY mix. Alongside it:

- demographic growth (2024+)
- HCC growth beyond demographic growth
- whether the cap cut it, and how much room is left (`riskHeadroom`)

**Expected cost.** Risk scores don't carry dollars, and ESRD costs several times what the other types do. So expected cost per person-year is

E = Σ over types (person-years × c × HCC) ÷ total person-years,

where c is the program's spending per unit of risk in that type that year. That is the person-year-weighted spending of all ACOs in the type ÷ their person-year-weighted mean HCC score. These are national ACO costs, not the ACO's market.

- **Target per expected dollar:** B ÷ E. Above 1.00, its target is high for how sick its patients are.
- **Spending per expected dollar:** S ÷ E.

The savings rate is 1 − (S ÷ E) ÷ (B ÷ E). Place matters here: Miami's ACOs have high targets and high spending against national costs. So these are always read against ACOs in the same state as well as against everyone.

**Peers.** Each figure gets a percentile among the same groups the app already uses:

- all ACOs that year
- similar patients (case-mix proof)
- similar contract
- same state

Percentiles describe. They don't adjust or rank anything else.

## Part 3: what separates the high savers

The question is program-wide: across ACOs in a year, is the spread in savings rates mostly about the target, or mostly about spending?

**Q1. Variance shares.** The savings rate is the sum of the three pieces (as shares of B). For each PY, the share of the spread across ACOs that comes from each piece is cov(piece, rate) ÷ var(rate). The shares sum to 1. Each gets a bootstrap 95% interval (1,000 resamples of ACOs, seed 0).

- A piece is called **the main source** in a year only if its lower bound is above every other piece's upper bound.
- If no piece qualifies, the app says the sources are mixed.
- ACO-years without the three-piece split are left out of Q1, and the count is reported.

**Q2. Top quarter against the rest.** For each PY, take the median of each piece for the top quarter of savings rates and for the rest, with bootstrap 95% intervals on the difference. A difference is shown as a difference only if its interval excludes zero.

**Q3. Money or spending.** log(B ÷ S) = log(B ÷ E) − log(S ÷ E). The same variance shares as Q1, done twice:

- across all ACOs
- within state, with each ACO's state mean subtracted first (single-state ACOs only)

The within-state result is the one that speaks to "more money for the same patients", and it is the one the app leads with.

**Q4. Use of care.** For each PY: Spearman correlations of the savings rate with admissions, nursing-facility stays and ER visits per 1,000, and with B ÷ E and S ÷ E. Reported with 95% intervals, no thresholds. Associations only.

Nothing here is causal. Whether a regional adjustment or a rise in risk scores is deserved is not something these files can answer. The app says what the benchmark formula credited, and leaves it there.

## Results

To be added after running.
