# Does Gamecall agree with nfl4th?

[`nfl4th`](https://github.com/nflverse/nfl4th), by Ben Baldwin and Sebastian Carl, is the best-known open fourth-down model. It publishes its answer for every fourth down. This compares its best option with ours on 2022 and 2023. Code: `pipelines/nfl/agree.py`. First run 2026-12-30. Run again 2027-01-01 with the app's current labels and its model for the last two minutes, which changed little.

## Answer

**On calls we label clear, nfl4th has the same best option 99.4% of the time.** The target was 90%. All 25 disagreements are small: going by nfl4th's numbers, our pick costs 0.9 points of win probability at most.

**This is a second opinion, not proof.** Both models learned from much the same plays, including these two seasons, so they can share mistakes. Nothing was tuned to raise the agreement.

## Results

Every regulation fourth down that both models value: 8,256. Ranges are 90%, from resampling games.

| Our label                                           | Fourth downs | Same best option      | Average cost when they differ | Highest cost |
| --------------------------------------------------- | -----------: | --------------------- | ----------------------------: | -----------: |
| **Clear**                                           |    **3,964** | **99.4% (99.1–99.6)** |                       **0.4** |      **0.9** |
| Close                                               |        4,105 | 77.7% (76.6–78.9)     |                           0.5 |          4.4 |
| No label (most of the last 2:15 of one-score games) |          187 | 96.3% (94.1–98.4)     |                           1.3 |          4.3 |
| All                                                 |        8,256 | 88.5% (87.9–89.2)     |                           0.5 |          4.4 |

Cost is what our pick gives up, in points of win probability, if nfl4th is right.

| Our clear call    | Fourth downs | Same best option |
| ----------------- | -----------: | ---------------: |
| Go for it         |        1,600 |            99.5% |
| Kick a field goal |          838 |            98.7% |
| Punt              |        1,526 |            99.6% |

- **The label does its job.** Where the two models disagree, we've nearly always said "close" already.
- **The two aren't copies.** On a typical play, their edge for going over the best kick differs by 0.5 points.
- **Both like going far more than coaches do.** Going is the best option on 45% of these plays for us and 44% for nfl4th. Coaches went on 20%.
- **It says little about close games late.** Only 103 clear calls came in the last 5:00 of one-score games: 28 with more than 2:15 left and 75 in the last 1:30. All 103 match.

## The 25 clear disagreements

| Kind of spot                                                      | Plays | Ours       | nfl4th     | Highest cost |
| ----------------------------------------------------------------- | ----: | ---------- | ---------- | -----------: |
| In or near field goal range, 3 to 8 yards to go                   |    10 | Field goal | Go         |          0.9 |
| Behind by 4 to 13 in the third quarter, 5 to 13 yards to go       |     7 | Go         | Punt       |          0.6 |
| Big underdog with a 7% chance to win or less, 9 to 17 yards to go |     4 | Punt       | Go         |          0.8 |
| Last 15 seconds of the first half, near midfield                  |     2 | Punt       | Go         |          0.4 |
| 4th and 23 at the 40, up 4                                        |     1 | Field goal | Punt       |          0.6 |
| 4th and 1 at the 39, down 10                                      |     1 | Go         | Field goal |          0.1 |

Read one by one:

- **None looks like a mistake on either side.** These are spots where two options are nearly equal.
- **18 of the 25 only just made "clear".** The low end of our range was under 0.3 points.
- **nfl4th was sure in only three.** Its own refits agreed with each other at least 90% of the time on those:
  - Chicago, up 14 with 4th and 4 at the 18 (2023, week 5).
  - The Giants, down 3 as 16.5-point underdogs, 4th and 9 at their own 26 (2022, week 18). We give them a 5% chance either way.
  - The Giants again, up 4, 4th and 23 at the 40 (2022, week 10). We picked a 58-yard field goal and nfl4th a punt.

## One steady difference

**With 11 or more yards to go, we rate going for it higher than nfl4th does,** by about 1.1 points relative to the best kick in games still in doubt. An [earlier look at 2024 and 2025](nfl-fourth-down-outcomes-v0.md#against-nfl4th) leaned the same way. The widest case is Kansas City, down 8, on 4th and 16 near midfield (2022, week 9): we had going level with punting, and nfl4th had it 4 points worse. We label that one close.

We checked our conversion rates against every real attempt from 2010 to 2023:

| Yards to go | Attempts | Our model | Actual | Difference (90% range) |
| ----------- | -------: | --------: | -----: | ---------------------- |
| 11 to 15    |      407 |     28.2% |  26.0% | −2.2 (−5.7 to +1.4)    |
| 16 or more  |      311 |     16.2% |  16.4% | +0.2 (−2.9 to +3.5)    |

No clear error there, so the difference may come from what happens after the play. The model was fitted on these attempts, and teams pick their spots, so this isn't a strong test.

## How it was done

- **Files:** `pre_computed_go_boost_2022.rds` and `_2023.rds` from nfl4th's public `nfl4th_infrastructure` release, downloaded 2026-12-29. They stay out of git.
- **Ours:** the shipped model and its 50 refits, with the [corrected ranges](nfl-range-coverage-v0.md). Each uses its own version of the [last-two-minutes model](nfl-late-final-v0.md). Each play uses its own season's kickoff rules. On 40 random plays, all under 2025 rules, the app's engine gave the same labels as this Python code.
- **Left out:** 49 plays that nfl4th doesn't value, all in the last 15 seconds of a game. We label 25 of them clear.
- **2024 and 2025 weren't used here,** and 2026 stays sealed.
