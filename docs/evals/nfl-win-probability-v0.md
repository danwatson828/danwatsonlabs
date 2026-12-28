# NFL win probability, v0

The chance of winning from any state a fourth down or a try can lead to: first downs, kickoffs, the end of regulation and overtime. Code: `pipelines/nfl/wp`. Method: [methodology](../nfl/methodology.md), section 3. Targets: [PRD](../prd/nfl-decisions.md#success-measures). Run 2026-12-28.

## Does it meet the targets?

| PRD target on 2024–25                                    | Result                                                              | Met?    |
| -------------------------------------------------------- | ------------------------------------------------------------------- | ------- |
| Log loss no worse than `vegas_wp`, beyond sampling error | 0.4464 against 0.4438: worse by 0.0027 (90% range 0.0007 to 0.0044) | **No**  |
| Calibration error under 1.5 points                       | 1.2 points (range 1.1 to 2.8)                                       | **Yes** |

**The accuracy miss is small but real by our own rule.** nflfastR's models may have trained on these two seasons, which would flatter them. We can't tell how much of the gap that explains, so it still counts as a miss. The settings weren't changed after seeing it.

**The calibration pass is weak evidence.** A perfectly calibrated model would show about 1.3 points on this many games by chance, so 1.2 says "no problem found", not "proven to 1.5".

## What was built

- **First downs:** a smooth additive model. Score, spread, field position and timeouts can only push win probability the right way.
- **Kickoffs:** the first-down model averaged over everything a kick can lead to under that season's rules, with late onside kicks at the rate teams try them.
- **Overtime:** how drives end is learned from regulation, then played out under each season's rules. The start averages both coin-toss results.
- **Exact cases:** kneeling out a lead, and the clock at zero.

**Tied games** stay in, as half a win for each side, in fitting and in scoring. There are 15 through 2025.

**Splits:** trained on 1999–2021, settings chosen on 2022–23, scored on 2024–25 once. Whole games stay together. The 2026 file is never opened. Ranges are 90%, from resampling games 1,000 times. Every model is held between 0.1% and 99.9% when scored.

The committed model is refitted on 1999–2025 with the same settings, so **don't score it on those seasons.** For honest test values, fit through 2021.

## Which first-down model?

Log loss on 2022–23, lower is better:

| Model                                            | All plays | Fourth quarter | Last 2:00, one-score game |
| ------------------------------------------------ | --------: | -------------: | ------------------------: |
| Score and spread only                            |    0.4877 |         0.3573 |                    0.5765 |
| **Additive, ridge 3e-05 (chosen)**               |    0.4829 |         0.3445 |                    0.4735 |
| Additive, ridge 1e-04                            |    0.4826 |         0.3449 |                    0.4738 |
| Additive, recent seasons weighted (half-life 16) |    0.4834 |         0.3448 |                    0.4749 |
| Best boosted trees overall (depth 3, 100 rounds) |    0.4830 |         0.3459 |                    0.5035 |
| Best boosted trees late (depth 5, 300 rounds)    |    0.4841 |         0.3441 |                    0.4752 |

- **The additive model ties the trees overall** (difference −0.0002, range −0.0026 to +0.0022), and the simpler one wins ties. It is also clearly better than those trees late in close games.
- Ridge 1e-04 was slightly better on 2022–23. We kept 3e-05 because it was better when trained through 2015 and checked on 2016–21 (0.4307 against 0.4314). The difference is within noise.
- Weighting recent seasons more didn't help.
- One interaction was added during tuning: late field position counts for more when one score ties or wins.

## Test seasons, 2024 and 2025

"By chance" is the average calibration error a perfect model would show on the same games. The range for calibration error leans high, because noise can only add to it, and sometimes sits wholly above the result.

| Slice                      |   Rows | Games | Log loss                  | Brier                     | Calibration error, points | By chance | Predicted minus won |
| -------------------------- | -----: | ----: | ------------------------- | ------------------------- | ------------------------- | --------: | ------------------: |
| Every first down           | 31,220 |   570 | 0.4464 (0.4199 to 0.4738) | 0.1474 (0.1367 to 0.1580) | 1.2 (1.1 to 2.8)          |       1.3 |                −0.0 |
| Quarter 1                  |  7,051 |   570 | 0.5793 (0.5520 to 0.6067) | 0.1976 (0.1859 to 0.2096) | 3.0 (2.5 to 5.1)          |       2.4 |                +0.7 |
| Quarter 2                  |  8,559 |   570 | 0.5052 (0.4757 to 0.5375) | 0.1675 (0.1552 to 0.1802) | 1.9 (2.1 to 4.4)          |       2.3 |                −0.3 |
| Quarter 3                  |  7,225 |   570 | 0.4199 (0.3867 to 0.4557) | 0.1360 (0.1230 to 0.1497) | 2.1 (2.1 to 3.9)          |       2.2 |                −0.5 |
| Quarter 4                  |  8,385 |   570 | 0.2977 (0.2660 to 0.3289) | 0.0944 (0.0830 to 0.1056) | 1.1 (1.3 to 2.5)          |       1.5 |                +0.1 |
| First snap after a kickoff |  5,776 |   570 | 0.4548 (0.4277 to 0.4826) | 0.1504 (0.1393 to 0.1613) | 2.2 (2.2 to 3.8)          |       1.9 |                −0.0 |
| Before a kickoff           |  5,763 |   570 | 0.4558 (0.4284 to 0.4831) | 0.1507 (0.1398 to 0.1615) | 2.3 (2.2 to 3.9)          |       2.0 |                −0.1 |
| Before a try, last 2:00    |    155 |   142 | 0.2759 (0.2220 to 0.3324) | 0.0881 (0.0679 to 0.1103) | 7.5 (7.8 to 13.2)         |       6.8 |                +3.6 |
| After a try, last 2:00     |    155 |   142 | 0.2667 (0.2129 to 0.3293) | 0.0850 (0.0647 to 0.1079) | 9.3 (8.1 to 13.9)         |       6.6 |                −2.3 |
| Overtime starts            |     32 |    32 | 0.6560 (0.6301 to 0.6854) | 0.2237 (0.2062 to 0.2416) | 27.3 (21.8 to 40.1)       |      13.1 |                −9.8 |

- **Late tries and overtime starts are too few to judge.** Their calibration errors are above chance. Home teams won overtime about 10 points more often than predicted across 32 games. Treat extra-point answers late in games as uncertain.
- "Before a try" takes the better of the two tries at league-average rates. The real try models come later.
- **2024 and 2025 kickoff rules didn't exist in training.** Each test game is valued using where drives started in the _other_ test games, and never who won.

### Against nflfastR

The same 31,220 first downs. **nflfastR's models may have trained on these seasons; ours didn't.**

| Model      | Log loss |  Brier | Calibration error, points | Ours minus theirs, log loss  |
| ---------- | -------: | -----: | ------------------------: | ---------------------------- |
| Ours       |   0.4464 | 0.1474 |                       1.2 |                              |
| `vegas_wp` |   0.4438 | 0.1467 |                       1.4 | +0.0027 (+0.0007 to +0.0044) |
| `wp`       |   0.4840 | 0.1635 |                       1.4 | −0.0376 (−0.0504 to −0.0234) |

`wp` doesn't know the spread, so beating it is expected. Against `vegas_wp`, ours is behind by 0.002 to 0.003 in every quarter, and by 0.0028 (0.0010 to 0.0044) on the first snap after a kickoff. The gap isn't concentrated in one place.

## Kickoffs: is the full spread better than the average start?

**No measurable gain.** The two differ by 0.04 points of win probability on average.

| Spread minus average (negative favors the spread) | 2022–23                            | 2024–25                            |
| ------------------------------------------------- | ---------------------------------- | ---------------------------------- |
| Log loss, all kickoffs                            | +0.0001 (−0.0000 to +0.0002)       | −0.0001 (−0.0002 to +0.0000)       |
| Log loss, last 2:00                               | **+0.0035 (+0.0010 to +0.0066)**   | −0.0015 (−0.0049 to +0.0006)       |
| Squared error against the value after the kick    | −0.000006 (−0.000015 to +0.000001) | +0.000007 (−0.000002 to +0.000024) |

In the last two minutes of 2022–23 the spread was worse, and the test seasons didn't repeat it. We keep the spread because it carries return touchdowns, recovered kicks and time used, and costs nothing. It isn't more accurate.

**Continuity.** With a quarter or more left, the value before a kick matches the value after it to within 0.02 points in 2024 and 0.01 in 2025.

## Overtime

All 444 overtime games from 1999 to 2025. Overtime results are never used to fit the overtime model, but most of these games' regulation drives are in its training data.

| Rule                               | Games | Receiving team wins, predicted | Actual (90% range) |
| ---------------------------------- | ----: | -----------------------------: | ------------------ |
| Any score wins                     |   214 |                          58.1% | 58.4% (53% to 64%) |
| First-drive field goal is answered |   213 |                          55.2% | 57.7% (52% to 63%) |
| Both teams get the ball            |    17 |                          54.2% | 55.9% (35% to 76%) |

Ties count as half. Overtime starts score 0.6825 in log loss; a coin flip scores 0.6931. Today's rule rests on 17 games before 2026, so it's barely tested.

## 1999 to 2005

Each season is predicted by a model that left it out.

| Seasons      | Log loss                  | Calibration error, points | By chance |
| ------------ | ------------------------- | ------------------------- | --------: |
| 1999 to 2005 | 0.4550 (0.4397 to 0.4698) | 1.2 (0.9 to 2.0)          |       0.8 |
| 1999         | 0.4678                    | 3.4 (2.3 to 5.7)          |       2.1 |
| 2000         | 0.4533                    | 2.4 (2.0 to 4.8)          |       2.1 |
| 2001         | 0.4819                    | 2.1 (2.0 to 4.6)          |       2.1 |
| 2002         | 0.4864                    | 2.9 (1.8 to 5.6)          |       2.0 |
| 2003         | 0.4369                    | 1.9 (1.8 to 3.8)          |       1.9 |
| 2004         | 0.4384                    | 2.3 (2.1 to 4.1)          |       1.9 |
| 2005         | 0.4207                    | 3.0 (2.0 to 5.2)          |       1.8 |

Together these seasons are under 1.5 points, so rankings can start in 1999. 1999 is the weakest season.

## The four required tests

| Test                                                    | Result                                                                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Every reachable state has a value                       | Passes, on a sample of real regulation decisions and a grid of overtime states. Anything else raises `UnknownState` |
| Held-out calibration for kickoffs, late tries, overtime | Reported above. Kickoffs are near chance level. Late tries and overtime are above it, on few games                  |
| Continuity across a kickoff                             | Passes                                                                                                              |
| Down 1, 2 or 8 after a touchdown, or tied, at 0:00      | Passes                                                                                                              |

Tests: `pipelines/tests/test_nfl_win_probability.py`.

## Known limits

- **2026 kickoffs use 2025's drive starts,** because 2026 is sealed.
- **Overtime ignores timeouts and home field** beyond what the spread carries, and moves in 30-second steps.
- **Defensive returns of a try** for two points aren't modeled.
- **Kickoffs after a safety** pool every season, about 16 a year.
- Kneeling out a lead counts as a certain win. One team in 2022 scored instead of kneeling and lost.

## Run it

From `pipelines/`, with the raw files in place:

| Command                                 | What it does                                                       |
| --------------------------------------- | ------------------------------------------------------------------ |
| `uv run python -m nfl.wp.evaluate tune` | The 2022–23 comparisons                                            |
| `uv run python -m nfl.wp.evaluate test` | The 2024–25 scores. Already used once: don't choose settings on it |
| `uv run python -m nfl.wp.ship`          | Refits on 1999–2025 and writes `data/nfl/win-probability.json`     |
