# Where an ACO's savings come from

**Status:** Parts 1–4 run. Spending against an ACO's own trended past is the main source of the spread in savings every year. Adjustments and risk change each give the top quarter a real but smaller edge. Year over year, savings persist (three in four of the top quarter stay there the next year), and a new agreement trades past savings for a larger adjustment, largest for the ACOs that saved before.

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
| Change in risk scores                 | (H − A) × f × (1 − 1 ÷ r) | Money a change in its patients' risk scores added (or took), after the cap      |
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
- within state, with each ACO's state mean subtracted first (single-state ACOs, in states with at least three of them)

The within-state result is the one that speaks to "more money for the same patients", and it is the one the app leads with.

**Q4. Use of care.** For each PY: Spearman correlations of the savings rate with admissions, nursing-facility stays and ER visits per 1,000, and with B ÷ E and S ÷ E. Reported with 95% intervals, no thresholds. Associations only.

## Part 4: year over year

Added on 2026-12-08, after Q1–Q4 were run and before this part was. The question: do the ACOs that save keep saving, and does saving before bring a bigger adjustment later?

**Pairs.** An ACO counts in PY t when it is in the Part 1 table in both t − 1 and t (t = 2023, 2024, 2025). Its **past piece** is own + risk where it has the three-piece split, and the rest otherwise, so every ACO has one. Bootstraps resample pairs, 1,000 times, seed 0, with rows in ACO ID order.

**Q5. Does it persist?** For each t, Spearman correlations (ties at their mean rank) between t − 1 and t of the savings rate, the adjustment piece and the past piece.

- **Persists strongly** if the interval's lower bound is at least 0.5.
- **Persists weakly** if the lower bound is above zero but under 0.5.
- **Doesn't persist** otherwise.

**Q6. Staying on top.** Of the pairs in the top quarter of savings rates in t − 1, the share in the top quarter in t. Chance is 25%. "Top savers tend to stay on top" only if the interval's lower bound is above 25%.

**Q7. A new agreement.** An ACO **renews** in t when its agreement start date in t differs from the one in t − 1. CMS rebases the target at a new agreement, so the own trended past is reset to recent spending. Compare the change from t − 1 to t in the savings rate, the adjustment piece and the past piece, renewing against continuing ACOs (medians, difference with a bootstrap interval).

- "A new agreement costs savings" only if the difference in the savings rate has an interval below zero.
- A piece is named as carrying it only if its own difference's interval excludes zero.
- Reported only where at least 20 ACOs renew.

**Q8. Does saving before bring a bigger adjustment?** Among ACOs that renew in t, Spearman of the savings rate in t − 1 with the adjustment piece in t, with a bootstrap interval. Reported with the count of each adjustment type among them (from 2024, prior-savings or regional), only where at least 20 renew. The prior-savings adjustment is built from savings in earlier agreements, so a link is expected from 2024. Its size is the finding.

Renewing is a choice: an ACO that expects to lose under a new target may leave, and leaving isn't in these pairs. So Q7 and Q8 describe the ACOs that stayed.

Nothing here is causal. Whether a regional adjustment or a rise in risk scores is deserved is not something these files can answer. The app says what the benchmark formula credited, and leaves it there.

## Results

Run 2026-12-08 on the committed dataset. Numbers: `data/aco/model_results.json` under `savings_sources`. Tested in `pipelines/tests/test_aco_outputs.py`.

### Checks

| PY   | ACOs | Three pieces | Not split: totals | Not split: risk | Not split: group |
| ---- | ---- | ------------ | ----------------- | --------------- | ---------------- |
| 2022 | 481  | 479          | 1                 | 1               | 0                |
| 2023 | 452  | 447          | 2                 | 3               | 0                |
| 2024 | 476  | 469          | 2                 | 5               | 0                |
| 2025 | 471  | 135          | 3                 | 7               | 326              |

P2 passed in all 14 groups of PY2022–2024 and in PY2025's 2022 and 2023 starts. Taking out the rebuilt risk ratio tightened the update factor every time: for PY2024's 2024 starts, the spread fell from 0.020 to 0.013. It **failed for PY2025's 2024 starts (0.028 to 0.033) and 2025 starts (0.018 to 0.022)**: dividing by the ratio made the spread wider. So for the 326 ACOs in those groups, the published scores don't rebuild the risk adjustment CMS applied. They get two pieces, the adjustment and the rest, as the rule says. Why is open. A change in how PY2025 scores were published for agreements under the 2024 rule is one possibility. This protocol doesn't test it.

