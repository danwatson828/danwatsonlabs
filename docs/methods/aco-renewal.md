# What an ACO's next agreement could pay

**Status:** Run 2027-01-01. The rules were set before the model was fitted. The savings-rate model passes all four; the prior-savings formula fails its own, so it's kept out of the main figures.

Code: `pipelines/aco/renewal.py`. Results: `data/aco/renewal.json`. The payment rules are `packages/mssp-rules`; the app's page is an ACO's **Next contract** tab.

## The question

An ACO picks what to sign next: stay in the agreement it has, sign a new one in BASIC Level E or ENHANCED, or leave. What would each pay in a likely year and a bad one, and how often would it owe Medicare?

## What was known before the rules were set

Savings rates from one year to the next were looked at, by whether a new agreement started. In each year, ACOs that continued kept about 0.6 to 0.9 of their savings rate plus about a point. Those with a new agreement kept about 0.4 to 0.55 plus about two points. A new agreement resets the target to recent spending, which is the reason. The spread around both lines was about 3 points after one year and 3 to 4 after three, wider for small ACOs.

## The model

**The year priced** is the first a new agreement could still start: 2028, or 2027 for ACOs whose agreement ended in 2026. The latest results are PY2025, so that is 3 or 2 years ahead, and the model is fitted at that distance (h).

**Pairs.** One ACO in PY t − h and PY t, full years only, t = 2022 to 2025.

- **New:** its current agreement started on January 1 of t.
- **Same:** its agreement start date is the same in both years.

**Savings rate.** For each h and kind, least squares of the rate in t on the rate in t − h. What's left over is the spread. Its variance is fitted as a + b ÷ people assigned, never below a quarter of the average. The shape is the left-overs' own, each divided by its fitted spread, so bad years are as bad as they have been.

**2027 rules.** Past new agreements were signed under older rules, so each option's target moves by the difference, in dollars per person in its latest historical benchmark:

- prior savings adjustment: 75% of its average savings per person over the last three years, not 50%
- regional adjustment for an ENHANCED ACO that spends less than its region: a weight of 35%, not 50%
- CMS uses the larger of the two, as before. Each is held to 5% of the program's average spending per person.

The regional gap is read from its current adjustment divided by the weight for its agreement period (35% in the first, 50% after).

**Payment.** Each of the spread's points goes through the payment engine at the option's terms. Expected payment is the average. A bad year is the 1-in-10 point. The chance of owing is the share of points where it owes.

## Rules for showing it

Each target year is predicted from a model fitted on the other target years. Pooled over years, for each h and kind:

1. **The range.** Its 80% range must hold 70% to 90% of real results.
2. **The middle.** The average miss must be under 1 point.
3. **The bad end.** The share of ACOs that really finished over target must be within 4 points of the share predicted.
4. **It has to help.** Its average squared error must beat guessing the other years' average for everyone.

If 1 or 2 fails for a kind, its dollars aren't shown. If 3 fails, the chance of owing isn't shown. If 4 fails, the page says the ACO's own record adds nothing.

5. **The prior savings formula** must land within $25 or 10% of CMS's published figure for at least three in four ACOs that got one in PY2024–2025. If not, the prior-savings part of the 2027 shift is dropped.

## Results

| Kind, years ahead | Pairs | Keeps of its rate | Plus       | 80% range held | Average miss | Over target: real / said | Squared error against guessing |
| ----------------- | ----: | ----------------: | ---------- | -------------: | ------------ | ------------------------ | -----------------------------: |
| New agreement, 2  |   375 |               39% | 2.3 points |            79% | 0.0 points   | 15.2% / 13.4%            |                           0.77 |
| New agreement, 3  |   332 |               36% | 2.4 points |            78% | −0.1 points  | 16.3% / 14.8%            |                           0.83 |
| Same agreement, 2 |   932 |               73% | 1.8 points |            78% | 0.0 points   | 12.2% / 11.3%            |                           0.63 |
| Same agreement, 3 |   494 |               72% | 2.1 points |            76% | 0.1 points   | 11.9% / 11.2%            |                           0.74 |

