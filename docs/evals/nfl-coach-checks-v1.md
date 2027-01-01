# What do the coach scores measure?

Four questions a skeptical reader would ask about the [coach grades](nfl-coach-grades-v0.md). The fourth one led to a change: calls with no verdict no longer count. Code: `pipelines/nfl/coaches/checks.py`. All numbers: [`nfl-coach-checks.json`](nfl-coach-checks.json). Run 2027-01-01. Anything that uses results stops at 2023.

## Answer

- **A high score mostly means going for it more than usual.** Take that out, and what's left barely repeats from one season to the next: 0.10, against 0.29.
- **The order survives if going is worth a bit less than the model says,** up to about a point. At 2 points less it doesn't.
- **Picked spots do flatter going, most of all on 4th and 1.** Teams that go where the league rarely does convert more often than the model expects. An average team shouldn't expect their results.
- **Calls the app won't label no longer count.** Overtime fourth downs and most of the last 2:15 of close games are 3% of calls and 16% of the spread in scores.

## Is a high score just going for it more?

Mostly. "Going more" is how often a coach went, less how often the league would have in the same spots that season.

| Fourth downs, 869 coach seasons                       | Correlation (90% range) |
| ----------------------------------------------------- | ----------------------- |
| A season's score and going more                       | 0.68                    |
| Going more, one season to the next                    | 0.41 (0.33 to 0.47)     |
| The score, one season to the next                     | 0.29 (0.21 to 0.36)     |
| The score with going more taken out, season to season | 0.10 (0.03 to 0.18)     |

That isn't a flaw by itself. If the model is right that teams kick too much, going more **is** the better decision. But it means the ranks rest on that one claim, and [real games confirm only part of it](nfl-coach-grades-v0.md#is-going-for-it-overrated).

This was noticed while exploring, so it had no pass mark.

## Does the order survive if going is worth less?

The published check cuts every edge for going in half. That mostly rescales the scores, so it's a gentle test. This one takes a fixed amount off going on every fourth down. The two amounts judged are the gaps real games showed: 0.5 points on all plays and 1.1 on clear calls. The limits are the ones already in use: a rank correlation of at least 0.8, and at least 7 of the top 10 kept.

| Points taken off going | Rank correlation | Top 10 kept | Within the limits |
| ---------------------- | ---------------: | ----------: | ----------------- |
| 0.25                   |             1.00 |          10 | Yes               |
| **0.5 (judged)**       |             0.98 |           9 | Yes               |
| **1.1 (judged)**       |             0.85 |           8 | Yes, only just    |
| 2.0                    |             0.43 |           5 | **No**            |

Kliff Kingsbury, Jack Del Rio and Bill Parcells, the top three as published, stay the top three up to 1.1 points, though the first two swap.

## Do picked spots flatter going for it?

The [methodology](../nfl/methodology.md#8-selection-bias-in-go-for-it-attempts) promised one check, and it had never been run. We ran it and added a second. Every attempt is judged by models that never saw its game. Desperate situations and fakes are left out.

**As teams went more, did conversions fall?** No. In seven kinds of spot where going was rare before 2018, teams went from 11% to 31% of the time. Conversions against the model moved by +1.3 points (−2.6 to +5.0). Hidden selection should have pushed that down. The range is wide, so a small effect could be missed.

**Do attempts nobody else would make convert more?** Yes.

| How often the league goes there | Attempts | Converted more (+) or less (−) than expected, in points |
| ------------------------------- | -------: | ------------------------------------------------------- |
| Under 10%                       |      549 | +1.8 (−1.3 to +5.1)                                     |
| 10% to 20%                      |      612 | +2.3 (−1.0 to +5.7)                                     |
| 20% to 40%                      |    1,198 | +1.0 (−1.3 to +3.3)                                     |
| 40% to 60%                      |    1,381 | +0.4 (−1.8 to +2.4)                                     |
| 60% or more                     |    4,259 | −1.5 (−2.6 to −0.2)                                     |

Under 20% against the rest, the difference is **+2.8 points (0.3 to 5.2)**. By distance:

| Yards to go | Rare attempts | Difference (90% range)    |
| ----------- | ------------: | ------------------------- |
| **1**       |           213 | **+11.4 (+6.1 to +16.0)** |
| 2 or 3      |           306 | −2.5 (−7.5 to +2.9)       |
| 4 to 6      |           316 | +1.4 (−4.2 to +6.8)       |
| 7 or more   |           326 | +4.6 (−0.8 to +9.9)       |

The likely reason is that "4th and 1" covers anything from an inch to a yard and a half, and coaches who go in an unusual spot are looking at the inch. **The split by distance came after seeing the main result,** so treat it as a lead, not a finding.

**What it means for a reader:**

- **Don't expect their results.** Raw conversion rates from unusual spots, including the similar plays shown in the app, run high for a team that would normally kick.
- **For the model's advice the effect looks small.** Its rate sits below what those teams managed, probably because most of its training is third downs. Converting instead of failing is worth about 11 points on average, so 2.8 points of conversion is about 0.3 points of win probability.
- **On 4th and 1 deep in your own end,** ask how long the yard really is.

## What leaving out no-verdict calls changed

The app gives no verdict on fourth downs in overtime, or on most calls in the last 2:15 of a one-score game, because that's where the model is weakest. The coach scores used to count those calls in full. This check recommended leaving them out, and since 2026-12-30 they are. The last overtime calls that still counted went on 2027-01-01.

| Without them                         | Result                                                     |
| ------------------------------------ | ---------------------------------------------------------- |
| Calls dropped                        | 4,101 of 144,009 (3%), holding 16% of the spread in scores |
| Rank correlation, top 10 kept        | 0.94, 10 of 10: within the limits                          |
| Typical move, average, largest       | 6 places, 10, 70                                           |
| Bill Belichick                       | 101st to 81st                                              |
| One season to the next, all calls    | 0.28 (0.19 to 0.35) to 0.29 (0.21 to 0.36)                 |
| One season to the next, fourth downs | 0.28 (0.20 to 0.35) to 0.29 (0.21 to 0.36)                 |

The scores now rest only on calls the app would stand behind. They repeat slightly better, but the ranges overlap, so that isn't the reason to do it.

## What held up

- **The 26 coaches called clearly above or below average.** Testing 162 coaches invites false alarms, but scores are shrunk first. Given the published ranges, fewer than one of the 26 should be on the wrong side.
- **Skill lasts.** Scores stay correlated at 0.22 to 0.31 up to seven seasons apart, so averaging a career is reasonable. Only coaches who kept their job can be checked that far.

## How it was done

The rules for the second and third questions were written into the script before it ran. **They weren't committed first:** a style check blocked the commit and the script ran anyway. Nothing in the rules changed afterward.

Run it again after `nfl.coaches value`: `uv run python -m nfl.coaches.checks`, under a minute.
