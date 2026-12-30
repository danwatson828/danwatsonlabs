# Do Fourth Down's ranges still hold up? A second test

The app's 90% ranges passed [their first test](nfl-range-coverage-v0.md) at 90%. Then the late-game rules changed, and that test had checked them on the same simulated seasons their margins were set on. So we ran it again on situations and simulated seasons that nothing was set on. Code: `pipelines/nfl/ranges_again.py`. Target: at least 88% ([PRD](../prd/nfl-decisions.md#success-measures)). Run 2026-12-30. Numbers: [nfl-range-recheck.json](nfl-range-recheck.json).

## Answer

**They narrowly miss.** Both rows had to reach 88%:

| 90% ranges that held the truth               | First test | Second test | 90% range for the second |        |
| -------------------------------------------- | ---------: | ----------: | ------------------------ | ------ |
| Every gap between a call's options, together |        90% |       88.3% | 86.0% to 90.6%           | Met    |
| Each option's chance of winning              |        90% |   **87.4%** | 84.5% to 89.9%           | Missed |

- **"Clear" still holds up.** Of 1,260 clear calls, 99.3% were truly the best option. The worst cost 2.6 points.
- **A wrong conversion rate does more harm.** If teams convert as far above our model as they did in 2024 and 2025, ranges for the gap on fourth downs hold 82% of the time, and 97.8% of clear calls are right.
- **The margins haven't changed.** We said before the run that we wouldn't tune them to this result.

## By part of the game

| Situations                                 | Count | Gaps held (90% range)    | Chances held (90% range) | Calls that are clear | Right when clear |
| ------------------------------------------ | ----: | ------------------------ | ------------------------ | -------------------: | ---------------: |
| All                                        |   400 | 88.3% (86.0 to 90.6)     | **87.4%** (84.5 to 89.9) |                  39% |            99.3% |
| First three quarters                       |   200 | 88.9% (85.9 to 92.0)     | **85.0%** (80.9 to 89.3) |                  47% |            98.9% |
| Fourth quarter, except the next row        |   137 | **85.9%** (81.4 to 90.2) | **87.6%** (83.5 to 91.3) |                  34% |            99.7% |
| Last five minutes, score within 8          |    63 | 91.9% (86.5 to 96.2)     | 94.6% (91.3 to 97.2)     |                  25% |             100% |
| Fourth downs                               |   300 | **87.8%** (85.1 to 90.2) | **87.3%** (84.3 to 90.0) |                  52% |            99.3% |
| After a touchdown                          |   100 | 89.9% (85.0 to 94.2)     | **87.8%** (83.5 to 91.6) |                   1% |       100% of 10 |
| Where the app gives a clear or close label |   358 | 88.4% (85.8 to 90.7)     | **86.8%** (83.6 to 89.7) |                  40% |            99.2% |

Bold is under 88%. Half the situations come from the fourth quarter. Weighted the way fourth downs come up in a season, gaps held 87.5%.

**We can't say why it fell from 90%.** The situations, the simulated seasons and the late-game rules all changed at once, and the first test's own range reached down to 87% for gaps.

## If the conversion rate is wrong

Simulated teams convert the way our model expects, so the main test can't show what a wrong rate does. We moved the truth by the miss seen in 2024 and 2025, 3.1 points, and counted again. Fourth downs only. This had no pass mark.

| Teams convert         | Gaps held (90% range) | Chances held | Right when clear | Worst cost of a clear call |
| --------------------- | --------------------- | -----------: | ---------------: | -------------------------: |
| As the model expects  | 87.8% (85.1 to 90.2)  |        87.3% |            99.3% |                 2.6 points |
| 3.1 points more often | 82.4% (79.3 to 85.4)  |        86.1% |            97.8% |                 2.4 points |
| 3.1 points less often | 84.7% (81.8 to 87.4)  |        87.4% |            98.2% |                 2.8 points |

It's worst in the first three quarters, at 77% when teams convert more, because the margin there is smallest. Converting instead of failing was worth 15.9 points on average, so 3.1 points of conversion rate moves the value of going by about half a point.

## Do the labels depend on which refits we drew?

**Hardly.** The app uses 50 refits. With another 50, the clear or close label changed on 3.4% of 1,500 real fourth downs. The pass mark, set in advance, was under 5%. The clear share was 48.5% with one set and 48.4% with the other.

## Which models this covers

These two files, as they were on `main` when the test ran on 2026-12-30 (SHA-256). `win-probability.json` has changed since, in its overtime part only:

| File                   | Hash                                                               |
| ---------------------- | ------------------------------------------------------------------ |
| `win-probability.json` | `75fdc0dd69302ebb97b722cc6bb700c2ddeecca50adcc6f6f0b0222210a7f52e` |
| `fourth-down.json`     | `7e02e9f7a590f6a8db6212635a5531404bde294f3fe6ee7627bda49beb135e78` |

**A refit of the overtime model alone doesn't need this test again.** Overtime reaches these answers only as the value of a tie after four quarters. We made the favorite's edge in overtime half as big again. No chance or gap moved by more than 0.02 points, and no best option changed. This check was added after the test. Then the overtime model really was [refitted](nfl-overtime-v0.md#the-fix-2026-12-30): the 400 answers here moved by at most 0.003 points, and no best option changed. Answers can move more in the last seconds of a tied or three-point game, by up to about a point, where the app gives no label. The overtime model is the `drives` part of `win-probability.json`, so refitting it changes that file's hash and not this result. A refit of anything else in the two files does need a new test, and `pipelines/tests/test_nfl_ranges_again.py` fails until then.

## How it was done

1. **The rules came first.** The pass marks were committed in `4cb67c7b` before the first run.
2. **400 new real situations** from 2018 to 2023, drawn like the first test's but leaving out its plays: 300 fourth downs and 100 touchdowns.
3. **Each option played out 200,000 times** in the simulator to get its true chance of winning.
4. **8 new simulated histories,** each fitted once and refitted 39 times on resampled games.
5. **Counted** with the app's own margins and labels. The ranges in the tables come from resampling situations and histories.

No 2026 game was used.

## What we'd do next

- **Set a new margin on a fresh set of situations,** then check it on another. Using these would spend the check. It would make fewer calls clear.
- **Let the margin allow for a wrong conversion rate,** mostly in the first three quarters, where it hurts most.

Both change what the app says, so they're a separate decision.

## Limits

- **It tests the method, not the NFL.** If the real model makes bigger mistakes than the simulated one, the ranges are still too narrow.
- **It's a near miss.** The true rate could be on either side of 88%.
- **Not covered:** kickoffs, runs and passes, leads over 14 points, and overtime, which had [its own test](nfl-overtime-v0.md) and passed only once the next score wins.
