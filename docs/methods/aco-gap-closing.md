# Do ACOs close these gaps?

**Status:** Run. All four levers pass. Almost no ACO behind its peers' top quarter on everything gets there, and luck alone does as well.

Code: `pipelines/aco/closing.py`. Results: `gap_closing` in `data/aco/model_results.json`, refit in CI.

## The problem

The front page prices each ACO reaching its peers' top quarter on every use measure it's behind on. The median ACO's figure is $3.7M. The page shows how often any ACO moved that far in one year, and the reality check lets the benchmark fall. Nothing says how often an ACO that was behind caught up, in one year or three, or how much of that is luck. An ACO with a bad year looks behind and then looks improved without doing anything.

## What is being estimated

For ACOs behind their target in a base year, one, two and three years later:

- **Reached:** the share now at or past that target.
- **Closed:** the share of the gap that is gone. 100% is at the target, above 100% past it, below zero further behind.
- **Reached all:** for ACOs behind on any measure, the share at or past the target on every one they were behind on. This is what the front page's dollars assume.

Four levers: admissions, SNF stays, SNF length of stay, ED visits not admitted.

## Data

CMS results files already pinned, PY2022–25, full-year ACOs, mid-year terminations out: the same rows as the app's peers. Base years 2022 to 2024, every later year to 2025: six pairs of years. No earlier years, because the app prices none and the pandemic moved every rate.

- **Target:** as the app sets it. The 75th percentile among ACOs with the same track family, revenue category and size band, ten or more, the ACO itself left out. Also against the 30 ACOs whose people are most alike.
- **Later rate:** divided by the national median change between the two years, among ACOs in both. A fall everyone had is not catching up, and benchmarks are trended for it.
- **Gap:** the cut the target asks for, as a share of the ACO's own rate. Bands: under 5%, 5% to 10%, 10% to 20%, 20% and over.
- **Closed, pooled:** total log movement over total log gap, so a tiny gap can't dominate. Intervals from resampling ACOs, 2,000 times, seeded.
- **Left:** an ACO with no full-year row later. Counted, always shown, never treated as either answer.

## What luck looks like

Run time backwards. Take the ACOs behind in the later year and ask how many were at their target in the earlier one. If rates only wander around a steady level, forward and backward give the same answer, whatever the noise. **Forward minus backward is the part that isn't chance.**

It isn't proof that anyone did anything. ACOs that join, leave or change track can make the two directions differ, and so can a program that sorts its members. Both directions use only ACOs present in both years.

A second look at the same thing: ACOs behind in two years running, followed from the second. Fewer of those are there by luck.

## What was known before the rules were set

- `yearly_change` in `model_results.json`: how far any ACO moves in one year against the national median. The page already shows it.
- ACOs' rates are persistent from year to year (`docs/methods/aco-case-mix.md`).
- No figure conditional on being behind, and none over two or three years, has been computed.

## Rules

Each lever passes or fails alone, except 2.

1. **Right on made-up ACOs.** With known paths, reached, closed and left are exact. On ACOs that only wander, forward minus backward is within 0.02 of zero on both. With a planted improvement of half the gap among those behind, closed rises by 0.5 within 0.05.
2. **Same targets as the app.** The TypeScript the page runs counts the same ACOs behind, and sums the same gaps, for every lever and year.
3. **Enough.** 50 starts in a band at that horizon, not counting those that left.
4. **Stable.** One-year reached, from each of the three base years, within 0.10 of their pooled figure.
5. **Same either way of choosing peers.** Reached at each horizon against similar contracts and against similar people within 0.10.

| Outcome       | What the app may do                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| Passes        | Show, beside that lever's gap, how many that started in its band reached the target, and how many left |
| Fails         | Keep the one-year base rate it has now. Reported here with the rule it failed                          |
| Reached all   | Shown beside the front page's upside only if all four levers pass                                      |
| Beyond chance | The app may say ACOs catch up only if forward minus backward on closed has a 95% interval above zero   |

**Nothing here may change a dollar.** The upside stays what it is: what reaching the target would be worth. No discount, no rank, no forecast. Failures are published beside passes.

### Settled in code, before any real figure

The rules left these open. Each was fixed on made-up ACOs.

- **Left.** An ACO with no later rate on a measure counts as left for that measure, and for "reached all" if any measure it was behind on has no later rate.
- **Bands.** The gap is at the base year. "Reached all" isn't split by band.
- **Behind two years running** needs a year before the base year, so it starts in 2023 and has no three-year figure.
- **Rule 1's 0.02** is the average over six made-up sets of 2,400 ACOs, because one set alone varies by more than that.
- **What it can see.** Real years have about 450 ACOs. Judging by the made-up sets, forward minus backward on closed is only known to about 0.12 either way at one horizon. A real improvement smaller than that won't show, and "no difference" won't mean "no improvement".
- **The targets' peers** include ACOs that are in only one of the two years. The ACOs counted are in both.

# Results

Run 2026-12-04, once, after everything above was written. Nothing above was changed after the run.

## Rules

