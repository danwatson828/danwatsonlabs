# Can Fourth Down call late close games clear or close?

**Status:** Rules set 2026-12-30, before any range was scored. No results yet.

The app gives no verdict in the last 2:15 of one-score games, because the win model is weakest there and its ranges don't cover its mistakes. [The endgame mix](nfl-endgame-v0.md) plays the ending out snap by snap. This tests whether ranges built on it can be trusted.

## One change to the mix

It used to start at full strength at 2:00, which made answers jump by up to 6 points there. Now it comes in from nothing at 2:00 to half at 1:30. The jump falls to 0.1 at most, and all 2,016 settled spots are still right.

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
