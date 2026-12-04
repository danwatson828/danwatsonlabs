# How much avoided care comes back?

**Status:** Fit and read. **The assumption stays at 25%, 10% to 50%, for both levers.** The county estimate failed a rule for each. One published study qualifies for SNF and points higher, and none for inpatient.

Code: `pipelines/aco/returning.py`. Data: `data/aco/county_spend.parquet`. Results: `returning_care` in `data/aco/model_results.json`, refit in CI.

## The problem

Every upside dollar in the app rests on one number with no source: 25% of avoided inpatient and SNF spend "returns as other care", ranging 10% to 50%. A patient kept out of a SNF may get home health instead. The page calls it an assumption and lets the reader change it, but it still sets the front page's figure and every gap's dollars.

This protocol decides whether that number can be replaced by evidence, kept, or only bounded. Two sources: public data already pinned here, and published studies.

## What is being estimated

The **returned share** of a lever: for each dollar of inpatient or SNF spend avoided, how many cents of other Medicare spend appear. The scenario moves admissions and SNF stays as separate levers, so other spend is everything except those two: home health, rehabilitation and long-term hospitals, hospice, outpatient, physician services, equipment and the rest. A stay that becomes a readmission is the admissions lever's business, not this one's.

## Data

[Medicare Geographic Variation, county](https://data.cms.gov/summary-statistics-on-use-and-payments/medicare-geographic-comparisons/medicare-geographic-variation-by-national-state-county), 2014–2024, all ages: standardized payments per person, which take out regional prices. CMS public, aggregate, already in `sources.toml`. Checked before these rules: the 17 categories plus other Part B services add to total payments in every year (ratio 1.0000), so "everything else" is exact. `IP` is separate from rehabilitation and long-term hospitals.

Counties with 5,000+ people in Original Medicare in both years, about 1,100 to 1,300 a year. Year-to-year changes ending in 2015–19 and 2023–24. No change touching 2020, 2021 or their rebound, because the pandemic moved every category for reasons that aren't substitution.

Change in other spend, on change in inpatient and change in SNF spend together, with state-by-year effects and changes in average age, share female, share dual and Medicare Advantage share. Standard errors clustered by state. Returned share is minus the slope.

## Which way it is wrong

This is an association, and the main bias has a known direction. When a county's people get sicker, inpatient, SNF and other spend all rise together. That pushes the slope up and the returned share **down**. Noise in shared denominators does the same. So the data are more likely to say nothing returns than to say too much does.

That decides what the estimate may do: **it may raise the assumption. It may never lower it.** Lowering it would raise every upside in the app on evidence biased toward doing that. Only a published study with a causal design may lower it.

## What was known before the rules were set

- ACO year-to-year changes, already published in `model_results.json`: total spend moves $25,300 for one more admission and $8,500 for one more SNF stay. The first is more than an admission costs, which is the sickness bias above.
- I know from memory, without figures I'd rely on, that studies of home health against SNF and of MSSP post-acute use found savings with little offset.
- No county regression of any kind has been run.

## Rules for the county estimate

Each lever passes or fails alone.

1. **Recovers a known answer.** On synthetic counties with returned shares of 0, 0.25 and 0.5 and no sickness shock, within 0.03. With a sickness shock, the estimate is below the truth.
2. **Precise.** 95% interval no wider than 0.20.
3. **Stable.** 2015–19 and 2023–24 within 0.15 of each other. One-year and three-year changes (ending 2017–19) within 0.15.
4. **Not noise.** Counties with 20,000+ people within 0.10 of all.
5. **Negative control.** Ambulatory surgery and outpatient dialysis can't stand in for a hospital or SNF stay. Their combined slope is within 0.02 of zero, or its interval includes zero.
6. **Not backwards.** Next year's change in the lever, with this year's held equal, has a slope on this year's other spend within 0.05 of zero, or its interval includes zero.
7. **Another population.** The same regression on ACO year-to-year changes, PY2022–25, with inpatient defined as ACO files define it, is within 0.15 of the county one defined the same way.

| Outcome                     | What it may do                                                           |
| --------------------------- | ------------------------------------------------------------------------ |
| All seven, above the base   | The estimate becomes that lever's base, its interval the range's low end |
| All seven, at or below base | Nothing. Reported                                                        |
| Fails any                   | Nothing. Reported, with the rule it failed                               |

Failures are published beside passes.

### Settled in code, before any fit

The rules above left these open. Each was fixed on synthetic counties and on counts of missing values, with no slope looked at.

- **Rule 3, three years against one.** The three-year estimate must be within 0.15 of both the one-year changes ending 2017–19 and the full one-year estimate.
- **Rule 7, ACO side.** ACOs cross states, so the effects are by year and errors cluster by ACO. ACO files have no average age or Medicare Advantage share: the controls are changes in share aged 75–84, share 85+, share female and share dual. Dollars are actual, not standardized. Mid-year terminations are out.
- **Rule 7, county side.** CMS hides long-term hospital spend in a third of county-years, because ten or fewer people used one. Those counties are left out of that comparison, not set to zero. "Everything else" is exact in every county either way, since it's total minus inpatient minus SNF.
- **Intervals** use a t distribution with clusters minus one degrees of freedom.
- **Weak control.** CMS rounds average age to whole years.

## Rules for published studies

A study counts only if it has all of:

1. US Original Medicare.
2. A causal design: randomized, instrumental variable, difference-in-differences or regression discontinuity.
3. Both the lever's own spending and total or other spending, **from its own tables**, so the returned share can be worked out as 1 − net saving ÷ lever saving.
4. A full text that was read. A figure seen only in an abstract or a news story doesn't count, and is listed as unread.

Two or more for a lever: the base is their median, the range their lowest to highest. One: it's shown beside the assumption, and the assumption stays. None: the assumption stays, and the page says what was looked for. Studies that don't qualify are listed with the rule they miss.

If both sources speak, the published one sets the base, and the county estimate may only raise it.

## What can change in the app

Two defaults instead of one, inpatient and SNF, each with a source line or the words "assumption". Nothing else. The reader can still set them.

# Results

Fit 2026-12-03, once, after everything above was written. No rule was changed after the fit. One rule for studies was added, and it's marked.

## County estimate

Dollars of other Medicare spend that appear per dollar avoided. Negative means other spend fell too.

| Check                                          | Inpatient                     | SNF                          |
| ---------------------------------------------- | ----------------------------- | ---------------------------- |
| **Estimate** (8,734 changes)                   | **−0.33** (−0.37 to −0.29)    | **−0.04** (−0.11 to 0.03)    |
| 1. Recovers a known answer                     | Pass, in the tests            | Pass, in the tests           |
| 2. Interval ≤ 0.20 wide                        | Pass, 0.07                    | Pass, 0.14                   |
| 3. 2015–19 against 2023–24                     | Pass, −0.34 and −0.32         | Pass, −0.02 and −0.09        |
| 3. Three-year against one-year, ending 2017–19 | Pass, −0.35 and −0.33         | Pass, 0.00 and −0.04         |
| 4. Counties of 20,000+                         | Pass, −0.26                   | **Fail, −0.19** (0.15 apart) |
| 5. Negative control, slope                     | Pass, 0.007                   | Pass, −0.009                 |
| 6. Not backwards, slope                        | Pass, −0.002                  | Pass, −0.042, includes zero  |
| 7. ACOs against counties, same definition      | **Fail, −0.64** against −0.21 | Pass, 0.07 against −0.08     |
| May change the app                             | No                            | No                           |

Both would have changed nothing even with every rule passed, because both are below 25%.

- **Inpatient.** A county whose inpatient spend falls a dollar also sees 33 cents of other spend fall. Some of that is expected: an avoided stay also avoids the physician bills and rehab around it. Some is people being less sick that year. These data can't tell the two apart, and ACOs show twice the effect, which is why it fails rule 7.
- **SNF.** Nothing returns on average, but the answer depends on county size, so it fails rule 4.
- **What it can't do.** A zero or a negative here isn't evidence that nothing returns. The bias runs that way, as set out before the fit.

## Published studies

| Study                                                                                                        | Lever | What its tables give                                                                                                                                                            | Counts?                     |
| ------------------------------------------------------------------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| [SNF copayments, Health Services Research 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6863243/), Table 4  | SNF   | Instrumental variable, 291,134 stays. One more SNF day: SNF payment +$591 (585 to 596), Part A payments over 90 days +$396 (361 to 431). Returned share 1 − 396 ÷ 591 = **33%** | Yes. The only one           |
| [Mandatory joint replacement bundles, NEJM 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6504974/), Table 3 | SNF   | Difference-in-differences. SNF −$527 (−611 to −443). Everything outside inpatient and SNF adds to −$242, most of it rehabilitation hospitals (−$227). Returned share −46%       | No, by the rule added below |

### What the one SNF study can and can't say

- It covers the last days of a stay, for people partway through a benefit period who aren't dually eligible. It isn't about people who never go to a SNF.
- It counts Part A only, so any outpatient or physician care that returns is missing. It also counts readmissions, which this app puts on the admissions lever.
- **Its own check moves.** The payment for the hospital stay before the SNF should not depend on SNF days, and the authors say so. It rises $97 (78 to 115). Taken out of the $396, the returned share would be 1 − 299 ÷ 591 = **49%**.
- So 33% is a figure to show beside the assumption. It isn't strong enough to be the base, and the rule says one study can't be.

### The rule added after reading

**The policy must act on the lever, not on the categories the returned share is measured in.** Bundled payment rewards hospitals for lower rehabilitation and long-term hospital spend as well as SNF, so their fall isn't a reply to fewer SNF days. I added this after seeing that study's numbers. Without it, the two studies would have given a median of −6%, and the assumption would have dropped and every upside in the app risen. A rule added late may only take a pass away, and this one does.

### Not read

None of these counts until its full text and tables are read. The sites that hold them turned away automated readers, or the papers are PDFs. No check meant to stop automated readers was bypassed.

| Study                                                                                                                                                                                                                                                              | Why it matters                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Werner 2019, JAMA Internal Medicine, [PMC6503560](https://pmc.ncbi.nlm.nih.gov/articles/PMC6503560/). Home health against SNF                                                                                                                                      | The closest design to a SNF stay avoided altogether. Abstract only |
| McWilliams 2017, JAMA Internal Medicine. MSSP and post-acute care                                                                                                                                                                                                  | The same program as this app                                       |
| Finkelstein 2018, JAMA, [PMC6142993](https://pmc.ncbi.nlm.nih.gov/articles/PMC6142993/). Randomized joint replacement bundles                                                                                                                                      | Also a bundle, so the added rule would likely leave it out         |
| Shi 2024, Quarterly Journal of Economics, [PMC11031258](https://pmc.ncbi.nlm.nih.gov/articles/PMC11031258/). Medicare audits of admissions                                                                                                                         | The best candidate for the inpatient lever                         |
| [PMC6547121](https://pmc.ncbi.nlm.nih.gov/articles/PMC6547121/), [PMC6232507](https://pmc.ncbi.nlm.nih.gov/articles/PMC6232507/), [PMC5975159](https://pmc.ncbi.nlm.nih.gov/articles/PMC5975159/), [PMC9307069](https://pmc.ncbi.nlm.nih.gov/articles/PMC9307069/) | Found by search, not opened                                        |
| CMS evaluations: Pioneer SNF waiver, BPCI                                                                                                                                                                                                                          | Both publish spending by category                                  |

Set aside from their abstracts, not read: Levine 2020 (home hospital, not Medicare spending) and Poon 2021 (two-midnight rule).

**For inpatient, no study read qualifies.**

## What this decides

1. The defaults don't change: 25%, 10% to 50%, for both levers.
2. The app may say why, and may show 33% (49% without the study's own check) beside the SNF half of the assumption. It may not use either.
3. What's at stake: the median PY2025 upside is $3.7M at 25%. It would be $3.3M at 33% and $2.6M at 49% if both levers moved, and less of a drop if only SNF did. The reality check stays at $1.5M, because it doesn't use this number.
4. The next thing that could move it is reading Werner 2019 and Shi 2024 in full.
