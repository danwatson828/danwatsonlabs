# How good are Gamecall's overtime answers?

The tool now answers fourth downs and the choice after a touchdown in regular-season overtime. This note checks those answers two ways: against real games, and in simulated games where the true odds are known. Code: `pipelines/nfl/wp/overtime.py` and `overtime_ranges.py`. Method: [methodology](../nfl/methodology.md). First run 2026-12-30, again the same day after [a fix](#the-fix-2026-12-30), and again on 2027-01-01 after [a change to the clock](#how-the-clock-runs-2027-01-01). Numbers: [nfl-overtime-ranges.json](nfl-overtime-ranges.json) and [nfl-overtime-again.json](nfl-overtime-again.json).

## Answer

**The ranges aren't reliable enough anywhere in overtime, so fourth downs there carry a warning and no clear or close label.** Until 2027-01-01, answers once the next score wins had labels. [A bigger test](#the-bigger-test-2027-01-01) took them away.

- **The first-possession field goal was overrated, and most of that is fixed.** At 5:00 from the 30, its chance of winning drops from 61.9% to 58.0%, level with going for it. In simulated games the error fell from 4.7 points to 2.3.
- **Next score wins:** the 90% ranges held the truth 85.7% of the time on 100 situations. The bar is 88%.
- **First possession and down 3:** 83.8%. **A touchdown needed, and tries:** 86.5%.
- **On 664 real overtime fourth downs the change makes no clear difference.** Teams won 50.4% of the time, and the model gave the choice they made 53.1%.

Two choices after a touchdown always had a label, because the rules settle them. Behind by 2, a kick still loses. Level, any point wins.

## The fix (2026-12-30)

The model learns how overtime drives end from late in the fourth quarter. Two things were wrong:

- **Tied teams and teams down 1 to 3 shared one set of chances.** A tied team can punt and live. A team that's behind can't, and it scores more. Now they're separate.
- **The fit stopped early.** The solver's tolerance was too loose, so it quit up to 27 points short of its own answer in some corners. It now runs to the end. We found this because the first try at the split helped less than it should have.

The rules were written and committed before each version was scored. Both versions were fitted through 2009, 2013, 2017 and 2021, then scored on the seasons up to the next cut. Ranges are 90%, from resampling games. All numbers: [nfl-overtime-drives.json](nfl-overtime-drives.json).

| 2010 to 2023, seasons the fit hadn't seen           | Before              | After               | Rule               | Passed |
| --------------------------------------------------- | ------------------- | ------------------- | ------------------ | ------ |
| Log loss, tied or down 1 to 3, last 5:00 (4,182)    | 0.9113              | 0.8897              | Range below zero   | Yes    |
| Down 1 to 3, 2 to 5 min left: scored more than said | +5.1 (+2.0 to +8.3) | +0.6 (−2.5 to +3.8) | Closer             | Yes    |
| Tied, 2 to 5 min left: scored more than said        | −2.5 (−6.8 to +1.2) | −1.3 (−5.6 to +2.5) | Closer             | Yes    |
| Log loss, other drives (182,809)                    | 0.9698              | 0.9684              | Under 0.0005 worse | Yes    |
| Log loss, overtime fourth downs (391)               | 0.6239              | 0.6236              | Not clearly worse  | Yes    |

The first row's change is −0.0216 (−0.0285 to −0.0144). The rule also asked for a gain over each half of the fix alone, and it passed: −0.0081 (−0.0117 to −0.0043) against the split, and −0.0184 (−0.0248 to −0.0119) against the finished fit.

**The idea came from these same seasons,** so this isn't a blind test. **2024 and 2025 were scored once, after the choice, and they're mixed:** the same drives improved by 0.0126 (−0.0321 to +0.0094), but on 36 overtime fourth downs log loss got worse by 0.0138 (0.0021 to 0.0265). That's too few to act on, and we didn't.

**What else moved.** The chance of winning at the start of overtime shifts by up to about 4 points for lopsided games. In regulation, fourth downs and tries only change in the last 36 seconds of games that could reach overtime, by up to about a point.

## How the clock runs (2027-01-01)

**Found by checking thousands of random situations.** Down 6 with 0:17 left in overtime, 4th and 2 at the 3 had a 46% chance and 4th and 1 had 23%. After a first down, the model let the clock run as it does mid-game, so time ran out. The simulator has always had teams hurry here.

The change: in overtime, the clock after a first down runs as it does in the fourth quarter at the same score and time left. Nothing is refitted.

**The rule, written before scoring it.** Keep the change if both hold:

1. In the simulated situations it touches, going for it is closer to the true odds on average.
2. On real overtime fourth downs, log loss isn't clearly worse (the 90% range of the change reaches zero).

Then run the range test again with the same rules for margins and labels.

**Both held, so the change is in.**

| Going for it, 70 simulated situations it touches | Before | After |
| ------------------------------------------------ | -----: | ----: |
| All: average miss from the true odds, in points  |    5.1 |   4.7 |
| · last two minutes (24)                          |    5.6 |   4.5 |
| · tied (13)                                      |    5.6 |   3.3 |
| · down 3 (29)                                    |    2.4 |   2.2 |
| · down 6 to 8 (28)                               |    7.7 |   8.1 |

On the 664 real overtime fourth downs, log loss changed by −0.0002 (−0.0009 to +0.0004). The best option changed on 3 of them.

**The range test moved the other way.** With the new clock, the ranges once the next score wins need a smaller margin on the even-numbered situations, and then hold 85.2% of the time on the odd ones. Before, it was 88.3%. The bar is 88%. That's 45 situations, too few to tell either number from the bar.

**So one bigger test decides, and this is its rule, written before running it.** 200 real overtime fourth downs the first test didn't use, and 12 new simulated histories. The margin is set on the even-numbered half. If the ranges for the gaps and for the chances both hold at least 88% of the time on the odd half, these calls keep their labels, with the new margins. If not, they lose them. There's no third try.

**What it didn't fix.** Teams down 6 to 8 are still overrated, now slightly more. And in the last seconds near the goal line the model is still rough: in the spot above, 4th and 1 now has 28% and 4th and 2 has 40% in an even matchup. It works in 30-second steps, which is too coarse there. Those spots show a warning and no label.

## The bigger test (2027-01-01)

**It failed, so overtime has no labels now.** The rule is above, written and committed before the run.

| Next score wins, 100 odd-numbered situations | Held (90% range)     | Needed |
| -------------------------------------------- | -------------------- | -----: |
| Gaps between options                         | **85.7%** (80 to 90) |    88% |
| Chances of winning                           | 89.0% (86 to 92)     |    88% |

- **The labels themselves did well.** 73% of calls came out clear, and every one was truly the best option. What failed is the ranges, which say how big the edge is.
- **We kept to the rule anyway.** Loosening it after seeing the result would make the next pass mean less.
- **The ranges shown there are still widened,** by the margins in the table below.

## Real games

Every regular-season overtime fourth down from 1999 to 2025, each valued under its own season's rules by models that never saw that game. A tie counts as half a win.

| Fourth downs       | Plays | Predicted |   Won | Difference (90% range) | Before the fix |
| ------------------ | ----: | --------: | ----: | ---------------------- | -------------: |
| All                |   664 |     53.1% | 50.4% | −2.7 (−4.5 to −0.9)    |           −2.0 |
| Went for it        |    76 |     44.6% | 38.8% | −5.8 (−15.0 to +4.1)   |           −5.3 |
| Kicked             |   204 |     75.7% | 74.0% | −1.6 (−5.8 to +2.3)    |           −2.5 |
| Punted             |   384 |     42.8% | 40.1% | −2.7 (−5.3 to −0.4)    |           −1.1 |
| First possession   |   291 |     54.1% | 51.0% | −3.0 (−7.4 to +1.3)    |           −2.6 |
| Level, later       |   329 |     55.8% | 53.5% | −2.3 (−5.3 to +0.7)    |           −1.4 |
| Down 3             |    40 |     28.0% | 25.0% | −3.0 (−15.7 to +11.0)  |           −1.6 |
| Under today's rule |    21 |     42.8% | 40.5% | −2.3 (−13.5 to +7.8)   |           −2.5 |

- **Field goals got closer, and punts got further off.** The model is about 3 points too kind to the team making the choice.
- **Log loss is 0.609, against 0.607 before.** The change is +0.0016 (−0.0014 to +0.0044), so we can't tell them apart. A coin flip scores 0.693.

**This can't settle much about today's rule:** 21 plays. It also says how good the chosen option was, not whether another would have been better.

## Simulated games

The same test as for [regulation](nfl-range-coverage-v0.md), with overtime played under today's rules: 300 situations, each choice played out 200,000 times, and 12 simulated histories fitted 40 times each. 240 are fourth downs and 60 are tries. Spots where a team trails by 6 to 8 are borrowed from late in the fourth quarter, because until 2025 a touchdown on the first drive ended the game.

Each kind of spot has its own margin, set on the even-numbered situations. Before looking at the odd-numbered ones we fixed the rule: a kind gets labels only if its ranges hold at least 88% of the time, for the gaps and for the chances of winning.

| Check on the odd-numbered situations | Situations | Gaps held (90% range) | Chances held | Margin, gap | Margin, chance | Labels |
| ------------------------------------ | ---------: | --------------------- | -----------: | ----------: | -------------: | ------ |
| Next score wins                      |         45 | **85.2%** (78 to 92)  |        88.3% |         3.2 |            2.5 | No     |
| A field goal counts                  |         60 | **83.8%** (77 to 91)  |        89.4% |         4.5 |            2.8 | No     |
| · first possession                   |         45 | 81.1% (72 to 89)      |        87.3% |             |                |        |
| · down 3                             |         15 | 91.7% (81 to 100)     |        95.5% |             |                |        |
| A touchdown is needed                |         45 | **86.5%** (78 to 94)  |        91.7% |        18.8 |           18.5 | No     |
| · down 6 to 8                        |         15 | 71.1% (53 to 90)      |        89.6% |             |                |        |
| · after a touchdown                  |         30 | 94.2% (88 to 99)      |        92.8% |             |                |        |

"Held" for gaps means every gap between a call's options at once.

- **Two thirds of calls once the next score wins came out clear,** and every one was right.
- **The check half isn't fresh.** We had seen it twice, with older versions. The bigger test used new situations.
- **Without a margin** the ranges hold 39% of the time, up from 30% before the first fix.

## What's wrong

- **A team that needs a touchdown gets too much near the goal line,** and too little from far away. In simulated games going for it down 6 to 8 is still 9.0 points too high. Real drives from 2006 to 2023 agreed before the fix: inside the 20 they scored 7.8 points less often than the model said, and from their own 20 or worse 5.0 more. This is part of why that margin is so large.
- **The extra point when up 6 is an open question.** The model puts it 13.5 points below the simulator, which almost never lets the other team answer a touchdown from deep. But real teams score from there more often than the model says, not less. So the simulator may be the one that's off.
- **The first-possession field goal is still about 2 points too high** in simulated games.

## Limits

- **Regular season only.** Playoff overtime has 15-minute periods and can't end in a tie. The Python engine handles it. The app doesn't.
- **Fourth downs and tries only.** No runs and passes on earlier downs, and no kickoffs.
- **Timeouts and home field** count only through the point spread and how long plays take.
- **Teams in the simulator hurry and kick in overtime as they do late in a close fourth quarter.** That's our assumption.

## Run it

From `pipelines/`, with the raw files in place:

| Command                                       | What it does                                                     |
| --------------------------------------------- | ---------------------------------------------------------------- |
| `uv run python -m nfl.wp.drives`              | The test of the fix, a few minutes                               |
| `uv run python -m nfl.overtime_ranges truth`  | The true odds of 300 situations, about 3 minutes                 |
| `uv run python -m nfl.overtime_ranges run 12` | 12 histories, each fitted 40 times, about 16 minutes             |
| `uv run python -m nfl.overtime_ranges report` | The check, and the numbers above                                 |
| `uv run python -m nfl.overtime_again`         | The bigger test: `truth`, `run`, then `report`. About 20 minutes |
