# Is it the ACO, or where it is?

**Status:** Run. Three of five measures passed, and those are on each ACO's page.

Code: `pipelines/aco/market.py` (the data), `pipelines/aco/market_proof.py` (the rules). Results: `data/aco/model_results.json` under `market`. Data: `data/aco/aco_market.parquet`.

## The problem

An ACO's rates are compared with ACOs elsewhere. Some of any gap belongs to the area: hospital supply, SNF supply, how doctors there practice. A reader can't tell a gap the ACO made from one it inherited.

This protocol decides whether the app may say so. It is **not an adjustment**. [Case mix](aco-case-mix.md) leaves geography out because local practice is part of what's being measured, and that stands. Percentiles, peers and targets don't change. The most this can add is a second line: how the ACO's counties compare with the country.

## Data

CMS public, aggregate files.

| File                                                                                                                                                                                                                    | Use                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [Assigned beneficiaries by county](https://data.cms.gov/medicare-shared-savings-program/number-of-accountable-care-organization-assigned-beneficiaries-by-county), 2022–24                                              | Where each ACO's person-years live                                                                           |
| [Medicare Geographic Variation, county](https://data.cms.gov/summary-statistics-on-use-and-payments/medicare-geographic-comparisons/medicare-geographic-variation-by-national-state-county), 2022–24, all ages combined | Use per 1,000 people enrolled in both Part A and Part B, with no Medicare Advantage at any point in the year |

Neither has 2025 yet. An ACO's **market rate** is the county rate averaged over the counties its people live in, weighted by its person-years in each.

| ACO measure        | County measure           | Note                                                                                                      |
| ------------------ | ------------------------ | --------------------------------------------------------------------------------------------------------- |
| Admissions         | Inpatient covered stays  | CMS joins consecutive acute claims into one stay                                                          |
| SNF stays          | SNF covered stays        |                                                                                                           |
| SNF length of stay | SNF covered days ÷ stays |                                                                                                           |
| ED visits, all     | ER visits                | The county file counts visits that end in admission, so the ACO's total is used, not the usual ED measure |
| Total spend        | Actual Medicare payments | ACO spend is truncated and drops IME and DSH, so levels differ                                            |
| Primary care       | None                     | The county file counts all evaluation and management, so it's left out                                    |

The two files count different people in different ways. Levels are never compared, only each one's ratio to its own national average.

**Traps.** County codes are SSA codes, not FIPS, and the 2024 file drops their leading zeros. The county rates use FIPS, so counties are joined on state and name, with a tested list of exceptions. Connecticut's counties don't line up with the rates file, so they need a state-level rate. Counts of 1–10 are hidden.

## What was known before the rules were set

PY2024 only, read in memory, 449 ACOs, ten folds. This is why the question is worth asking. It isn't evidence for the rules below.

| Measure          | Composition R² | Market R² | Both |
| ---------------- | -------------- | --------- | ---- |
| Admissions       | 0.37           | 0.44      | 0.64 |
| SNF stays        | 0.57           | 0.42      | 0.76 |
| Total spend      | 0.42           | 0.31      | 0.57 |
| ED, not admitted | 0.42           | 0.25      | 0.51 |

The ED row compared the wrong ACO measure with the county one; the table above corrects that. Slopes of 0.88 (admissions), 0.97 (SNF stays) and 0.60 (spend) were also seen, as was a weaker but still clear correlation among ACOs with under 10% of their market's people (admissions 0.54 against 0.67, SNF stays 0.60 against 0.65). So was how far a market ratio would move percentiles: a median of 16 points on admissions and 12 on SNF stays. All 476 ACOs match, and the median has 97.5% of its person-years in counties that aren't hidden.

ACOs sharing a market are too few to be peers: at least a quarter of their people's counties in common leaves a median of 2 others. So "similar market" won't be a peer group.

## Rules, set in advance

Full-year ACOs with 5,000+ person-years, nursing-home ACOs left out, as in case mix. Composition is the same eight inputs. Everything is the log of the ratio to that year's mean. Each measure passes or fails on its own.

1. **Covered.** An ACO gets a figure only if 90% of its person-years are in counties with a rate.
2. **Adds something.** Beyond composition, out-of-sample R² rises by at least 0.10 in each of PY2022, 2023 and 2024, folds split by ACO, with a bootstrap 95% lower bound above 0.05. Holds on at least 9 of 10 ways of splitting.
3. **Not its own shadow.** An ACO is part of its market. Among ACOs with under 10% of their market's people, the slope keeps at least three quarters of its size, with a 95% interval above zero.
4. **Travels.** Fit on PY2022–23 and scored on PY2024 for ACOs not in the fit: R² rises by at least 0.07.
5. **Local, not just regional.** Beyond composition and state, the market still has a slope with a 95% interval above zero.
6. **Placebo.** With markets shuffled among ACOs of the same size third, R² rises by less than 0.02.
7. **May be split.** To say how much of a gap is the market's, the slope's 95% interval must sit inside 0.75–1.25. Otherwise the market's own ratio is shown and nothing is attributed.
8. **May be a year old.** PY2025 uses the 2024 market only if last year's market passes rules 2 and 3 for PY2023 and PY2024 and correlates at least 0.95 with that year's own.

Failures are published beside passes.

## What changed after the first run

The eight rules were written before the fits and weren't edited. On the first run every measure passed rules 2 to 6. Three checks were then added with that result in view, each threshold set before it was computed. They can only take a pass away.

- **Rule 9, without itself.** An ACO's own people are a median 14% of its market, so its own rate is part of what it's compared with. With them taken out, the slope must keep three quarters of its size, with a 95% interval above zero. Approximate: the ACO's rate is assumed the same in every county. On synthetic ACOs it recovers a true slope of 1.0, 0.7 or 0.4 to within 0.06.
- **Rule 10, local without itself.** A synthetic test showed rule 5 can be fooled: where use differs only by state, an ACO's own people leak into its market and look local. Rule 5 is repeated with them taken out.
- **Rule 11, beyond sickness.** Added to composition and the HCC cost score together, the market must still raise R² by 0.05.

Choices the rules left open, made before the first run: state is each ACO's share of people in every state; the placebo shuffles within year and takes the worst of 10.

## Results

1,333 ACO-years, 565 ACOs. Six ACO-years fail rule 1. R² is out of sample, composition alone then with the market.

| Measure            | PY2022      | PY2023      | PY2024      | Slope | Own share under 10% | Without itself   | Verdict                              |
| ------------------ | ----------- | ----------- | ----------- | ----- | ------------------- | ---------------- | ------------------------------------ |
| Admissions         | 0.32 → 0.65 | 0.32 → 0.61 | 0.27 → 0.65 | 0.79  | 0.67                | 0.66 (0.58–0.74) | Passes. No split. A year old is fine |
| SNF stays          | 0.58 → 0.74 | 0.61 → 0.76 | 0.56 → 0.75 | 0.68  | 0.58                | 0.53 (0.45–0.61) | Passes. No split. A year old is fine |
| SNF length of stay | 0.11 → 0.77 | 0.16 → 0.74 | 0.20 → 0.75 | 0.99  | 0.89                | 0.88 (0.81–0.95) | Passes. May be split. Not a year old |
| ED visits, all     | 0.48 → 0.69 | 0.46 → 0.66 | 0.48 → 0.67 | 0.83  | 0.83                | 0.61 (0.50–0.72) | Fails rule 9: 0.736 of a needed 0.75 |
| Total spend        | 0.36 → 0.59 | 0.35 → 0.53 | 0.34 → 0.56 | 0.57  | 0.48                | 0.43 (0.35–0.51) | Fails rule 9: 0.749 of a needed 0.75 |

Both failures are close, and both passed everything set in advance. They stay failures. Spend also fails rule 8.

- Every measure passes the placebo. The worst shuffle raises R² by 0.002.
- Every measure keeps a local slope within state with the ACO taken out: 0.55, 0.50, 0.77, 0.53 and 0.33, all intervals above zero.
- Length of stay fails rule 8 on one part: last year's market correlates 0.949 and 0.942 with this year's, against 0.95.
- Length of stay is the measure composition explains least and the market most.

## What the app may show

| Measure            | PY2022–24          | PY2025                          |
| ------------------ | ------------------ | ------------------------------- |
| Admissions         | The market's ratio | 2024 market, labeled a year old |
| SNF stays          | The market's ratio | 2024 market, labeled a year old |
| SNF length of stay | The market's ratio | Nothing                         |
| ED visits, spend   | Nothing            | Nothing                         |

Two ratios side by side: this ACO against the typical ACO, its counties against the typical ACO's counties. The plan said "against the country". The test was run against the typical ACO's counties, so that is what's shown: a ratio to the country would be a figure no rule looked at. Length of stay may be split under rule 7, but only for years before the current one, and its within-state slope without itself runs as low as 0.66. So the app should attribute nothing.

`market_proof.export` writes `data/aco/market.json` with only the measures that passed. Typical is the geometric mean that year, over the ACOs shown. PY2025 uses those ACOs' 2024 counties. Every other ACO has one of three reasons, and gets no figure:

| Reason            | PY2022 | PY2023 | PY2024 | PY2025 | Meaning                                                                                                                |
| ----------------- | ------ | ------ | ------ | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| `not_tested`      | 22     | 29     | 27     | 30     | Left mid-year, under 5,000 person-years, 10% or more institutionalized, or composition hidden: outside what was tested |
| `no_market_year`  | 0      | 0      | 0      | 49     | Not in the 2024 county file                                                                                            |
| `hidden_counties` | 2      | 2      | 2      | 3      | Rule 1                                                                                                                 |
| Shown             | 458    | 422    | 447    | 390    |                                                                                                                        |

The page never says one ratio made the other. Within 2% reads "about typical". An axis holds 98% of ACOs and the one being read; the rest are drawn at the edge, which the page says.

Rerun: `uv run python -m aco.build`, then `uv run python -m aco.analyze`. CI refits this part from the committed data.

## Limits that no result removes

- Association. A high-use market may be why an ACO is high, or high-use ACOs may be why the market is.
- A hard market excuses nothing, and benchmarks already carry a regional part.
- County rates cover all of Original Medicare there. Assigned people saw a primary care clinician, so they are a different mix.
- Medicare Advantage takes healthier or sicker people out of a county's rates, by a share that differs by county.
- A sicker county has a higher rate. Rule 11 covers the sickness HCC measures, and nothing more.
- Small-area rates are noisy, which pulls slopes toward zero.