### Q1. Where the spread in savings rates comes from

Share of the spread across ACOs, with 95% intervals.

| PY   | Adjustment     | Risk change     | Own trended past | Main source                              |
| ---- | -------------- | --------------- | ---------------- | ---------------------------------------- |
| 2022 | 17% (14 to 21) | 14% (8 to 20)   | 68% (61 to 75)   | Own past                                 |
| 2023 | 13% (8 to 18)  | 15% (8 to 21)   | 73% (64 to 81)   | Own past                                 |
| 2024 | 10% (5 to 14)  | 7% (0 to 14)    | 83% (74 to 92)   | Own past                                 |
| 2025 | 8% (−1 to 21)  | −10% (−21 to 4) | 101% (79 to 117) | Own past (135 ACOs, 2022–23 starts only) |

### Q2. The top quarter against the rest

Medians, in savings-rate points.

| PY   | Savings rate, top / rest | Adjustment, top / rest | Risk change, top / rest | Own past, top / rest |
| ---- | ------------------------ | ---------------------- | ----------------------- | -------------------- |
| 2022 | 8.3 / 2.2                | 2.6 / 1.2              | 0.4 / −0.8              | 5.1 / 1.5            |
| 2023 | 8.9 / 2.6                | 2.5 / 1.3              | 0.4 / −1.5              | 6.5 / 2.4            |
| 2024 | 9.6 / 3.2                | 2.3 / 1.5              | 0.0 / −1.2              | 8.2 / 2.5            |

The top quarter's edge from its adjustment is 0.8 to 1.4 points and from risk change 1.2 to 1.9 points, every year, with intervals that exclude zero. Most of its edge, 4 to 6 points, is spending against its own trended past.

### Q3. Money for its patients, or spending

Share of the spread in log(B ÷ S) from target per expected dollar ("money") and from spending per expected dollar ("thrift").

- **Within state**, thrift is the main source every year: 141%, 152%, 120% and 112% in 2022–2025. Money's share is negative (−41%, −52%, −20%, −12%). Among ACOs in the same state, a more generous target per unit of risk goes with spending more, and slightly lower savings.
- **Across all ACOs**, thrift is the main source in 2022–2024. In 2025 neither clears the other (money 37%, −9 to 79; thrift 63%, 21 to 109).

### Q4. Use of care

Spearman correlations of the savings rate with each figure. Tied values take their mean rank, so the result doesn't depend on row order or machine.

| PY   | Admissions | SNF stays | ER visits | Target per expected $ | Spending per expected $ |
| ---- | ---------- | --------- | --------- | --------------------- | ----------------------- |
| 2022 | −0.14      | −0.19     | −0.14     | −0.10                 | −0.43                   |
| 2023 | −0.21      | −0.16     | −0.20     | −0.05                 | −0.43                   |
| 2024 | −0.19      | −0.21     | −0.23     | 0.00                  | −0.41                   |
| 2025 | −0.24      | −0.28     | −0.26     | −0.02                 | −0.39                   |

Savers use somewhat less hospital, SNF and ER care, but the link is weak. Spending for how sick the patients are is the strongest correlate. Target per expected dollar barely moves with the savings rate across the program.

### Q5. Does it persist?

Spearman correlation between last year and this year, with 95% intervals. Pieces are points of the target, as in Q1.

| PY pair   | Pairs | Savings rate        | Adjustment          | Past                        |
| --------- | ----- | ------------------- | ------------------- | --------------------------- |
| 2022→2023 | 414   | 0.76 (0.71 to 0.81) | 0.93 (0.90 to 0.95) | 0.71 (0.64 to 0.77)         |
| 2023→2024 | 407   | 0.76 (0.70 to 0.81) | 0.87 (0.83 to 0.90) | 0.67 (0.60 to 0.73)         |
| 2024→2025 | 418   | 0.64 (0.58 to 0.70) | 0.71 (0.64 to 0.77) | 0.42 (0.33 to 0.51), weakly |

The savings rate **persists strongly** every year. So does the adjustment, but that is mostly the formula: it is set when an agreement starts and barely moves inside one. The past piece persists strongly through 2024 and weakly into 2025, the year 172 of the 418 pairs started a new agreement.

### Q6. Staying on top

| PY pair   | Top quarter last year | Still top quarter | Share (95% interval) |
| --------- | --------------------- | ----------------- | -------------------- |
| 2022→2023 | 104                   | 79                | 76% (69 to 82)       |
| 2023→2024 | 102                   | 76                | 75% (66 to 81)       |
| 2024→2025 | 105                   | 63                | 60% (53 to 69)       |