All four kinds pass rules 1 to 4. Losses came slightly more often than predicted in each.

**Rule 5 failed.** Half of average savings per person landed close to CMS's figure for 69% of 236 ACOs, under the 75% set. The regulation also scales the adjustment down for an ACO that has grown (42 CFR 425.658(b)(3)(ii)), which the first version left out. With that it was 72%, still under. Both are in the results file.

**One change from the plan.** The rule said to drop the prior-savings part and keep the regional part. CMS uses the larger of the two, so a cut to one can't be priced without the other. Both are now out of the main figures, and the page shows their effect as a separate, rough estimate.

### Across the program

With no minimum rate and no running costs, in each ACO's first year of a new agreement:

- ENHANCED pays more than Level E on average for all 454 ACOs that can sign either. Its 1-in-10 bad year is worse for 54% of them.
- Of the 332 whose agreement runs through 2028, staying pays more on average than signing early for 54%.

## The terms

| Term                                 | Level E, from 2027                       | ENHANCED               | Source                                           |
| ------------------------------------ | ---------------------------------------- | ---------------------- | ------------------------------------------------ |
| Share of savings                     | 60% (50% in agreements from before 2027) | 75%                    | CMS-1848-F; 42 CFR 425.605(d), 425.610(d)        |
| Share of losses                      | 30%                                      | 40% to 75%, by quality | 42 CFR 425.605(d)(1)(v)(C), 425.610(f)           |
| Most it can be paid, of target       | 10%                                      | 20%                    | 42 CFR 425.605(d)(1)(v)(B), 425.610(e)           |
| Most it can owe                      | 4% of target, or 8% of its own revenue   | 15% of target          | 42 CFR 425.605(d)(1)(v)(D), 414.1415, 425.610(g) |
| Smallest gain or loss that counts    | 0% to 2%, its choice                     | 0% to 2%, its choice   | 42 CFR 425.605(b)(2), 425.610(b)(1)              |
| Credit for spending below its region | 50% of the gap                           | 35%, was 50%           | CMS-1848-F                                       |

- **Who can sign what.** From January 1, 2027 an ACO's second or later agreement is Level E or ENHANCED for all five years. One-sided levels are only for a first agreement, for at most five years (CMS-1832-F). An ACO under 5,000 people in a benchmark year can only sign BASIC.
- **Leaving.** 30 days' notice (425.220(a)). A two-sided ACO that leaves after June 30 owes its share of that year's losses for the months it was in (425.221(b)(2)). Savings are paid only if it stays to December 31.

Read 2027-01-01: [CMS's 2027 fact sheet](https://www.cms.gov/newsroom/fact-sheets/calendar-year-cy-2027-medicare-physician-fee-schedule-final-rule-cms-1848-f-medicare-shared-savings), [CMS's 2026 fact sheet](https://www.cms.gov/newsroom/fact-sheets/calendar-year-cy-2026-medicare-physician-fee-schedule-final-rule-cms-1832-f-medicare-shared-savings), [Milliman on the 2027 rule](https://www.milliman.com/en/insight/cy-2027-mpfs-final-rule-changes-for-mssp) for the regional weight and start dates, and the October 2025 edition of [42 CFR part 425](https://www.govinfo.gov/content/pkg/CFR-2025-title42-vol3/xml/CFR-2025-title42-vol3-sec425-605.xml). The amended 2027 regulation text itself was not read.

## What it leaves out

- **Who left.** ACOs that quit aren't in the pairs. The ones expecting losses are likelier to quit, so real risk is probably higher than shown.
- **Other 2027 changes:** the growth adjustment for new clinicians and patients, the risk-adjusted cap, the yearly national trend with its guardrails, and 2028's assignment change.
- **The choice itself.** ACOs picked when to sign. A new agreement goes with a lower savings rate; the pairs can't show how much of that it causes.
- **Advanced payment model bonuses,** which doctors can lose if the ACO leaves.
- **Growth and inflation.** Dollars are at the ACO's 2025 size and target. Quality is held at 2025's result.
