# How much avoided care comes back?

**Status:** Fit and read. **The assumption stays at 25%, 10% to 50%, for both levers.** The county estimate failed a rule for each. Published SNF studies disagree, from nothing coming back to about half, and which of them count turns on a rule added after reading the first two. No study read prices what replaces a hospital stay.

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

Fit 2026-12-03, once, after everything above was written. No rule was changed after the fit. Studies were read in two passes, both on that date. One rule for studies was added after the first, and it's marked.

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

Two searches of PubMed Central, through NCBI's E-utilities, on top of the web searches of the first pass. All 84 titles were screened.

| Search             | Terms                                                                                                                                                                                                                                                                                     | Found |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| SNF and post-acute | `("skilled nursing"[Title] OR "post-acute"[Title] OR "postacute"[Title]) AND Medicare[Abstract] AND ("difference-in-differences"[Abstract] OR "instrumental variable"[Abstract]) AND (spending[Abstract] OR payments[Abstract]) AND ("total"[Abstract])`                                  | 69    |
| Admissions         | `("admissions"[Title] OR "hospitalization"[Title] OR "observation"[Title]) AND Medicare[Abstract] AND ("difference-in-differences"[Abstract] OR "instrumental variable"[Abstract] OR randomized[Abstract]) AND "total Medicare"[Abstract] AND (spending[Abstract] OR payments[Abstract])` | 15    |

### Meet the four rules

All three are about SNF.

| Study                                                                                                        | What its tables give                                                                                                                                 | Returned share                                        | Added rule, below |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------- |
| [SNF copayments, Health Services Research 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6863243/), Table 4  | Instrumental variable, 291,134 stays. One more SNF day: SNF payment +$591 (585 to 596), Part A payments over 90 days +$396 (361 to 431)              | 1 − 396 ÷ 591 = **33%**                               | Meets it          |
| [Hospital-owned SNFs, 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC5127756/), Tables 6 and 7               | Instrumental variable, 827,513 people in 2009. 30 days: SNF −$2,871 (SE 59), total −$2,882 (98). Six months: SNF −$3,858 (151), total −$4,196 (325)  | 1 − 2,882 ÷ 2,871 = **0%**, and **−9%** at six months | Misses it         |
| [Mandatory joint replacement bundles, NEJM 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6504974/), Table 3 | Difference-in-differences. SNF −$527 (−611 to −443). Everything outside inpatient and SNF adds to −$242, most of it rehabilitation hospitals (−$227) | **−46%**                                              | Misses it         |

### The rule added after reading, and what it costs

**The policy must act on the lever, not on the categories the returned share is measured in.** I added this after seeing the bundle study's numbers. Bundled payment rewards hospitals for lower rehabilitation and long-term hospital spend as well as SNF, so their fall isn't a reply to fewer SNF days.

The hospital-owned SNF study was read later, and whether it meets that rule is a judgment I made knowing its numbers. I say it misses. Who owns the SNF can change home health and discharge planning directly, not only through a shorter stay. The argument on the other side is real: the shorter stays MSSP ACOs got came mostly from changing care within the same SNFs ([MSSP study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5415671/)), which is closer to that study than to a copayment.

The rule can also be read more strictly: other spending may change only through the lever. Then the copayment study goes too, because its own check moves (below).

| Reading                   | Studies that count   | What the rules above say                     | Median PY2025 upside     |
| ------------------------- | -------------------- | -------------------------------------------- | ------------------------ |
| Four rules as first set   | 33%, 0% or −9%, −46% | SNF base is the median, **about 0%**         | Toward $4.3M, from $3.7M |
| Added rule, **used**      | 33%                  | One study isn't enough. The assumption stays | $3.7M                    |
| Added rule, read strictly | None                 | The assumption stays                         | $3.7M                    |

$4.3M is 0% on both levers. The first reading would move SNF only, so it lands somewhere between.

So the added rule decides the SNF answer. It can only take a pass away, and here it keeps the smaller upside. That makes it cautious. It doesn't make it right: the two studies it removes both say less comes back than the app assumes.

### What the copayment study can and can't say

- It covers the last days of a stay, for people partway through a benefit period who aren't dually eligible. It isn't about people who never go to a SNF.
- It counts Part A only, so any outpatient or physician care that returns is missing. It also counts readmissions, which this app puts on the admissions lever. The hospital-owned SNF study counts readmissions too, and doesn't itemize its total beyond inpatient, SNF and home health.
- **Its own check moves.** The payment for the hospital stay before the SNF should not depend on SNF days, and the authors say so. It rises $97 (78 to 115). Taken out of the $396, the returned share would be 1 − 299 ÷ 591 = **49%**.
- So 33% to 49% is the high end of what's been read, not the finding.

### Read, and miss one of the four rules