Chance is 25%. **Top savers tend to stay on top**, every year.

### Q7. A new agreement

Median change from last year in points, renewing against continuing ACOs. PY2023 had 12 renewals, under the 20 the rule needs, so it isn't reported.

| PY   | Renew / continue | Savings rate                     | Adjustment                     | Past                             |
| ---- | ---------------- | -------------------------------- | ------------------------------ | -------------------------------- |
| 2024 | 71 / 336         | −0.2 / +0.7; −1.0 (−1.4 to 0.2)  | +0.8 / −0.1; +0.8 (0.6 to 1.5) | −0.8 / +0.8; −1.6 (−2.5 to −0.6) |
| 2025 | 172 / 246        | −1.2 / +0.9; −2.1 (−2.8 to −1.4) | +1.3 / −0.1; +1.3 (1.0 to 1.6) | −2.7 / +1.1; −3.7 (−4.3 to −2.7) |

Each cell is renewing / continuing, then the difference with its interval. In PY2025 **a new agreement costs savings**: about 2 points. In PY2024 the interval includes zero, so the rule doesn't name a cost. Both years, both pieces move: rebasing takes 1.6 to 3.7 points from the past piece, and a larger adjustment gives back 0.8 to 1.3.

### Q8. Does saving before bring a bigger adjustment?

Among renewing ACOs, Spearman of last year's savings rate with this year's adjustment.

| PY   | Renewing (with an adjustment) | ρ (95% interval)    | Regional: count, median | Prior savings: count, median | None | Population |
| ---- | ----------------------------- | ------------------- | ----------------------- | ---------------------------- | ---- | ---------- |
| 2024 | 71 (71)                       | 0.69 (0.53 to 0.81) | 52, 3.0 points          | 15, 1.2 points               | 4    | 0          |
| 2025 | 172 (168)                     | 0.72 (0.63 to 0.79) | 104, 3.4 points         | 60, 2.5 points               | 4    | 4          |

Yes, strongly: the ACOs that saved most before start their new agreement with the largest adjustments. Most of them got a regional adjustment, not the prior-savings one, and it was the larger of the two. The regional adjustment credits an ACO whose past spending sits below its region's, so the link runs mostly through ACOs that spent little for their market, saved, and had that gap written into the new target. Population-adjusted ACOs have no adjustment in this dataset (PopulationAdj isn't kept), so they're left out of ρ.

### What this means for reading one ACO

Program-wide, savings are mostly about spending against an ACO's own history, and that piece mixes better care, a high-cost past and luck. The very top can be a different kind of ACO. In PY2025, the three highest savings rates (A2973, A5220, A5069) all had:

- very sick patients (composite risk 1.57–1.59)
- the program's highest use of hospital and ER care (98th–99th percentile)
- targets at the 99th–100th percentile for that risk

Their savings sit in "own trended past", and that past was expensive. For ACOs like these, the money is the story. So the app shows both lenses for every ACO: the pieces of its savings, and its target and spending per expected dollar against similar ACOs.

Across the ten highest savings rates of each year, two kinds stand out (target per expected dollar, percentile among that year's ACOs):

| PY   | Top fifth or higher | Bottom 30% | In between |
| ---- | ------------------- | ---------- | ---------- |
| 2022 | 1                   | 4          | 5          |
| 2023 | 3                   | 4          | 3          |
| 2024 | 5                   | 2          | 3          |
| 2025 | 5                   | 4          | 1          |

- **A high target for its patients' risk.** Very sick patients, hospital use near the top of the program, and an adjustment and risk change that usually add little or take money away (A5220 in PY2025: −2.1 and −4.2 points). The savings are a cut from an expensive past.
- **A low target, and lower spending.** Risk scores often near the top of the program, but a target well under what those scores predict, and spending lower still. Adjustment and risk change usually add a few points (A2772 in PY2024: +0.5 and +2.9), though in PY2025 risk change took 7 to 8 points from two of them.

Both kinds get most of their savings from the own-past piece. This is a description of ten ACOs a year, not a test; the app shows it on Insights → Where savings come from, computed from the same data.

Year over year (Q5–Q8), saving is a habit more than a lucky year: three in four of the top quarter are still there a year later. A new agreement is where the pieces trade places. The target is rebased to recent, lower spending, so the past piece shrinks, and the adjustment grows, most for the ACOs that saved before. So for one ACO, the agreement start date matters: a high saver early in an agreement is earning against an older, higher past; the same ACO after renewing earns more of its savings from the adjustment.
