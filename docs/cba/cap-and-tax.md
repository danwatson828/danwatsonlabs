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

## T6. Lines in later seasons

The cap for a later season isn't known until the league sets it, so the engine projects it from a growth rate the user picks. The other lines follow from the cap:

- **Minimum team salary:** 90% of the cap.
- **Tax level:** 121.5% of the cap.
- **Both aprons:** grow in step with the cap. The CBA scales them from 2023-24; scaling from 2026-27 gives the same result up to rounding.
- **Growth limit:** no line may fall below the prior season or rise more than 10% above it, so the growth rate is held between 0% and 10%.
- **Rounding:** every line is rounded to the nearest $1,000, as the league publishes them.
- **After 2029-30:** a season past the agreement's last year is flagged, because the formula may change.

**Source:** Art. VII §2(a)(1), (4)(i)–(iii), (6).

**Tests:** 5% a year from 2026-27:

- 2027-28: cap $173,209,000; minimum $155,888,000; tax $210,449,000; first apron $219,466,000; second apron $232,770,000.
- 2028-29: cap $181,869,000 (grown from the rounded 2027-28 cap).
- At 15%, the 2027-28 cap is held to 10%: $181,457,000. At −3%, it stays at $164,961,000.
- 2030-31 is flagged as past the agreement.

## T7. Cap outlook

For a team's salary in each season, the engine gives its position against that season's lines (T1) and a standard-rate tax bill (T3), using the projected lines from T6.

**Source:** as T1, T3, T6.

**Test:** Team Salary of $190,000,000 in 2027-28 at 5% growth → $16,791,000 over the cap, $20,449,000 under the tax, no tax.

## Not verified

1. **Bracket width rounding.** The formula gives $6,063,806.32; a secondary source says $6,064,000. The engine uses the formula until a league figure is found.
2. **Tax Team Salary vs cap hits.** The tax uses Tax Team Salary (bonuses earned, suspensions halved, and more). Payroll data built from cap hits will be close but not exact.
3. **Repeater history.** Who paid in 2022-23 to 2025-26 comes from [Hoops Rumors' tracker](https://hoopsrumors.com/2024/11/nba-repeater-taxpayer-tracker.html) (updated 2026-06-27, read 2027-01-01), kept in `apps/trades/lib/tax-history.ts`. Its seven repeaters for 2026-27 match T4. 2023-24 and 2024-25 agree with two other Hoops Rumors lists, made before the bills were final. No league release was found. Later seasons count at the payroll shown, so they change as payrolls do.
4. **Projected lines (T6).** Actual caps depend on league revenue. The growth rate is a scenario input, not a forecast.
5. **Minimum team salary shortfall.** A team under the minimum pays the shortfall to its players (§2(c)). The engine reports the gap but doesn't compute payments.
