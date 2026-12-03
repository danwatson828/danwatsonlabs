# Comparing ACO utilization fairly

## The problem

ACOs serve different people, so raw rates mislead. But HCC risk scores predict **cost**. Nothing guarantees they predict admissions, SNF stays or ED visits, and they can hide real performance: coding raises them, and admissions create the diagnoses that feed next year's score. So no adjustment is assumed. Each outcome has to earn one.

The first version of this tool adjusted utilization with HCC on an R² alone. That was not enough evidence, and this protocol replaces it.

## What was known before the rules were set

The rules below were written before fitting the models compared here. Seen earlier: out-of-sample R² of one composition-plus-HCC model, per year, over all ACOs. Seen while writing: the spread of composition inputs, including nursing-home ACOs.

## Data

CMS results files, PY2022–25, ACO-level and aggregate. Full-year ACOs with 5,000+ person-years. Nursing-home ACOs (10% or more long-term institutionalized) are a different population with extreme leverage; they are left out of fitting and scoring and get no adjusted figure.

## Candidates

Every model predicts the log rate after removing the year's mean, so none can explain the national trend.

| Model                    | Inputs                                                               |
| ------------------------ | -------------------------------------------------------------------- |
| National mean            | None                                                                 |
| Composition              | Age bands, female, ESRD, disabled, dual, long-term institutionalized |
| Cost score alone         | Composite HCC                                                        |
| Composition + cost score | Both                                                                 |
| Flexible composition     | Composition with squares and interactions, ridge                     |
| Similar peers            | Mean of the nearest ACOs on composition; no functional form          |

Race is never an input. Geography is not an input, because local practice patterns are part of what is being measured.

## Rules, set in advance

1. **Beats the mean.** Out-of-sample R² of at least 0.20, folds split by ACO so no ACO is in both sides; bootstrap 95% lower bound, resampling ACOs, above 0.10.
2. **Travels.** Fit on PY2022–24 and scored on PY2025 for ACOs not in the fit: R² of at least 0.15.
3. **Calibrated.** Out-of-sample slope 0.9–1.1; every fifth of ACOs by predicted rate within 5% of actual.
4. **Fair by group.** Mean actual ÷ expected within 5% in every quarter of dual, under-65, 85+ and institutionalized share, and every third of size.
5. **Cost score earns its place.** Admitted only if it cuts out-of-sample error by 5% or more over the same model without it, with a 95% interval above zero, **and** tracks sickness rather than coding: when one ACO's score changes, its use must change with it by at least half of what the comparison between ACOs implies, with a 95% interval above zero.
6. **Signal, not noise.** At least 70% of what is left after adjustment is real, not sampling noise.

The simplest passing model within one standard error of the best is used, in the order of the table. If none passes, the published rate is shown unadjusted.

Reported but not a gate: agreement with CMS's own risk-standardized measures, year-to-year persistence, and how far each choice moves ACOs' percentiles.

## What changed after the first run

Disclosed because each was decided with results in view. The numbered rules can only remove an adjustment.

- Model settings had been tuned on all the data. They are now tuned inside each training fold.
- The sampling-noise estimate dropped the largest 1% of changes, which a synthetic test showed biased it low. It is now weighted by its own variance with a 4-standard-deviation cutoff. Reliability fell slightly; no verdict changed.
- Expected rates come from fits that never saw that ACO in any year, averaged over 10 splits. In-sample ones lean toward the ACO's own rate and would excuse part of any outlier.
- **Rule 7, every split.** A model must pass rules 1 (R² only) to 4 on at least 9 of 10 ways of splitting the ACOs. SNF length of stay had passed, barely, on the first split.
- **Rule 8, stable membership.** The cost score must keep half its between-ACO effect, with a 95% interval above zero, among ACOs whose person-years moved under 5%. There, who is assigned barely changes, so growth in the score is closest to coding.
- **Rule 9, outside check.** Where CMS publishes its own risk-adjusted version of an outcome, the adjusted rate must agree with it better than the published rate does, with a 95% interval above zero. Only admissions has one (Measure_484).

## Results

Numbers are in `data/aco/model_results.json` under `case_mix` and on the app's `/case-mix` page, failures included. Rerun: `uv run python -m aco.analyze` (about three minutes).

| Measure                          | Shown as                 | Why                                                                                                                                                                             |
| -------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admissions                       | As published             | Composition + cost score passed rules 1–6 (R² 0.52), then failed 8 (0.38 of a needed 0.48) and 9 (agreement 0.49, against 0.49 published). Composition alone agrees worse, 0.42 |
| SNF stays                        | As published             | R² 0.63, but 6% low for small ACOs and 5% high for large ones                                                                                                                   |
| SNF length of stay               | As published             | R² 0.18 at best                                                                                                                                                                 |
| ED visits, not admitted          | Flexible composition     | R² 0.46. The cost score makes it worse. No outside rate exists to check it against                                                                                              |
| Primary care visits              | As published             | Miscalibrated: the closest model is 21% off for the lowest fifth                                                                                                                |
| Total spend, inpatient spend     | Composition + cost score | R² 0.52 and 0.42                                                                                                                                                                |
| SNF, outpatient and Part B spend | Flexible composition     | R² 0.63, 0.30 and 0.39. Part B's cost score failed rule 8                                                                                                                       |

**The cost score earned a place in none of the five use measures**, and in two of five spend measures.

The app therefore shows published rates by default. Two other bases are one click away: the 30 ACOs whose people are most alike (no model, rates untouched), and the models above where they passed. Each measure shows its percentile on all three, and says when the answer depends on which.

## Limits

- ACO-level shares, not patients. Associations between ACOs needn't hold within them.
- Prices, supply, deaths and social risk beyond dual status aren't inputs.
- Adjusting for dual status can adjust away real differences in care.
- The size check in rule 4 is strict: small ACOs may really use less SNF care, and the rule can't tell.
- Rule 8 can fail from noise as well as coding, because scores move little when membership is stable.
- Measure_484 covers people with multiple chronic conditions, and fewer than half of ACOs have it after PY2022. It uses diagnoses itself.
- Percentile ranges hold this ACO's sampling and model error. Peers' noise isn't removed, so the middle looks more spread out than it is.
