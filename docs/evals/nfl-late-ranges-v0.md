# Can Fourth Down call late close games clear or close?

**Status:** Rules set and test run 2026-12-30. Nothing in the app has changed. [The final test](nfl-late-final-v0.md) replaces this verdict.

The app gives no verdict in the last 2:15 of one-score games, because the win model is weakest there and its ranges don't cover its mistakes. [The endgame mix](nfl-endgame-v0.md) plays the ending out snap by snap. This tests whether ranges built on it can be trusted.

## Answer

**For two kinds of spot out of four, yes.** With the endgame mixed in, ranges hold for teams down 4 to 8 and for tries, with 2:00 or less left. Tied or leading teams miss by half a point. Teams down 1 to 3 miss clearly, on only 20 spots.

| With the mix            | Spots | Gap ranges held          | Chance ranges held       | Clear calls right | Labels? |
| ----------------------- | ----: | ------------------------ | ------------------------ | ----------------: | ------- |
| **Down 4 to 8**         |    35 | 93.9% (88.2 to 98.2)     | 93.4% (89.4 to 96.7)     |              100% | **Yes** |
| **Tries**               |    40 | 94.4% (88.4 to 99.4)     | 93.0% (87.5 to 97.2)     |              100% | **Yes** |
| Tied or ahead           |    65 | **87.5%** (81.2 to 93.1) | 92.5% (89.0 to 95.5)     |             98.9% | No      |
| Down 1 to 3             |    20 | **83.1%** (70.0 to 94.4) | **83.9%** (76.7 to 90.8) |             99.2% | No      |
| 2:15 to 2:01, any score |     9 | **81.9%** (61.1 to 100)  | 90.5% (81.9 to 97.2)     |             96.2% | No      |

Each kind is scored over the full 2:15. The last row takes the nine earliest of those spots on their own, and they fail, so any labels would start at 2:00. Brackets are 90% ranges. The bar is 88% for both kinds of range. Down 4 to 8 and tries also pass in the sharper world.

**The mix is better than the current model at this,** each with its own margins:

| All 160 spots                 | Current |   Mix |
| ----------------------------- | ------: | ----: |
| Typical miss, points          |     2.7 |   2.1 |
| Average length of a gap range |    13.2 |   9.5 |
| Calls that come out clear     |     36% |   48% |
| Clear calls that are right    |    100% | 99.5% |
| Gap ranges held               |   89.7% | 90.1% |
| Chance ranges held            |   93.1% | 91.7% |

- **When it's wrong on a clear call, it costs little:** 1.3 points at most here, and 4.6 in the sharper world.
- **The current model would also pass for tied or leading teams** (89.6% and 93.2%), with ranges 4 points longer and only 25% of calls clear. That wasn't the question set beforehand, so it earns no labels.
- **If teams convert 3.1 points more often than the models say,** gap ranges for teams down 4 to 8 fall to 85.0%. Every clear call there is still right.
- **One margin for every kind of spot is part of the problem.** It's too wide for tries and too narrow for teams down 1 to 3.

## One change to the mix

It used to start at full strength at 2:00, which made answers jump by up to 6 points there. Now it comes in from nothing at 2:00 to half at 1:30. The jump falls to 0.1 at most, and all 2,016 settled spots are still right. On the 1,878 real fourth downs from [the earlier test](nfl-endgame-v0.md), it does about the same as before: log loss changes by −0.46 (90% range −2.17 to +1.51) against the current model, still no clear gain. Its calibration error falls from 3.68 to 3.18.

## The pilot, already seen

Before these rules, both models were compared with known odds on 160 simulated late fourth downs. The current model was typically off by 3.8 points, and the mix by 2.5. That's why this test is worth running. This test uses a new sample, though some spots may repeat.

## How it works

It's the [range test](nfl-range-coverage-v0.md) again, on late spots only: 240 fourth downs and 80 tries from real games, 2010 to 2023, with 2:15 or less left and within 8 points. Their true odds come from playing each choice out 60,000 times. Twelve simulated histories of 27 seasons are each fitted 40 times, the way the app's refits are.

**The simulator doesn't record single plays,** so the endgame's play rates come from real games. Each history gets rates from its own resampled set of them, and its refits differ by as much as other resampled sets do.

**Two versions of the truth.** Simulated teams keep too many timeouts late. So every spot is also played out in a sharper world, where teams that are tied or behind use them most of the time.

Each range gets a margin for model error. One for gaps and one for chances are set on half the spots in four of the histories, so that 90% hold there. Everything below is measured on the other half, in the other eight histories.

## The rules

Spots are judged in four kinds: tied or ahead, down 1 to 3, down 4 to 8, and tries. A kind gets its clear and close labels back only if:

1. **Gap ranges** hold the truth at least 88% of the time.
2. **Chance ranges** do too.
3. **In the sharper world,** neither is clearly below 88%: the top of its own 90% range has to reach 88%.
4. **Clear calls are right** at least 95% of the time.

From 2:15 to 2:01 the mix has no say, so those spots are also judged on their own. They keep the warning unless rules 1 and 2 hold there too.

If no kind passes, the app keeps its warning and the result is published anyway. The current model is put through the same steps with its own margins, for comparison.

**Changed before anything was scored:** separate histories for setting and checking, the 2:15 to 2:01 group, and one more report that isn't a rule: what happens if teams convert fourth downs 3.1 points more often than the models say, as in 2024 and 2025.

**Limits known in advance:**

- The endgame learned its play rates from real games, not from the simulated ones it's tested in. Resampling those games stands in for its fitting error, but isn't the same as refitting it from scratch.
- The endgame assumes both teams choose well on every snap. Simulated teams follow the league's usual habits, so some misses come from that difference. Simulated teams have 1.85 timeouts left in the last two minutes, against 1.2 in real games.
- The simulator is built from the shipped models and shares the endgame's kickoff and kicking rates. So this can show the method works, not that real endings match it.

## What's next

- **One more test, with a margin for each kind of spot,** on new spots and new simulated histories, and with many more for teams down 1 to 3. Its rules would be set first. If a kind misses again, it keeps the warning for good.
- **The app can't use the mix yet.** The browser needs a much smaller form of the endgame's table, for the main fit and all 50 refits.

## Run it

```bash
uv run python -m nfl.late_ranges truth
uv run python -m nfl.late_ranges tables
uv run python -m nfl.late_ranges run 12   # about an hour
uv run python -m nfl.late_ranges report
```
