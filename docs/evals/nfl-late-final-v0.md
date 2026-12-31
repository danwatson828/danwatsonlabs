# Late close games, the final test: which calls can be labeled?

**Status:** Rules set 2026-12-30, before any of these spots or histories was scored. No results yet.

[The first test](nfl-late-ranges-v0.md) used one margin for every kind of late spot. Tries and teams down 4 to 8 passed. Tied or leading teams missed by half a point, and teams down 1 to 3 missed clearly, on only 20 spots. The one margin was too wide for some kinds and too narrow for others. This test gives each kind its own.

## What's new

- **New spots:** 200 real ones of each kind, 2010 to 2023, 2:00 or less left, within 8 points. None was in the first test. The first test scored 20 to 65 of each kind; this one scores 100.
- **New histories:** 16 simulated ones, each fitted 40 times. Six set the margins and ten check them.
- **New endgame tables** for each history's main fit, from 16 new resampled sets of games. The refits reuse the first test's tables.
- **A margin for each kind,** for gaps and for chances. They're set so 90% hold on half the spots in the six histories, and scored on the other half in the other ten.

Everything else is the same as the first test, including the mix, the two versions of the truth and the limits listed there.

## The rules

This test decides all four kinds, including the two that passed before. A kind gets its clear and close labels only if:

1. **Gap ranges** hold the truth at least 88% of the time.
2. **Chance ranges** do too.
3. **In the sharper world,** where teams use their timeouts better, neither is clearly below 88%: the top of its own 90% range has to reach 88%.
4. **Clear calls are right** at least 95% of the time.

**The first 30 seconds are also judged on their own.** From 2:00 to 1:31 the mix is still coming in. If those spots, all kinds together, fail any rule, labels start at 1:30 instead of 2:00.

**From 2:15 to 2:01 the warning stays.** Those spots failed the first test and the mix has no say there.

**There's no third try.** A kind that fails keeps its warning, and the result is published either way. That holds until the model itself changes or new seasons are added.

Reported, but not rules: the current model put through the same steps, and what happens if teams convert fourth downs 3.1 points more often than the models say.

## Known in advance

- **A kind can fail by bad luck.** With 100 spots, a method that truly holds 90% can still land just under 88%.
- **These spots are from the same seasons** the first test, and many earlier model changes, used. The simulated histories are new, but the simulator isn't.
- **Passing shows the method works in the simulator,** not that real endings match it.

## Run it

```bash
uv run python -m nfl.late_ranges tables   # if they aren't there yet
uv run python -m nfl.late_final truth
uv run python -m nfl.late_final tables
uv run python -m nfl.late_final run
uv run python -m nfl.late_final report
```