| Lever              | 4. Reached one year on, by base year | 5. Reached at one, two and three years: contracts and similar people | Verdict |
| ------------------ | ------------------------------------ | -------------------------------------------------------------------- | ------- |
| Admissions         | 8%, 4%, 6%; pooled 6%                | 6% and 8%, 6% and 9%, 8% and 11%                                     | Pass    |
| SNF stays          | 5%, 7%, 9%; pooled 7%                | 7% and 9%, 10% and 14%, 14% and 20%                                  | Pass    |
| SNF length of stay | 7%, 8%, 7%; pooled 8%                | 8% and 10%, 9% and 14%, 13% and 14%                                  | Pass    |
| ED visits          | 3%, 5%, 6%; pooled 5%                | 5% and 7%, 6% and 9%, 8% and 9%                                      | Pass    |

Rule 1 passes in the tests. Rule 2 passes: the app's own code, run on every year, counts the same ACOs behind and the same gaps (`apps/aco/lib/closing.test.ts`). Rule 3 decides band by band: 36 of 48 band and horizon cells have 50 or more followed. No three-year cell for gaps under 10% does.

## Each lever

Followed: ACOs still in the program, with those that left in brackets. Reached and closed are pooled over every base year. "Luck" is the same figure with the years run backwards. The last column is forward minus backward on closed, in points, with its 95% interval.

| Lever              | Years | Followed (left) | Reached | Luck | Closed | Luck | Beyond luck          |
| ------------------ | ----- | --------------- | ------- | ---- | ------ | ---- | -------------------- |
| Admissions         | 1     | 904 (129)       | 6%      | 6%   | 5%     | 2%   | +3.5 (−0.5 to +7.5)  |
|                    | 2     | 524 (160)       | 6%      | 9%   | 6%     | 4%   | +2.0 (−5.8 to +10.6) |
|                    | 3     | 229 (123)       | 8%      | 9%   | 10%    | 3%   | +7.5 (−3.9 to +19.3) |
| SNF stays          | 1     | 883 (134)       | 7%      | 8%   | 6%     | 3%   | +3.1 (−2.1 to +8.3)  |
|                    | 2     | 508 (159)       | 10%     | 9%   | 13%    | 3%   | +9.9 (+0.4 to +19.7) |
|                    | 3     | 220 (121)       | 14%     | 12%  | 14%    | 8%   | +6.1 (−8.5 to +20.4) |
| SNF length of stay | 1     | 852 (119)       | 8%      | 9%   | 10%    | 2%   | +7.9 (+2.8 to +13.0) |
|                    | 2     | 505 (149)       | 9%      | 9%   | 11%    | 7%   | +4.7 (−5.4 to +15.4) |
|                    | 3     | 219 (113)       | 13%     | 10%  | 7%     | 17%  | −9.6 (−24.5 to +5.7) |
| ED visits          | 1     | 913 (125)       | 5%      | 5%   | 3%     | 1%   | +2.1 (−1.6 to +5.8)  |
|                    | 2     | 535 (154)       | 6%      | 7%   | 5%     | 2%   | +2.8 (−4.2 to +10.2) |
|                    | 3     | 237 (118)       | 8%      | 8%   | 8%     | 1%   | +7.3 (−3.7 to +18.1) |

- **Reached is what luck gives.** 5% to 14% of ACOs behind get to the target. Run backwards, the share is within 3 points everywhere, and every interval for the difference includes zero. Most that get there were close: of ACOs 10% to 20% behind on admissions, 6 of 331 followed were at the target a year later.
- **Closed is small.** ACOs behind cut 3% to 14% of their gap, against the national trend. Luck alone gives 1% to 17%.
- **Beyond luck, three of fifteen intervals sit above zero:** SNF length of stay after one year, SNF stays after two, and every lever together after one (below). Chance alone would put about one of fifteen there, and SNF length of stay turns negative at three years. The rule would let the app say ACOs catch up there. I'm not using it, and the app doesn't say so: a pass not taken, after seeing the numbers.
- **Behind two years running,** ACOs reach the target no more often: 3% to 6% after one year.
- **A third leave.** Of ACOs that started behind in PY2022, about 35% had no full year in PY2025. They're counted, and never assumed either way.

## Every lever at once

What the front page's dollars assume.

| Years | Followed (left) | At the target on every lever it was behind on | Share | Luck | Closed, beyond luck  |
| ----- | --------------- | --------------------------------------------- | ----- | ---- | -------------------- |
| 1     | 1,208 (165)     | 8                                             | 0.7%  | 0.8% | +3.6 (+0.5 to +6.9)  |
| 2     | 705 (202)       | 5                                             | 0.7%  | 1.0% | +5.8 (−0.6 to +12.2) |
| 3     | 312 (155)       | 1                                             | 0.3%  | 1.3% | +4.0 (−4.7 to +12.5) |

466 of 476 ACOs in PY2024 were behind on at least one lever, most on three or four. Of 390 followed one year on from being behind on all four, none had caught up on all four.

## What this decides

1. **No dollar changes.** The upside stays what reaching the target would be worth.
2. **All four levers pass,** so each gap on an ACO's page now says how many ACOs in its band reached the top quarter and how many left, a year on and as far as the data allows.
3. **The front page says it plainly:** under 1% of ACOs behind got there within a year, and luck alone puts as many there.
4. **What it means for a reader:** the upside measures distance. It isn't a plan. Reaching the top quarter on everything is something ACOs almost never do.
