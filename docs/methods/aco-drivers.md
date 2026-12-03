# What goes with saving more

Code: `pipelines/aco/analyze.py`, `pipelines/aco/quality.py`. Results: `data/aco/model_results.json`. Page: `/drivers`. Associations across ACOs, PY2022–25. None of this proves cause.

## Levels: twelve drivers of savings rate

One driver at a time against gross savings as a share of benchmark, controlling for year and track, errors grouped by ACO, Benjamini-Hochberg at 5% within each way of fitting. Every driver tested is reported. Each is fit four ways:

| Fit                   | What it guards against                                                                |
| --------------------- | ------------------------------------------------------------------------------------- |
| Every ACO             | Nothing. It is the plain answer                                                       |
| Without nursing homes | ACOs with 10% or more long-term institutionalized people are a different population   |
| Without extremes      | Rows outside the 1st–99th percentile of the driver or savings rate; they set the line |
| Ranks                 | The driver's rank instead of its value, so distance from the middle can't dominate    |

The verdict is `holds` if all four detect it with one sign, `none` if none do, and `outliers` otherwise.

### What changed, and why

The first version fit only every ACO. It reported that admissions, SNF stays and ED visits had no link to savings rate (admissions: −0.01 points per SD, −0.55 to 0.54). Plotting tenths of ACOs showed the opposite: the median PY2025 savings rate falls from 7.0% in the tenth with the fewest admissions to 2.1% in the tenth with the most. A few ACO-years with several times the usual use were setting the line.

| Driver     | Every ACO | Without nursing homes | Without extremes | Ranks   |
| ---------- | --------- | --------------------- | ---------------- | ------- |
| Admissions | −0.01     | −0.42                 | −0.55\*          | −0.73\* |
| SNF stays  | +0.12     | −0.42                 | −0.45\*          | −0.72\* |
| ED visits  | −0.19     | −0.41                 | −0.39\*          | −0.48\* |

Points of savings rate per standard deviation; \* detected. Each fit uses its own standard deviation: admissions is 83 per 1,000 with every ACO and 50 without the extremes, so the trimmed column is for a smaller step. Detection doesn't depend on it. Nursing-home ACOs explain part of it, not all.

The checks were added with these results in view. Trimming at 1% was already the stress test for the change models; ranks and the nursing-home rule came after. They can only move a verdict toward "depends on how you ask", not make a driver hold.

## Together: ten drivers in one model

One at a time, drivers that travel together share credit. The joint model puts the ten non-quality drivers in at once, with the same controls, fits, correction and verdict. Scored on PY2025 after fitting earlier years, centered by track, so only differences between ACOs count:

| Fit on                         | Scored on                                                                      | Explains |
| ------------------------------ | ------------------------------------------------------------------------------ | -------- |
| Earlier years without extremes | 400 ACOs whose drivers sit inside the earlier years' 1st–99th percentile range | 9%       |
| Earlier years, every ACO       | All 471                                                                        | 3%       |

Who is scored is decided by the drivers and earlier years alone. A first version trimmed PY2025 by its own savings rates too and read 11%; a holdout can't use its answers to choose its questions.

| Driver                                  | Alone | Together | Joint verdict    |
| --------------------------------------- | ----- | -------- | ---------------- |
| Share dually eligible                   | +0.51 | +1.00    | Holds            |
| Risk score growth, aged non-dual        | +0.63 | +0.75    | Holds            |
| Low-revenue ACO                         | +1.04 | +0.63    | Holds            |
| Primary care visits                     | +0.86 | +0.59    | Holds            |
| Admissions                              | −0.55 | −0.63    | Depends on fit   |
| SNF stays                               | −0.45 | −0.39    | Depends on fit   |
| ED, SNF length of stay, SNF price, size | –     | –        | Nothing detected |

Points of savings rate per standard deviation, without extremes. SNF length of stay held one at a time (+0.35) and is +0.11 here, not detected.

## Changes: one ACO against itself

Year-over-year changes in admissions, SNF stays, ED visits and primary care visits against changes in spend, benchmark and gross savings per person-year, with year effects. Fit through PY2024 and scored on PY2025. The gross model is refit four more ways; the SNF link shrinks by about three quarters without extremes. On the page, coefficients are scaled to a typical year's move: half the 16th–84th percentile spread of yearly change, times the PY2025 median rate.

## Quality measures

212 tests: each measure against admissions, SNF stays, ED visits and savings rate, in 2022–23 and 2024–25 separately. A link holds up only if it is detected between ACOs and within an ACO year to year, each with and without the extremes, all with one sign. One does: unplanned admissions for people with multiple chronic conditions, with admissions, which is partly arithmetic. Before the extremes check, three did; the two that fell are CAHPS measures against ED visits.

## Limits

- ACO-level data. Links between ACOs needn't hold for patients or within ACOs.
- The joint model is still linear, and collinear use measures split what they share.
- Trimming drops real ACOs. That is why the untrimmed answer stays on the page.