| Study                                                                                         | Lever     | Rule missed                                                                                                        | What it shows anyway                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Medicare audits of admissions, QJE 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11031258/) | Inpatient | 3. No other or total Medicare spending                                                                             | Something does come back. After the two-midnight rule (Table IV), Florida emergency patients arriving after midnight were 0.7 points less likely to be admitted and 0.7 points more likely to be kept under observation. By count, each deterred admission became an observation stay. No dollars |
| [Home hospitalization, 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9307069/)               | Inpatient | 2. One site, matched, not causal                                                                                   | Most of its costs weren't Medicare payments                                                                                                                                                                                                                                                       |
| [Stroke and hip fracture, 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC3627731/)            | SNF       | 3. The instrumental variable covers total post-acute payments, and SNF's own payment is only an unadjusted average | SNF against home costs $8,944 more for hip fracture and $11,505 more for stroke, over 120 days. Set against the unadjusted SNF difference ($11,040 and $11,967), 19% and 4% would come back. Reading it as a miss was decided after seeing that                                                   |
| [MSSP and post-acute care, 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5415671/)           | Both      | 3. No physician, outpatient or total spending                                                                      | The 2012 ACOs in 2014, per person: inpatient −$77, SNF −$75, home health −$14. The authors say it can't show substitution. Savings on all spending are rewarded, so it would miss the added rule too                                                                                              |
| [Hospitals buying post-acute care, 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC6081263/)   | SNF       | 3. Its total is the hospital stay and first post-acute stay only                                                   |                                                                                                                                                                                                                                                                                                   |
| [SNF bundles, BPCI Model 3, 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8649071/)          | SNF       | No effect on the lever to divide by                                                                                | SNF +$61 (−25 to 146), total −$79 (−188 to 31)                                                                                                                                                                                                                                                    |

Two of these, stroke and hip fracture and the MSSP study, lean the same way as the two the added rule removed: little comes back. Neither can be counted.

### Not read

None of these counts until its full text and tables are read. NCBI's official feed holds only the abstracts of those in PubMed Central, and their web pages turn away automated readers. The rest are PDFs. No check meant to stop automated readers was bypassed.

| Study                                                                                                                                                                                                                          | Why it matters                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Werner 2019, [PMC6503560](https://pmc.ncbi.nlm.nih.gov/articles/PMC6503560/). Home health against SNF                                                                                                                          | The closest design to a SNF stay avoided altogether, with an instrumental variable |
| [PMC6232404](https://pmc.ncbi.nlm.nih.gov/articles/PMC6232404/). Medicare reviews of short admissions                                                                                                                          | The best candidate left for inpatient                                              |
| [PMC7740854](https://pmc.ncbi.nlm.nih.gov/articles/PMC7740854/) and [PMC5975159](https://pmc.ncbi.nlm.nih.gov/articles/PMC5975159/), [PMC6232507](https://pmc.ncbi.nlm.nih.gov/articles/PMC6232507/). ACOs and post-acute care | ACOs are paid on all spending, so the added rule would likely leave them out       |
| Finkelstein 2018, [PMC6142993](https://pmc.ncbi.nlm.nih.gov/articles/PMC6142993/), [PMC6547121](https://pmc.ncbi.nlm.nih.gov/articles/PMC6547121/), [PMC7656279](https://pmc.ncbi.nlm.nih.gov/articles/PMC7656279/)            | Bundles, so the added rule would likely leave them out                             |
| [NBER w25017](https://www.nber.org/papers/w25017). The three-day rule                                                                                                                                                          | Acts on SNF stays directly. A PDF                                                  |
| CMS evaluations: Pioneer SNF waiver, BPCI                                                                                                                                                                                      | Both publish spending by category. PDFs                                            |

Set aside from their abstracts, not read: Levine 2020 (home hospital, not Medicare spending), Poon 2021 (two-midnight rule), [closing hospital-based SNFs, 2005](https://pmc.ncbi.nlm.nih.gov/articles/PMC1361227/) (propensity scores, not a design rule 2 allows; it found total spending rose slightly).

**For inpatient, no study read qualifies.**

## What this decides

1. The defaults don't change: 25%, 10% to 50%, for both levers.
2. The app may say that the SNF studies read so far run from nothing coming back to about half, and that none prices what replaces a hospital stay. It may not use any of them. It said only "33% to 49%" until this pass, which was the high end alone.
3. What's at stake: the median PY2025 upside is $3.7M at 25%. Moving both levers, it's $4.3M at 0%, $3.3M at 33% and $2.6M at 49%. The reality check stays at $1.5M, because it doesn't use this number.
4. The assumption is inside the range of what's been read, and still unsourced. The next thing that could move it is reading Werner 2019 in full, and a study that puts dollars on an admission that becomes an observation stay.
