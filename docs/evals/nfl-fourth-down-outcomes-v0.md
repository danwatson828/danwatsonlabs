# NFL fourth-down outcomes, v0

What happens when a team goes for it, kicks or punts, and what each choice is worth in win probability. Code: `pipelines/nfl/fourth`. Method: [methodology](../nfl/methodology.md), section 3. Run 2026-12-28.

## In short

Scored once on 2024–25, after every choice was made on earlier seasons.

| Model      | Verdict on 2024–25                                                                                                                                       |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Go for it  | Beats a plain "how often from this distance" rate. **But it was 3.1 points too low** (1.2 to 5.0): teams converted more often than predicted             |
| Field goal | Close at every distance up to 59 yards, and clearly beats the plain rate. **From 60 and longer, teams made 11 of 20; the model expected about 6**        |
| Punt       | Average start within half a yard from every part of the field. **Using four seasons instead of eight, chosen on earlier years, was slightly worse here** |

- **What the go-for-it miss is worth:** converting instead of failing moves win probability by about 11 points on average, so 3.1 points of conversion is about 0.3 points of value. That makes going look slightly worse than it is.
- **A full refit takes about 2 seconds,** and the file is 22 KB.
- **Nothing was changed after seeing these scores** except how the clock runs late in a half, which none of them measure ([details](#clock)).
- **Late in close games, treat the values with care.** The win probability model was too kind to a trailing team without the ball, and that is only partly fixed ([details](#a-problem-in-the-win-probability-model)).

## What was built

- **Go:** the chance of converting, then how far past the line the play goes, yard by yard. Reaching the goal line is a touchdown. Failures give the other team the ball where similar fourth downs ended, including returns.
- **Field goal:** a smooth curve in distance, with season and roof. A miss gives the ball at the spot of the kick or the 20.
- **Punt:** the full spread of starting spots by line of scrimmage, plus touchbacks, blocks, return touchdowns, lost muffs and penalties.
- **Every result leads to a state the win probability model can value,** with the score, ball, clock, timeouts, the end of a half and overtime handled by rule.

**Splits:** choices were made on 2010–23. Each candidate was trained through 2009, 2013, 2017 and 2021 and scored on the seasons that followed. The chosen models were then fitted through 2023 and scored on 2024–25. The 2026 play file is never opened, and 2026 rows are dropped from the decisions table. Whole games stay together, and ranges are 90%, from resampling games 1,000 times.

**The committed model is refitted on 1999–2025, so don't score it on those seasons.**

**One slip:** an early data check printed field goal make rates by distance for 2024–25 before the model was built. No choice used them.

## Going for it, 2024–25

"By chance" is the calibration error a perfect model would show on this many games.

| Slice                         |  Plays | Log loss                  | Brier                     | Calibration error, points | By chance | Predicted minus actual |
| ----------------------------- | -----: | ------------------------- | ------------------------- | ------------------------- | --------: | ---------------------: |
| **Fourth downs**              |  1,763 | 0.6407 (0.6285 to 0.6524) | 0.2249 (0.2192 to 0.2304) | 3.6 (3.4 to 6.4)          |       3.0 |               **−3.1** |
| Desperate                     |    510 | 0.6485 (0.6283 to 0.6692) | 0.2291 (0.2199 to 0.2385) | 6.1 (5.6 to 10.8)         |       5.5 |                   −4.8 |
| Not desperate                 |  1,253 | 0.6375 (0.6239 to 0.6523) | 0.2232 (0.2168 to 0.2301) | 3.0 (3.1 to 6.4)          |       3.4 |                   −2.4 |
| Third downs                   | 14,763 | 0.6212 (0.6168 to 0.6259) | 0.2167 (0.2147 to 0.2188) | 1.0 (1.1 to 2.0)          |       1.1 |                    0.0 |
| Plain rate from that distance |  1,763 | 0.6477 (0.6377 to 0.6580) | 0.2280 (0.2232 to 0.2329) | 5.0 (3.5 to 7.1)          |       2.2 |                   −4.1 |

Against the plain rate, log loss is lower by 0.0070 (0.0019 to 0.0117).

| Yards to go | Plays | Predicted | Actual (90% range) |
| ----------- | ----: | --------: | ------------------ |
| 1           |   703 |     68.2% | 69.4% (67 to 72)   |
| 2           |   259 |     55.3% | 62.5% (58 to 67)   |
| 3           |   212 |     50.8% | 55.7% (50 to 62)   |
| 4 to 5      |   241 |     46.8% | 55.6% (50 to 61)   |
| 6 to 8      |   153 |     40.5% | 36.6% (30 to 44)   |
| 9 to 12     |   122 |     34.1% | 33.6% (26 to 40)   |
| 13 or more  |    73 |     19.8% | 23.3% (15 to 32)   |

The miss sits at 2 to 5 yards. In 2022–23 the same model, trained through 2021, was off by only 0.2 points, so this may be a change in how teams play fourth down or two good years. Third downs show no miss at all.

**Where plays end:**

| Given that…                                         | Predicted |  Actual (90% range) |
| --------------------------------------------------- | --------: | ------------------: |
| It converted: yards past the line                   |       6.5 |    6.7 (6.3 to 7.1) |
| It converted, 1 to 5 yards of field left: touchdown |     53.9% |    51.6% (42 to 62) |
| It converted, 11 to 20 yards left: touchdown        |     13.5% |    15.6% (10 to 22) |
| It failed: other team's yards to goal               |      63.0 | 62.8 (61.5 to 64.1) |
| It failed: returned for a touchdown                 |     0.71% |     0.80%, 6 of 747 |

## Field goals, 2024–25

| Slice                         | Kicks | Log loss                  | Brier                     | Calibration error, points | By chance | Predicted minus actual |
| ----------------------------- | ----: | ------------------------- | ------------------------- | ------------------------- | --------: | ---------------------: |
| **All**                       | 2,088 | 0.3640 (0.3426 to 0.3851) | 0.1131 (0.1052 to 0.1209) | 1.7 (1.8 to 3.6)          |       2.0 |                   −0.3 |
| Indoors                       |   752 | 0.3678 (0.3315 to 0.4017) | 0.1134 (0.0999 to 0.1266) | 3.1 (2.9 to 6.1)          |       3.3 |                   −0.9 |
| Outdoors or open roof         | 1,336 | 0.3618 (0.3370 to 0.3908) | 0.1129 (0.1034 to 0.1232) | 2.0 (2.1 to 4.4)          |       2.4 |                    0.0 |
| 50 yards and longer           |   488 | 0.6087 (0.5780 to 0.6403) | 0.2090 (0.1950 to 0.2233) | 3.9 (3.8 to 8.9)          |       4.8 |                   −2.4 |
| Plain rate from that distance | 2,088 | 0.3768 (0.3598 to 0.3938) | 0.1169 (0.1103 to 0.1234) | 5.8 (4.7 to 7.1)          |       1.5 |                   −5.8 |

Against the plain rate, log loss is lower by 0.0128 (0.0077 to 0.0189).

| Distance       | Kicks | Predicted | Actual (90% range) |
| -------------- | ----: | --------: | ------------------ |
| Under 30 yards |   451 |     97.9% | 98.0% (97 to 99)   |
| 30 to 39       |   578 |     92.8% | 93.1% (91 to 95)   |
| 40 to 44       |   293 |     85.3% | 83.3% (80 to 87)   |
| 45 to 49       |   278 |     78.1% | 77.7% (74 to 82)   |
| 50 to 54       |   322 |     73.2% | 73.0% (69 to 77)   |
| 55 to 59       |   146 |     61.7% | 67.1% (61 to 73)   |
| 60 or more     |    20 |     30.5% | 55.0% (36 to 74)   |

**Kicks over 70 yards aren't offered,** because none had ever been made. A few dozen tries from 60 and beyond can't settle the far end of the curve, so the model is also told that 20 kicks from 75 yards missed. That matched 2010–23, when teams made 12 of 40 from 60 and longer. It looks too harsh for today's kickers.

**Do only strong kickers try long ones?** Slightly. Before the game, kickers who tried from 55 or longer had been about 0.4 points better than expected compared with everyone else. That's too small to bend the curve much. It doesn't capture good weather or altitude, which also tempt teams to try.

## Punts, 2024–25

Yards from the receiving team's own goal line, for punts that got away and left it with the ball.

| Kicked from             | Punts | Predicted | Actual (90% range)  | Touchbacks, predicted | Touchbacks, actual |
| ----------------------- | ----: | --------: | ------------------- | --------------------: | -----------------: |
| **All**                 | 4,069 |      23.5 | 23.3 (22.9 to 23.5) |                 10.4% |               9.9% |
| Opponent's 45 or closer |   319 |      11.7 | 11.5 (10.9 to 12.1) |                 18.6% |              21.3% |
| Opponent's 46 to own 45 |   702 |      13.6 | 13.3 (12.9 to 13.8) |                 16.5% |              16.4% |
| Own 44 to 35            | 1,074 |      18.2 | 17.7 (17.3 to 18.2) |                 14.0% |              13.9% |
| Own 34 to 25            | 1,049 |      25.4 | 25.2 (24.7 to 25.7) |                  7.4% |               5.7% |
| Own 24 to 15            |   609 |      35.4 | 35.4 (34.6 to 36.2) |                  2.9% |               1.8% |
| Inside own 15           |   316 |      46.8 | 46.2 (45.2 to 47.2) |                  0.4% |               0.0% |

| Rare result                | Predicted | Actual | Count |
| -------------------------- | --------: | -----: | ----: |
| Blocked, or never kicked   |     0.39% |  0.43% |    18 |
| Returned for a touchdown   |     0.48% |  0.62% |    26 |
| Muffed and lost            |     1.10% |  0.88% |    37 |
| Safety                     |     0.07% |  0.02% |     1 |
| Penalty gives a first down |     0.47% |  0.45% |    19 |

**Four seasons or eight?** Four won on 2014–23 and tied in 2022–23. On 2024–25 it was worse by 0.004 yards out of 4.93 (0.001 to 0.006). The difference is tiny. We keep four, because switching now would be choosing on the test.

## What was tried

A change is kept only if the 90% range of its gain excludes zero, calibration doesn't get worse, and fourth downs don't get worse. Everything below is on seasons before 2024. Positive means **worse than what ships**.

### Does it convert?

Log loss times 1,000. "All" is third and fourth downs, 2010–23.

| Candidate                              | All                    | Fourth downs           | Decision                                          |
| -------------------------------------- | ---------------------- | ---------------------- | ------------------------------------------------- |
| Without the spread                     | +1.14 (+0.90 to +1.38) | −0.02 (−1.04 to +0.90) | **Kept**                                          |
| Without the total                      | +1.40 (+1.13 to +1.67) | +1.70 (+0.68 to +2.68) | **Kept**                                          |
| Without the score                      | +0.18 (+0.08 to +0.28) | +0.40 (−0.05 to +0.85) | **Kept**                                          |
| Without the end of the half            | +0.11 (+0.02 to +0.20) | +0.70 (+0.24 to +1.10) | **Kept**                                          |
| Without a separate fourth-down curve   | +0.03 (−0.08 to +0.14) | +0.42 (−1.01 to +1.83) | Kept because the plan asks for it. No proven gain |
| Without a desperation term             | +0.02 (−0.06 to +0.10) | +0.41 (−0.50 to +1.32) | Kept because the plan asks for it. No proven gain |
| Plus era                               | +0.04 (0.00 to +0.08)  | +0.12 (−0.12 to +0.36) | Failed. The total already carries it              |
| Plus home field                        | +0.01 (−0.02 to +0.03) | +0.09 (−0.12 to +0.29) | Failed                                            |
| Plus field position, beyond goal-to-go | −0.19 (−0.27 to −0.11) | +0.17 (−0.11 to +0.43) | Failed: no help on fourth downs                   |
| Recent seasons weighted, half-life 8   | 0.00 (−0.04 to +0.05)  | +0.09 (−0.30 to +0.49) | Failed                                            |
| Boosted trees instead                  | −0.24 (−0.50 to +0.01) | −0.13 (−1.69 to +1.50) | Failed: range includes zero                       |
| **Averaged with boosted trees**        | −0.44 (−0.57 to −0.32) | −1.01 (−1.78 to −0.23) | **Better, but left out**                          |

**Leaving out the trees is a judgment call.** They passed on log loss. The gain is 0.0004 to 0.0010, and 250 trees would make the file several times larger in a model that may run in the browser. Step 6 can revisit it.

### Where does it end?

Error in yards times 100, fourth downs.

| Candidate                                       | Against what ships        | Decision                    |
| ----------------------------------------------- | ------------------------- | --------------------------- |
| Conversions: ignore distance                    | +32.65 (+29.73 to +35.48) | Distance kept               |
| Conversions: treat third and fourth downs alike | +1.66 (+0.79 to +2.52)    | Fourth-down terms kept      |
| Failures: ignore distance                       | +8.95 (+7.44 to +10.53)   | Distance kept               |
| Failures: count third downs too                 | +3.98 (+2.73 to +5.12)    | Failed. Fourth downs only   |
| Failures: wider range of distances              | +1.11 (+0.69 to +1.56)    | Failed                      |
| Failures: narrower range of distances           | −0.29 (−0.67 to +0.10)    | Failed: range includes zero |

### Field goals

Log loss times 1,000, 2010–23. The shipped model's calibration error is 1.19 points.

| Candidate                            | Against what ships       | Calibration | Decision                                                         |
| ------------------------------------ | ------------------------ | ----------: | ---------------------------------------------------------------- |
| Without era                          | +5.83 (+4.42 to +7.19)   |        4.06 | **Kept**                                                         |
| Without roof                         | +0.65 (+0.07 to +1.20)   |        1.33 | **Kept**                                                         |
| Open roof counted as outdoors        | +0.38 (+0.15 to +0.64)   |        1.24 | **Open roof kept separate**                                      |
| Every season counted alike           | +0.30 (+0.11 to +0.51)   |        1.38 | **Recent seasons weighted, half-life 8**                         |
| Half-life 4                          | −0.20 (−0.39 to −0.02)   |        1.25 | Failed: calibration slightly worse                               |
| Half-life 16                         | +0.11 (+0.01 to +0.21)   |        1.29 | Failed                                                           |
| **Plus wind**                        | −0.64 (−1.05 to −0.19)   |        1.44 | Failed: calibration worse, and most recent games have no reading |
| **Plus wind, from the weather line** | −1.15 (−1.64 to −0.65)   |        1.33 | Failed: calibration worse (2027-01-01)                           |
| Plus temperature                     | +0.06 (−0.35 to +0.54)   |        1.38 | Failed                                                           |
| **Plus the individual kicker**       | −0.05 (−0.48 to +0.40)   |        1.15 | Failed: no proven gain                                           |
| Plus a curve in era                  | −0.06 (−0.29 to +0.18)   |        1.33 | Failed                                                           |
| Without the imagined 75-yard misses  | +0.01 (−0.23 to +0.24)   |        1.31 | Kept for a stable far end                                        |
| Fitted only to kicks of 52 and in    | +10.69 (+8.35 to +12.96) |        2.57 | Failed                                                           |

Wind is real: where it was recorded it lowered log loss by 0.0008. It's worth another try if a complete weather source turns up.

**Tried again, 2027-01-01.** The play-by-play files also hold the game book's weather line ("Wind: SW 12 mph"). It gives a speed for 99% of outdoor kicks since 2010, 2022-23 included, where the `wind` column has about half to 80%. The two agree exactly in 91% of games that have both. The same term, fitted on the fuller readings:

- lowered log loss by 0.0012, nearly twice as much as before, and by 0.0018 in 2022-23 (0.0006 to 0.0029)
- made calibration worse: 1.33 points against 1.19, and 2.23 against 2.09 in 2022-23

The rule above says calibration can't get worse, so it stays out. The effect is large all the same: a 50-yard kick outdoors goes from 79% in calm air to 66% in a 20 mph wind. Two things to settle before a third try: whether 0.14 points of calibration is more than noise, and whether wind should matter more on longer kicks. Both need writing down first, and neither should change the model before the one-time 2026 test.

### Punts

Error in yards times 100, 2010–23.

| Candidate              | Against what ships     | Decision                    |
| ---------------------- | ---------------------- | --------------------------- |
| Last 2 seasons         | −0.20 (−0.42 to +0.01) | Failed: range includes zero |
| Last 6 seasons         | +0.82 (+0.66 to +1.01) | Failed                      |
| Last 8 (the plan)      | +2.28 (+1.96 to +2.63) | Failed                      |
| Last 11 seasons        | +5.51 (+4.93 to +6.13) | Failed                      |
| Wider stretch of field | +0.25 (+0.07 to +0.44) | Failed                      |
| Narrower               | +0.15 (+0.07 to +0.23) | Failed                      |

Blocks, return touchdowns and lost muffs are rare, so they still use eight seasons.

## Against nfl4th

`nfl4th` publishes win probabilities for each option, but not its conversion or make chances. So this compares choices, not accuracy. **It uses our committed models, and both sides have seen these seasons.** No results were used. It covers 8,003 of the 8,054 regulation fourth downs in 2024–25.

| Measure                               | Result                                     |
| ------------------------------------- | ------------------------------------------ |
| Same side on going or kicking         | 88.2%                                      |
| …where their edge is 1 point or more  | 97.5% of 4,766                             |
| …where their edge is 2 points or more | 99.1% of 3,132                             |
| Gain from going, ours minus theirs    | +0.15 points on average, 0.72 typical size |
| Going is best                         | Ours 49.1%, theirs 46.9%                   |

- **We like going slightly less at 1 to 5 yards** (about 0.3 points) and slightly more at 6 or longer (about 0.5). The first fits our low conversion numbers at 2 to 5 yards.
- **Most of the largest disagreements come in the fourth quarter of one-score games,** where clock and win probability details decide.

## Clock

Reviewing disagreements with `nfl4th` turned up a flaw. With 25 seconds left and no timeouts, the first version often let a chasing team's clock run out after a conversion. Real teams get another snap off: in 1999–2023, with 21 to 40 seconds left and no timeouts, the half ended first at most 5% of the time. The last 40 seconds, and teams without timeouts, now have a pace of their own.

This fix came after the 2024–25 scores, but it was fitted on play timing, and none of those scores use the clock.

## A problem in the win probability model

Take a team that leads by 2 and has the ball at its own 22. The accepted model still gives the trailing team **18 to 19% with 20 to 48 seconds left**. In 1999–2023 there were 19 games where a team led by 1 to 3, had the ball in its own half with 20 to 60 seconds left, and faced two or more timeouts. It won all 19.

It makes punting look too good for a trailing team in the last minute. Example: down 2, own 35, 4th and 16, 48 seconds left. We prefer a punt by 3.9 points; `nfl4th` prefers going by 6.5, which is surely right. That model was out of scope here, so nothing was changed.

**Since then,** a [clock rule](nfl-win-probability-v0.md#running-out-the-clock) fixed most of this. On that play the punt's edge fell from 4.5 points to 1.6 with the committed models, so it still leans the wrong way. (With [real play lengths](nfl-win-probability-v0.md#real-play-lengths-2026-12-30), it's 0.9.) Before 2024, punting came out best for 11 of 265 similar fourth downs (behind by 1 to 3, own half, last 2:00), down from 17. The comparison with `nfl4th` above is from before the rule.

## Limits

- **Teams choose when to go, so these rates come from picked spots.** Coaches go more often with a matchup or play they like. For a team that would normally kick, the true rate could be lower. Third downs, where nearly everyone goes, soften this but don't remove it.
- **Distance is in whole yards.** A 4th-and-1 can be an inch or a yard and a half.
- **Fakes are left out** of the go model. A replayed go attempt, usually offensive holding, isn't in the data, which flatters going slightly.
- **Punts use recent seasons only.** Grading older coaches needs a refit on their own years: `fit(tables.seasons(first, last))`.
- **A penalty on a goal-to-go conversion** is placed at one typical spot.
- **One model for runs and passes,** and no player or injury information.
- Ranges on the final values come in step 4 and later.

## Speed and size

| What                                    | Measured                              |
| --------------------------------------- | ------------------------------------- |
| Refit all three on resampled games      | 1.7 to 2.5 seconds                    |
| Refit win probability on the same games | 5.7 to 11.4 seconds, in the same runs |
| Value one fourth down with one refit    | 0.10 to 0.15 seconds                  |
| `data/nfl/fourth-down.json`             | 21,622 bytes, no trees                |

Fifty joint refits would take roughly 6 to 12 minutes, nearly all of it win probability.

## Run it

From `pipelines/`, with the raw files in place:

| Command                                                | What it does                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `uv run python -m nfl.fourth.search go`                | Candidates against what ships. Also `gain`, `failures`, `field_goal`, `punt`                                                    |
| `uv run python -m nfl.fourth.evaluate check`           | The full report on 2022–23                                                                                                      |
| `uv run python -m nfl.fourth.evaluate test`            | The 2024–25 scores. Used once: don't choose settings on it                                                                      |
| `uv run python -m nfl.fourth.evaluate nfl4th <folder>` | The comparison. Needs `nfl4th_2024.csv` and `nfl4th_2025.csv`, converted from the `pre_computed_go_boost` files in its releases |
| `uv run python -m nfl.fourth.ship`                     | Refits on 1999–2025 and writes `data/nfl/fourth-down.json`                                                                      |
