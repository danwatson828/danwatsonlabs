# Late close games, the final test: which calls can be labeled?

**Status:** Rules set and test run 2026-12-30. Nothing in the app has changed yet.

## Answer

**With 1:30 or less left, tied or leading teams and teams down 1 to 3 get their labels back.** Teams down 4 to 8 and tries fail, so they keep the warning. So does everything from 2:15 to 1:31.

| With the mix      | Gap ranges held          | Chance ranges held       | Clear calls right | Result   |
| ----------------- | ------------------------ | ------------------------ | ----------------: | -------- |
| **Tied or ahead** | 90.2% (85.6 to 94.4)     | 91.0% (88.4 to 93.6)     |              100% | **Pass** |
| **Down 1 to 3**   | 93.9% (90.5 to 96.8)     | 89.7% (86.8 to 92.4)     |              100% | **Pass** |
| Down 4 to 8       | **85.4%** (80.4 to 90.4) | **85.4%** (81.8 to 88.8) |              100% | Fail     |
| Tries             | **85.5%** (79.7 to 90.8) | 88.8% (84.7 to 92.7)     |              100% | Fail     |
| 2:00 to 1:31, all | **86.5%** (81.8 to 91.0) | 88.2% (84.9 to 91.0)     |              100% | Fail     |

Brackets are 90% ranges and the bar is 88%. Every row also clears the sharper world.

## Read this with care

- **It's the reverse of the first test.** The two kinds that passed there fail here, and the two that failed there pass. The main reason is the margins: down 4 to 8 went from 4.6 points for gaps to 3.0, and down 1 to 3 from 4.6 to 5.7. But no kind that passed has passed twice, and near the bar some of this is luck.
- **The failures are about how long the ranges are, not about the calls.** Every clear call was right in all four kinds, 51% of all calls.
- **Tied or leading teams are borderline where their labels will show.** They pass as a kind, which is the rule. Looking only at 1:30 or less, their gap ranges hold 87.9% on 58 spots, a hair under the bar. Teams down 1 to 3 hold 95.1% there. This split was added after scoring and isn't a rule.
- **If teams convert more often than the models say,** the passing kinds still hold (91.6% and 90.1% for gaps). Down 4 to 8 falls to 75.4%, which is one more reason to keep its warning.

**Against the current model,** over all 400 spots, each with its own margins:

| All spots                     | Current |  Mix |
| ----------------------------- | ------: | ---: |
| Typical miss, points          |     2.7 |  1.9 |
| Average length of a gap range |    14.3 |  9.7 |
| Calls that come out clear     |     40% |  51% |
| Clear calls that are right    |   99.5% | 100% |

The current model passes for the same two kinds, with longer ranges and fewer clear calls (18% against 28% for tied or leading teams, 45% against 67% for teams down 1 to 3).

## Why test again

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

## What's next

Put the mix in the app. The endgame's table is about 18 MB for each fit, and the app uses 50 refits, so it has to get much smaller first. The margins to use are 4.8 points for gaps and 3.3 for chances when tied or ahead, and 5.7 and 5.1 when down 1 to 3.
