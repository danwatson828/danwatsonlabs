# Do Gamecall's ranges hold up?

A 90% range should contain the truth nine times in ten. On real games nobody knows the true chance of winning, so we built simulated seasons where we do. Code: `pipelines/nfl/simulate.py` and `ranges.py`. Method: [methodology](../nfl/methodology.md), section 4. Target: at least 88% ([PRD](../prd/nfl-decisions.md#success-measures)). Run 2026-12-29. Numbers: [nfl-range-coverage.json](nfl-range-coverage.json).

> **There's a newer result.** On new situations and simulated seasons, after the late-game rules changed, the ranges [narrowly missed](nfl-range-recheck-v1.md): 88.3% for gaps and 87.4% for chances of winning, against a target of 88%.

## Answer

**The ranges we shipped were much too narrow. With a correction, they pass overall.** On situations the correction never saw:

| 90% ranges that held the truth               | Before | After | 90% range for "after" |
| -------------------------------------------- | -----: | ----: | --------------------- |
| Every gap between a call's options, together |    48% |   90% | 87% to 92%            |
| Each option's chance of winning              |    59% |   90% | 88% to 92%            |

**Not every part passes on its own:**

| After the correction                | Situations | Gaps held | Chances held |
| ----------------------------------- | ---------: | --------: | -----------: |
| First three quarters                |        100 |       90% |          92% |
| Fourth quarter, except the next row |         60 |   **87%** |      **85%** |
| Last five minutes, score within 8   |         40 |       93% |          92% |
| Fourth downs                        |        150 |   **87%** |          90% |
| After a touchdown                   |         50 |       97% |          90% |

With this few situations, the bold ones could be at target or several points under it. We left them alone: adjusting the correction to these results would use up the check.

## What it does to the labels

| On the same situations               | Before | After |
| ------------------------------------ | -----: | ----: |
| Calls labeled clear                  |    54% |   35% |
| Clear calls that were truly the best |    94% |  100% |
| Close calls that named the true best |   100% |  100% |

- **"Clear" now means it.** Before, a clear call could cost up to 5.0 points.
- **Nearly half of fourth downs come out clear (46.5%).** One published study could call 48% with confidence ([Brill, Yurko and Wyner](https://arxiv.org/abs/2311.03490)).
- **No call after a touchdown came out clear.** The choice is usually worth under a point.
- **Late one-score games are clear only 21% of the time.** Gap ranges there average 12 points long, against 2 in the first three quarters.

100% is on 200 situations, each fitted 12 times. It isn't a promise that a clear call is never wrong.

## Why the ranges were too narrow

**The model makes the same mistakes every time it's fitted.** Refitting on reshuffled games shows how much answers move with the luck of the sample, and it shows that well: answers moved 0.97 points between refits and 0.94 between whole simulated histories. It can't show a mistake that every refit makes. Those are typically about 2 points, and reached 17.

**The worst are late in one-score games.** The largest between two options: down 2 at the opponent's 24 with 54 seconds left, kicking is worth 65 points more than punting. The model says 48.

**Real games confirm only some of this.** Here is the engine as the app runs it. Real games are from 2010 to 2023, each scored by a model fitted on earlier seasons:

| Team with the ball | Time left      | Off by, simulated | Off by, real games (90% range) |
| ------------------ | -------------- | ----------------: | -----------------------------: |
| Down 6             | 2 to 5 minutes |              −8.3 |           −6.7 (−13.0 to −0.5) |
| Down 6             | 30 to 120 sec  |              −9.4 |           −3.9 (−11.5 to +3.1) |
| Down 5             | 2 to 5 minutes |              −6.3 |           −2.4 (−10.1 to +4.6) |
| Down 1             | 2 to 5 minutes |              +5.1 |            −2.8 (−9.7 to +4.6) |
| Up 1               | 30 to 120 sec  |              −6.5 |           +0.3 (−9.5 to +13.3) |

Below zero means the model says too little. Only the first row is clear in real games. An earlier version of this note showed up 1 as 12 points too low in real games. That was measured before the engine's rule for running out the clock, which fixes it.

**We tried to fix the model itself.** It worked in simulation but didn't show a gain on real games, so the model that ships is unchanged: [late scores](nfl-late-scores-v0.md).

## The correction

Keep the refit range and add a margin to each end, in points:

margin × 2√(p × (1 − p)), where p is the chance of winning

It's full size in an even game and shrinks as the game is decided. For a gap, p is the option closest to even.

| Situation                           | Margin for a gap | Margin for a chance of winning |
| ----------------------------------- | ---------------: | -----------------------------: |
| First three quarters                |              0.5 |                            1.3 |
| Fourth quarter, except the next row |              1.2 |                            1.5 |
| Last five minutes, score within 8   |              6.7 |                            5.9 |

**How it was chosen.** Even-numbered situations set it. Odd-numbered ones checked it, once. We compared:

- **Stretching the range,** which is what the smaller resamples in our first plan would do. It needed ranges about 2 times longer early and 5.6 times late, and they came out longer than with a margin.
- **One margin for every situation.** It passed on average by being too wide early, and held only 38% to 49% late.
- **Splitting by time and score,** in five ways. The three groups above were the simplest that held in each group.
- **Five shapes** for how the margin shrinks. This one was among the shortest for both kinds of range.

## How the test works

1. **Build a league.** The simulator plays whole games one play at a time, from chances we set, on the real schedule from 1999 to 2025. Plays, kicks, the clock, timeouts and overtime follow that season's rules.
2. **Fit the models on it,** with the same code as the real ones. Then refit 39 times on resampled games. Do that for 12 separate histories.
3. **Take 400 real situations** from 2018 to 2023, within two scores: 300 fourth downs and 100 touchdowns, half of them from the fourth quarter.
4. **Play each option out 200,000 times** to get its true chance of winning, within about 0.1 points.
5. **Count** how often the ranges hold the truth.

With 39 refits, the 2nd and 38th in order bound a 90% range exactly. The usual percentile formula on 50 refits gives only about 87% even with nothing else wrong, so the app now counts by order as well.

## How real is the simulator?

Close where it matters here: how drives end, how often a lead holds up by score and time, and how much the point spread is worth. It differs from the NFL in a few ways:

|                                       | Simulated |  Real |
| ------------------------------------- | --------: | ----: |
| Drives ending in a touchdown          |     34.9% | 30.4% |
| Timeouts left in the last two minutes |      1.85 |   1.2 |
| Tied games                            |      0.7% |  0.2% |

## Limits

- **It's a test of the method, not of the NFL.** If the real model's mistakes are bigger than the simulated one's, the ranges are still too narrow.
- **Half the situations are from the fourth quarter,** far more than in real games. The averages above aren't weighted to a real season.
- **Not tested here:** kickoffs, runs and passes, and leads over 14 points. The app widens those ranges too, but gives them no label where the choice itself wasn't tested. Overtime had [its own test](nfl-overtime-v0.md) and passed only once the next score wins.
- **Mistakes the simulator shares with the model** can't show up: injuries, weather, or a coach who knows something we don't.
