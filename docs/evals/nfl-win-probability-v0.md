# NFL win probability, v0

The chance of winning from any state a fourth down or a try can lead to: first downs, kickoffs, the end of regulation and overtime. Code: `pipelines/nfl/wp`. Method: [methodology](../nfl/methodology.md), section 3. Targets: [PRD](../prd/nfl-decisions.md#success-measures). Run 2026-12-28.

## Does it meet the targets?

| PRD target on 2024–25                                    | First look                      | Second look, improved model (ships) | Met?    |
| -------------------------------------------------------- | ------------------------------- | ----------------------------------- | ------- |
| Log loss no worse than `vegas_wp`, beyond sampling error | 0.0027 worse (0.0007 to 0.0044) | 0.0015 worse (0.0001 to 0.0028)     | **No**  |
| Calibration error under 1.5 points                       | 1.2 points (1.1 to 2.8)         | 1.1 points (1.1 to 2.8)             | **Yes** |

**The accuracy target is still missed,** narrowly. The improved model closes nearly half the gap.

**The comparison isn't even.** nflfastR's training script uses every finished season, so `vegas_wp` very likely trained on 2024 and 2025. [We measured what that is worth](#how-much-of-the-gap-is-a-head-start): about 0.0030 on 2022–23, twice the gap that's left. Trained on the same seasons as ours, the public recipe is no better than our model. That's a good reason to expect a tie on equal terms, but not proof of one for 2024–25.

**The calibration pass is weak evidence.** A perfectly calibrated model would show about 1.3 points on this many games by chance, so 1.1 says "no problem found", not "proven to 1.5".

**This was a second look at the same seasons.** The improved model was chosen only on seasons before 2024, then scored once. Nothing was tuned afterward. 2026 is the clean test once it ends.

**Two changes came after both looks.** [The trees were smoothed late](#late-answers-no-longer-jump-as-much), and a rule was added for [running out the clock](#running-out-the-clock). The rule was chosen on seasons before 2024, and 2024–25 was **not** scored again, so the 2024–25 numbers on this page are from just before it. It only touches leads in the last three minutes.

## What was built

- **First downs:** the average of a smooth additive model and 300 small boosted trees. In both, score, spread, field position and timeouts can only push win probability the right way.
- **Kickoffs:** the first-down model averaged over everything a kick can lead to under that season's rules, with late onside kicks at the rate teams try them.
- **Overtime:** how drives end is learned from regulation, then played out under each season's rules. The start averages both coin-toss results.
- **Exact cases:** kneeling out a lead, and the clock at zero.
- **Running out the clock:** a leader's chance is never lower than what three runs and a punt would leave it with.

**Tied games** stay in, as half a win for each side, in fitting and in scoring. There are 15 through 2025.

**Splits:** trained on 1999–2021, chosen on seasons before 2024, scored on 2024–25. Whole games stay together. The 2026 file is never opened. Ranges are 90%, from resampling games 1,000 times. Every model is held between 0.1% and 99.9% when scored.

The committed model is refitted on 1999–2025 with the same settings, so **don't score it on those seasons.** For honest test values, fit through 2021. The file is 628 KB, nearly all of it trees. A full refit takes about 4 seconds, so 50 take about 3.5 minutes.

## How much of the gap is a head start?

We refitted [nfl4th's public recipe](https://github.com/nflverse/nfl4th/blob/HEAD/data-raw/_wp_model.R) in Python. It follows nflfastR's `vegas_wp` but trains on first downs, as ours does. Left out: its smoothing over nearby states in the last four minutes and its rule for a team behind with seconds left.

Log loss on 2022–23, 569 games:

| Comparison                                           | Difference                       |
| ---------------------------------------------------- | -------------------------------- |
| The recipe trained on 2022–23 as well, minus without | **−0.0030 (−0.0040 to −0.0020)** |
| Our first model minus the recipe, both through 2021  | −0.0003 (−0.0026 to +0.0020)     |
| Our first model minus the recipe that saw 2022–23    | +0.0027 (+0.0008 to +0.0047)     |

Having seen the scored games is worth as much as the whole gap in our first look.

## Which first-down model?

**First round,** log loss on 2022–23. Code: commit `7ff32aa9`.

| Model                                            | All plays | Fourth quarter | Last 2:00, one-score game |
| ------------------------------------------------ | --------: | -------------: | ------------------------: |
| Score and spread only                            |    0.4877 |         0.3573 |                    0.5765 |
| **Additive (v0)**                                |    0.4829 |         0.3445 |                    0.4735 |
| Additive, recent seasons weighted (half-life 16) |    0.4834 |         0.3448 |                    0.4749 |
| Best boosted trees overall                       |    0.4830 |         0.3459 |                    0.5035 |
| Best boosted trees late                          |    0.4841 |         0.3441 |                    0.4752 |

The additive model tied the trees and was simpler, so it was v0.

**Second round: beating v0.** Two seasons can't detect small gains, so each candidate was trained through 2009, 2013, 2017 and 2021 and scored on the seasons that followed, 2010–23 in all. A change is kept only if the 90% range of its gain excludes zero and calibration doesn't get worse. Differences are log loss times 1,000; negative is better.

| Candidate                                           | 2010–23 against v0     | 2022–23 only           | Fourth quarter         | Calibration, 2010–23 | Kept?                   |
| --------------------------------------------------- | ---------------------- | ---------------------- | ---------------------- | -------------------: | ----------------------- |
| v0                                                  |                        |                        |                        |                 0.68 |                         |
| Lighter penalty on the curves                       | −0.21 (−0.33 to −0.08) | +0.13 (−0.27 to +0.68) | −0.53 (−0.65 to −0.42) |                 0.62 | In the final model      |
| Score and field position followed more closely late | −0.25 (−0.45 to −0.07) | −0.36 (−0.92 to +0.21) | −0.87 (−1.43 to −0.28) |                 0.62 | In the final model      |
| Both of those                                       | −0.43 (−0.65 to −0.20) | −0.31 (−0.94 to +0.36) | −1.33 (−1.92 to −0.70) |                 0.57 | In the final model      |
| **Both, averaged with 300 small trees**             | −0.87 (−1.23 to −0.50) | −0.63 (−1.98 to +0.87) | −2.36 (−3.08 to −1.55) |                 0.49 | **Ships**               |
| Both, averaged with 600 trees                       | −0.87 (−1.23 to −0.48) | −0.62 (−1.98 to +0.87) | −2.35 (−3.12 to −1.50) |                 0.50 | No: 300 does the same   |
| Both, averaged with 1,000 deeper trees              | −0.84 (−1.27 to −0.39) | −0.32 (−1.80 to +1.33) | −2.12 (−3.00 to −1.10) |                 0.54 | No: no better           |
| Both, averaged with nfl4th's recipe                 | −1.08 (−1.54 to −0.56) | −0.37 (−1.69 to +0.96) | −2.53 (−3.45 to −1.56) |                 0.47 | No: see below           |
| Both, with a still lighter penalty                  | −0.50 (−0.76 to −0.24) | −0.26 (−1.02 to +0.63) | −1.49 (−2.08 to −0.90) |                 0.59 | No: about the same      |
| v0 averaged with small trees                        | −0.55 (−0.87 to −0.25) | −0.43 (−1.63 to +0.77) | −1.39 (−1.99 to −0.78) |                 0.53 | No: beaten by the above |
| v0 averaged with nfl4th's recipe                    | −0.98 (−1.38 to −0.51) | −0.33 (−1.47 to +0.83) | −2.09 (−2.85 to −1.29) |                 0.52 | No: see below           |
| nfl4th's recipe alone                               | −0.81 (−1.63 to +0.13) | +0.29 (−1.96 to +2.56) | −2.18 (−3.70 to −0.59) |                 0.63 | No: range includes zero |
| 600 trees alone, more used late                     | −0.61 (−1.27 to +0.05) | −0.23 (−2.65 to +2.35) | −1.99 (−3.25 to −0.58) |                 0.54 | No: range includes zero |
| Boosted corrections on top of v0                    | −0.31 (−0.69 to +0.13) | +0.89 (−0.16 to +1.99) | −0.38 (−0.76 to +0.05) |                 0.58 | No: range includes zero |
| Lead curve that changes more freely over the game   | −0.38 (−0.80 to +0.04) | +0.92 (−0.21 to +2.16) | −0.94 (−1.60 to −0.31) |                 0.65 | No: range includes zero |
| Learning the final margin first                     | −0.02 (−0.33 to +0.30) | +1.07 (+0.23 to +1.86) | +0.34 (−0.15 to +0.82) |                 0.78 | No: no gain             |
| End-of-first-half terms                             | +0.03 (−0.01 to +0.07) | +0.06 (−0.03 to +0.16) | +0.02 (−0.04 to +0.08) |                 0.66 | No: no gain             |
| The game total                                      | +1.18 (+0.60 to +1.71) | +0.98 (−0.26 to +2.27) | +0.27 (−0.23 to +0.75) |                 1.16 | No: worse               |

- **The trees earn their place.** Averaging them in beats the improved smooth model alone by 0.44 (0.14 to 0.75).
- **Averaging in nfl4th's recipe instead isn't clearly better** than the model that ships: 0.20 ahead, range 0.51 ahead to 0.13 behind. It needs 1,500 deep trees, and nothing guarantees it follows the direction rules. Ours does.
- **On 2022–23 alone the gain isn't clear,** and calibration there moved from 1.63 to 1.70 points, where chance gives 1.5.
- **Trying 17 candidates flatters the winner a little.** On 2024–25 the shipped model gained 1.1 over v0, in line with the 0.9 seen here.

## Running out the clock

**The flaw.** The model was too kind to a trailing team without the ball. Up 2 at its own 22 with no timeouts, against three, a leader was given only about 79% with 24 seconds left.

**The cause.** In the smooth model, timeouts add the same amount whatever the score, and nothing ties them to the time a leader can burn. The fit also leaves out leads that kneeling already protects, so few last-minute leads are left to learn from. Kneeling was all or nothing: one timeout too many, and the chance fell from 100% to about 80%.

**The rule.** Suppose the leader runs three times for nothing and punts. Each run takes 5 seconds, then 40 more unless a timeout or the two-minute warning stops the clock. The punt takes 9 seconds and nets 40 yards. Whatever the trailing team's chance is from there, the leader has at least the rest. The trailing team picks the best number of timeouts to spend. The floor stops at 99%, because runs are fumbled and punts blocked. Timings are from 1999–2023.

Trailing team's chance, down 2, leader at its own 22 without timeouts, even teams:

| Seconds left | Three timeouts, before | After | Two timeouts, before | After |
| -----------: | ---------------------: | ----: | -------------------: | ----: |
|           24 |                  21.0% |  1.0% |                 0.0% |  0.0% |
|           30 |                  19.9% | 11.0% |                 0.0% |  0.0% |
|           40 |                  19.9% | 16.4% |                 0.0% |  0.0% |
|           48 |                  20.3% | 20.1% |                20.0% |  1.0% |
|           60 |                  20.0% | 20.0% |                19.8% |  1.0% |
|           80 |                  20.6% | 20.6% |                20.3% | 16.4% |

**Results,** same rolling seasons as above, against the model that shipped before. "Late leads" are first downs in the last 2:00 by a team up 1 to 8 that can't simply kneel: 547 of them in 506 games, of which the leader won 95.4%. Log loss times 1,000; negative is better.

| Candidate                                   | 2010–23                | Late leads                | Calibration, all | Calibration, late leads | Predicted, late leads | Kept?             |
| ------------------------------------------- | ---------------------- | ------------------------- | ---------------: | ----------------------: | --------------------: | ----------------- |
| Before                                      |                        |                           |             0.49 |                    1.63 |                 94.2% |                   |
| **Three runs and a punt**                   | −0.03 (−0.04 to −0.03) | −12.71 (−14.89 to −10.44) |             0.49 |                    0.83 |                 95.5% | **Ships**         |
| The same, plus a 45% chance of a first down | −0.04 (−0.05 to −0.02) | −13.05 (−17.37 to −8.25)  |             0.49 |                    1.06 |                 96.1% | No: no added gain |

- **The 19 games that exposed it:** a leader up 1 to 3, in its own half with 20 to 60 seconds left, facing two or more timeouts. All 19 won. The committed model now gives them 98.9% on average, up from 94.9%. Its training data includes them.
- **On 2022–23 alone,** calibration moved from 1.70 to 1.71 points. That's no real change.
- **Adding the first down** gained 0.00 more (0.01 better to 0.01 worse).

**What it doesn't fix.** At 48 to 60 seconds against three timeouts, the trailing team really can get the ball back, and it still gets about 20%. That is probably high, since leaders in that spot often get the first down, but there are too few games to prove a lower number.

## Late answers no longer jump as much

Added 2026-12-29 and revised the next day, after two answers looked wrong: going for it at your own 10 in the first quarter, and going for it when tied in field goal range with a minute left.

**The flaw.** Trees move in steps, and late in a close game one second could move the chance of winning a lot. Down 1 at its own 30, a team's chance changed by 4.2 points in a single second.

**The fix.** In the fourth quarter, the trees are averaged over nearby clocks, about 20% either side. The averaging fades in from 15:00 to 13:00. The fitted models didn't change. For a team that's tied or behind with the ball, the biggest one-second move from 5:00 to 0:30, over 12 situations, falls from 4.2 points to 0.5. A test holds it under 1.

**It fixes that model's jumps, not its accuracy.** Same rolling seasons as above, log loss times 1,000, negative is better. It doesn't pass this page's usual bar, a clear gain. It ships because it removes a fault with no measurable cost overall.

| Plays                                                                 | Difference from before | Calibration, before | After |
| --------------------------------------------------------------------- | ---------------------- | ------------------: | ----: |
| All, 2010–23                                                          | 0.00 (−0.01 to +0.01)  |                0.49 |  0.49 |
| One-score games, last 5 minutes                                       | +0.05 (−0.09 to +0.22) |                1.50 |  1.45 |
| One-score games, last 2 minutes                                       | +0.06 (−0.18 to +0.28) |                1.50 |  1.40 |
| Up 1 to 8 with 2:01 to 2:45 left, opponent out of timeouts, 121 plays | +0.56 (+0.38 to +0.78) |                2.00 |  2.04 |

The last row is slightly worse, on few plays.

### Real play lengths, 2026-12-30

**The flaw.** The clock could still move an answer by up to 9.5 points in one second. Every failed try took exactly 6 seconds. So from 2:06 the leader got the ball at 2:00 and could kneel the game away, and from 2:07 it got the ball at 2:01, with the two-minute warning as a free stop for the other team.

**The fix.** Between 3:20 and 0:16 left in a half, a play that stops the clock takes every length real ones have taken, by how often. That covers failed tries, touchdowns, field goals and punts. Failed tries mostly take 3 to 10 seconds. A leader's first downs, which run 40 seconds or more off the clock, are now timed to the second where most of them fall. In the last 15 seconds teams pick a play to fit the clock, so those keep the usual length.

The chance of winning by going for it, down 1 with no timeouts, opponent with two:

| Clock | 4th and 1 at the 8, before | After | 4th and 2 at the 42, before | After |
| ----: | -------------------------: | ----: | --------------------------: | ----: |
|  2:08 |                       66.4 |  63.9 |                        48.0 |  46.7 |
|  2:07 |                       66.4 |  62.5 |                        47.8 |  45.7 |
|  2:06 |                       54.9 |  60.4 |                        40.9 |  44.3 |
|  2:05 |                       54.9 |  57.7 |                        40.9 |  42.6 |
|  2:02 |                       55.0 |  55.0 |                        40.9 |  40.9 |

Largest one-second move, 2:30 to 0:51, even teams, 63 situations a row:

| Lead   | Best option, before | After | Punt alone, before | After |
| ------ | ------------------: | ----: | -----------------: | ----: |
| Tied   |                 1.0 |   1.0 |                0.2 |   0.2 |
| Up 1   |                 3.6 |   0.9 |                0.5 |   0.4 |
| Down 1 |                 9.5 |   3.9 |               27.2 |   5.4 |
| Down 2 |                 9.1 |   4.9 |               18.7 |   3.7 |
| Down 3 |                 5.9 |   4.5 |               11.9 |   2.4 |
| Down 7 |                 2.2 |   2.2 |                2.1 |   0.4 |

A team up 1 also moved 6.0 points at 2:45, outside those clocks. That is now 0.8.

**What still jumps.** The largest is 4.9 points, from 2:01 to 2:00, down 2 on 4th and 1 at the opponent 8. It has another cause: a trailing team's conversion rate switches to its "must score" version at exactly 2:00. In the last 16 seconds answers still move by up to 17 points, as before, because one second decides whether there's another play.

**It fixes the jumps, not the accuracy.** Fourth downs in the last 5 minutes of one-score games, each valued by models that never saw the game, under the option the coach chose. Log loss times 1,000, negative is better.

| Plays                               | Fourth downs | Difference from before | Calibration, before | After |
| ----------------------------------- | -----------: | ---------------------- | ------------------: | ----: |
| 2010–23                             |        3,481 | +0.04 (0.00 to +0.08)  |                2.34 |  2.27 |
| 1999–2023                           |        5,959 | +0.03 (0.00 to +0.06)  |                1.94 |  1.96 |
| 2:20 left or less                   |        3,499 | +0.06 (+0.01 to +0.11) |                2.41 |  2.53 |
| 2:20 to 2:01                        |          340 | −0.08 (−0.34 to +0.13) |                7.95 |  7.92 |
| 2:20 to 2:01, trailing, went for it |          122 | −0.21 (−0.73 to +0.27) |                9.88 |  9.45 |

- **It's about a hundredth of a percent worse overall,** on a loss of 431. It ships because it removes a fault at almost no cost, not because it's more accurate.
- **The last-15-seconds rule came from these results.** Spreading lengths there too cost +0.18 (+0.06 to +0.31) on 2010–23. The worst case was a leader running around to kill the final 6 seconds. The lengths were chosen on 1999–2023, and nothing was scored on 2024–25.
- **The 90% ranges were tested again after this change,** and [narrowly missed](nfl-range-recheck-v1.md) their target.
- **Still too kind to the trailing team.** Up 1 at its own 20 with 2:01 left, a leader gets only 73.6%. Teams up 1 to 3 around there won 95.3% of 64 games. Giving the leader a 45% chance of a first down that ends the game improved calibration from 2.04 to 0.17, but the change in log loss was −3.3 (−13.5 to +11.3) on 121 plays, so it can't be told apart from no gain. That's why the page gives no verdict and shows a warning from 2:15 down in a one-score game. It used to start at 2:00.

### What else was tried

**Tried and not kept,** because none clearly beat the shipped model:

| Candidate                                          | All, 2010–23           | One-score games, late  |
| -------------------------------------------------- | ---------------------- | ---------------------- |
| Recent seasons count more, half-life 16            | +0.02 (−0.12 to +0.16) |                        |
| Recent seasons count more, half-life 8             | +0.11 (−0.16 to +0.39) |                        |
| A separate endgame model, blended in half and half | −0.09 (−0.18 to +0.02) | −1.66 (−3.67 to +0.16) |
| The same, fitted on the last 12 seasons            |                        | −1.48 (−3.37 to +0.32) |
| Average with a freer lead curve and trees          |                        | −0.86 (−2.12 to +0.36) |
| Average of all three                               |                        | −1.53 (−4.08 to +0.78) |
| No trees in the last minutes                       | +0.05 (−0.02 to +0.11) | +1.16 (+0.09 to +2.29) |

Wider averaging scored the same. The endgame model came closest. It would have moved tied-game answers by 1 to 3 points without changing their direction.

**Were the two answers wrong?** Mostly not.

- **Own 10, first quarter.** 4th and 1 is a go by 1.5 points (45.0 to 43.5, tied, even teams). 4th and 2 or 3 is about even, and longer is a punt. Real games support the parts: teams convert 3rd and 1 from their own 10 to 20 72% of the time (579 plays), and first downs there win as often as the model says. Teams that punted inside their own 20 when the model preferred going won 0.9 points less than it said (−3.6 to +2.0, 707 plays). But almost nobody has gone: 13 of 530 times on 4th and 1 or 2 in a one-score game. The page now says so.
- **Tied, in range, a minute left.** Mostly a kick. With 4th and 3 at the 20 it's a kick by 7 points at 1:00. Only 4th and 1 leans go: by about 1 point inside the 20, and 5 from the 30 to 35, where the kick is harder. By 0:40 it's a kick inside the 20 and about even from the 30 to 35. The page gives no verdict in the last two minutes, only a lean and a warning. In real games from 1999 to 2023, teams that kicked won 71.7% (113 games, model 68.0%) and teams that went won 8 of 10. That's too few to settle it, and the kick may be worth more than shown.

**Not refreshed.** Coach grades and past games still use the model from before this change. Revaluing all 144,009 graded decisions moved 59 by more than 1 point and 369 by more than half a point. The best choice changed on 283, and only 3 of those moved by more than 1 point.

## Test seasons, 2024 and 2025 (second look)

"By chance" is the average calibration error a perfect model would show on the same games. The range for calibration error leans high, because noise can only add to it, and sometimes sits wholly above the result.

| Slice                      |   Rows | Games | Log loss                  | Brier                     | Calibration error, points | By chance | Predicted minus won |
| -------------------------- | -----: | ----: | ------------------------- | ------------------------- | ------------------------- | --------: | ------------------: |
| Every first down           | 31,220 |   570 | 0.4453 (0.4183 to 0.4725) | 0.1470 (0.1364 to 0.1576) | 1.1 (1.1 to 2.8)          |       1.3 |                −0.1 |
| Quarter 1                  |  7,051 |   570 | 0.5788 (0.5521 to 0.6055) | 0.1974 (0.1859 to 0.2091) | 3.0 (2.6 to 5.3)          |       2.4 |                +0.8 |
| Quarter 2                  |  8,559 |   570 | 0.5038 (0.4737 to 0.5374) | 0.1670 (0.1546 to 0.1797) | 1.9 (2.0 to 4.5)          |       2.3 |                −0.5 |
| Quarter 3                  |  7,225 |   570 | 0.4176 (0.3836 to 0.4544) | 0.1354 (0.1225 to 0.1494) | 2.2 (2.3 to 4.0)          |       2.2 |                −0.5 |
| Quarter 4                  |  8,385 |   570 | 0.2969 (0.2657 to 0.3288) | 0.0943 (0.0830 to 0.1055) | 1.0 (1.3 to 2.5)          |       1.5 |                +0.1 |
| First snap after a kickoff |  5,776 |   570 | 0.4534 (0.4259 to 0.4813) | 0.1501 (0.1390 to 0.1609) | 1.9 (2.0 to 3.6)          |       1.9 |                +0.0 |
| Before a kickoff           |  5,763 |   570 | 0.4544 (0.4271 to 0.4821) | 0.1504 (0.1394 to 0.1613) | 1.8 (2.0 to 3.6)          |       1.9 |                −0.1 |
| Before a try, last 2:00    |    155 |   142 | 0.2791 (0.2250 to 0.3364) | 0.0891 (0.0682 to 0.1115) | 7.9 (7.9 to 13.4)         |       6.6 |                +3.4 |
| After a try, last 2:00     |    155 |   142 | 0.2677 (0.2145 to 0.3302) | 0.0851 (0.0652 to 0.1077) | 7.5 (7.2 to 12.8)         |       6.7 |                −2.3 |
| Overtime starts            |     32 |    32 | 0.6560 (0.6301 to 0.6854) | 0.2237 (0.2062 to 0.2416) | 27.3 (21.8 to 40.1)       |      13.1 |                −9.8 |

- **Late tries and overtime starts are too few to judge.** Their calibration errors are above chance. Home teams won overtime about 10 points more often than predicted across 32 games. Treat extra-point answers late in games as uncertain.
- "Before a try" takes the better of the two tries at league-average rates. The real try models come later.
- **2024 and 2025 kickoff rules didn't exist in training.** Each test game is valued using where drives started in the _other_ test games, and never who won.

### Against nflfastR

The same 31,220 first downs. **`vegas_wp` very likely trained on these seasons; ours didn't.**

| Model            | Log loss |  Brier | Calibration error, points | Ours minus theirs, log loss  |
| ---------------- | -------: | -----: | ------------------------: | ---------------------------- |
| Ours             |   0.4453 | 0.1470 |                       1.1 |                              |
| Ours, first look |   0.4464 | 0.1474 |                       1.2 |                              |
| `vegas_wp`       |   0.4438 | 0.1467 |                       1.4 | +0.0015 (+0.0001 to +0.0028) |
| `wp`             |   0.4840 | 0.1635 |                       1.4 | −0.0387 (−0.0519 to −0.0244) |

`wp` doesn't know the spread, so beating it is expected. Against `vegas_wp`, ours is behind by 0.0015, 0.0008, 0.0012 and 0.0023 in quarters one to four, and by 0.0013 (0.0001 to 0.0025) on the first snap after a kickoff. In the first look the gaps were 0.0020, 0.0021, 0.0034, 0.0031 and 0.0028.

## Kickoffs: is the full spread better than the average start?

**No measurable gain.** The two differ by 0.04 points of win probability on average.

| Spread minus average (negative favors the spread) | 2022–23                               | 2024–25                               |
| ------------------------------------------------- | ------------------------------------- | ------------------------------------- |
| Log loss, all kickoffs                            | +0.0000 (−0.0000 to +0.0001)          | −0.0000 (−0.0001 to +0.0000)          |
| Log loss, last 2:00                               | **+0.0017 (+0.0006 to +0.0028)**      | −0.0005 (−0.0017 to +0.0006)          |
| Squared error against the value after the kick    | −0.0000007 (−0.0000019 to +0.0000005) | −0.0000002 (−0.0000033 to +0.0000030) |

In the last two minutes of 2022–23 the spread was worse, and the test seasons didn't repeat it. We keep the spread because it carries return touchdowns, recovered kicks and time used, and costs nothing. It isn't more accurate.

**Continuity.** With a quarter or more left, the value before a kick matches the value after it to within 0.02 points in both 2024 and 2025.

## Overtime

All 444 overtime games from 1999 to 2025. Each is valued by a fit that never saw the game. _Updated 2026-12-30 for the [refitted drives](nfl-overtime-v0.md#the-fix-2026-12-30)._ The older version gave 58.3%, 55.1% and 54.1%. The 2024–25 test tables above are from before that change and weren't rerun.

| Rule                               | Games | Receiving team wins, predicted | Actual (90% range) |
| ---------------------------------- | ----: | -----------------------------: | ------------------ |
| Any score wins                     |   214 |                          56.6% | 58.4% (53% to 64%) |
| First-drive field goal is answered |   213 |                          56.3% | 57.7% (52% to 63%) |
| Both teams get the ball            |    17 |                          54.6% | 55.9% (35% to 76%) |

Ties count as half. Overtime starts score 0.6832 in log loss, against 0.6826 before; a coin flip scores 0.6931. Today's rule rests on 17 games before 2026, so it's barely tested. Decisions during overtime have [their own note](nfl-overtime-v0.md).

## 1999 to 2005

Each season is predicted by a model that left it out.

| Seasons      | Log loss                  | Calibration error, points | By chance |
| ------------ | ------------------------- | ------------------------- | --------: |
| 1999 to 2005 | 0.4538 (0.4382 to 0.4687) | 1.1 (0.9 to 1.8)          |       0.8 |
| 1999         | 0.4663                    | 3.4 (2.3 to 5.7)          |       2.1 |
| 2000         | 0.4523                    | 2.4 (1.9 to 4.8)          |       2.1 |
| 2001         | 0.4806                    | 2.2 (2.0 to 4.5)          |       2.1 |
| 2002         | 0.4849                    | 3.0 (1.8 to 5.8)          |       2.1 |
| 2003         | 0.4363                    | 1.8 (1.7 to 3.8)          |       1.9 |
| 2004         | 0.4378                    | 2.2 (2.1 to 4.0)          |       1.9 |
| 2005         | 0.4187                    | 3.2 (2.1 to 5.4)          |       1.9 |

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
- **Overtime ignores timeouts and home field** beyond what the spread carries, and moves in 30-second steps. [It also gives a team that needs a touchdown too much near the goal line](nfl-overtime-v0.md#whats-wrong).
- **Defensive returns of a try** for two points aren't modeled.
- **Kickoffs after a safety** pool every season, about 16 a year.
- **A trailing team with the ball and under 10 seconds left gets too much.** Down 1 to 3 with 50 or more yards to go and no timeouts, it's given 7.2%. In 2010–23 such teams won 2.0% of 49.
- **A leader facing three timeouts with 48 to 60 seconds left** [is probably still undervalued](#running-out-the-clock).
- **One second can still move an answer by up to 4.9 points** at 2:00, and by more in the last 16 seconds. [Why](#real-play-lengths-2026-12-30).
- Kneeling out a lead counts as a certain win. One team in 2022 scored instead of kneeling and lost.

## Run it

From `pipelines/`, with the raw files in place:

| Command                                                                         | What it does                                                                       |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `uv run python -m nfl.wp.search recipe`                                         | nfl4th's recipe and the head start. Other candidates by name                       |
| `uv run python -m nfl.wp.search run-out "run-out+first-down" --against=shipped` | The clock rule                                                                     |
| `uv run python -m nfl.wp.evaluate tune`                                         | Every slice on 2022–23                                                             |
| `uv run python -m nfl.wp.evaluate test`                                         | The 2024–25 scores. Used twice, before the clock rule: don't choose settings on it |
| `uv run python -m nfl.wp.ship`                                                  | Refits on 1999–2025 and writes `data/nfl/win-probability.json`                     |
