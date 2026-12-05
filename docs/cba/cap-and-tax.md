# Cap position and luxury tax, 2026-27 (2023 CBA)

What `packages/cba-rules` computes for the payroll pages. Map: [README](README.md). Checked 2026-12-04 against the official CBA PDF (NBPA, dated 6-28-23).

Figures: [NBA release, June 30, 2026](https://pr.nba.com/2026-27-salary-cap/): cap $164,961,000; minimum team salary $148,465,000; tax level $200,428,000; first apron $209,015,000; second apron $221,686,000.

## T1. Where a team sits

For a payroll, the room or overage against each line: minimum team salary, cap, tax level, first apron, second apron.

**Source:** Art. VII §2(a); §2(e)(1) (apron lines use Apron Team Salary).

**Test:** Team Salary $190,000,000 → $25,039,000 over the cap, $10,428,000 under the tax, $19,015,000 under the first apron.

## T2. Tax bracket width

$5M × this season's cap ÷ the 2023-24 cap ($136,021,000).

**Source:** Art. VII §2(d)(1) ("Tax Bracket Amount").

**Test:** 2026-27 ≈ $6,063,806. (A secondary source gives $6,064,000; the league's own figure wasn't found. Same formula as the taxpayer MLE, which the league published as $6.064M.)

## T3. Tax bill

Each dollar over the tax level is taxed by bracket. From 2025-26 on:

| Bracket over the tax level | Standard | Repeater |
| -------------------------- | -------- | -------- |
| 1st                        | $1.00    | $3.00    |
| 2nd                        | $1.25    | $3.25    |
| 3rd                        | $3.50    | $5.50    |
| 4th                        | $4.75    | $6.75    |
| each one after             | +$0.50   | +$0.50   |

**Source:** Art. VII §2(d)(2).

**Tests:** $15,000,000 over, standard → ≈ $23,696,920. Same, repeater → ≈ $53,696,920. $0 over → $0. $30,000,000 over, standard → five brackets: 6,063,806 × (1.00 + 1.25 + 3.50 + 4.75) + 5,744,775 × 5.25 ≈ $93,830,034.

## T4. Repeater

A team pays repeater rates if its Tax Team Salary was over the tax level in three or more of the four previous seasons.

**Source:** Art. VII §2(d)(2).

**Tests:** over in 2022-23, 2023-24 and 2025-26 but not 2024-25 → repeater in 2026-27. Over in two of four → standard. Missing a season's history → "can't tell".

## T5. When the bill is set

The tax is charged on **Tax Team Salary as of the start of the team's last regular-season game**, adjusted for bonuses actually earned and a few other items. Before then any bill is an estimate.

**Source:** Art. VII §2(d)(1)(i).

**Test:** every bill the engine returns is labelled an estimate. The app shows "if the season ended today".

## Not verified

1. **Bracket width rounding.** The formula gives $6,063,806.32; a secondary source says $6,064,000. The engine uses the formula until a league figure is found.
2. **Tax Team Salary vs cap hits.** The tax uses Tax Team Salary (bonuses earned, suspensions halved, and more). Payroll data built from cap hits will be close but not exact.
3. **Repeater history.** Which teams paid tax in 2022-23 to 2025-26 needs a source. Not checked.
4. **Minimum team salary shortfall.** A team under the minimum pays the shortfall to its players (§2(c)). The engine reports the gap but doesn't compute payments.
