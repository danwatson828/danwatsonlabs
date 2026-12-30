# How good are Gamecall's overtime answers?

The tool now answers fourth downs and the choice after a touchdown in regular-season overtime. This note checks those answers two ways: against real games, and in simulated games where the true odds are known. Code: `pipelines/nfl/wp/overtime.py` and `overtime_ranges.py`. Method: [methodology](../nfl/methodology.md). Run 2026-12-30. Numbers: [nfl-overtime-ranges.json](nfl-overtime-ranges.json).

## Answer

**The averages look right, but the ranges don't hold up. So overtime gets a warning and no clear or close label.**

- **On 664 real overtime fourth downs,** teams won 50.4% of the time. The model gave the choice they made 52.4%.
- **In simulated games, the 90% ranges held the truth only 30% of the time.** With the largest margin the method allows, they reach 88% overall, right at the target. But they miss in the parts that matter, and they get too long to be useful.
- **The best-supported fix is known** and isn't built yet: [what's wrong](#whats-wrong).

Two choices after a touchdown keep their label, because the rules settle them. Behind by 2, a kick still loses. Level, any point wins.

## Real games

Every regular-season overtime fourth down from 1999 to 2025, each valued under its own season's rules by models that never saw that game. A tie counts as half a win.

| Fourth downs       | Plays | Predicted |   Won | Difference (90% range) |
| ------------------ | ----: | --------: | ----: | ---------------------- |
| All                |   664 |     52.4% | 50.4% | −2.0 (−3.8 to −0.3)    |
| Went for it        |    76 |     44.1% | 38.8% | −5.3 (−14.6 to +4.7)   |
| Kicked             |   204 |     76.5% | 74.0% | −2.5 (−6.6 to +1.4)    |
| Punted             |   384 |     41.2% | 40.1% | −1.1 (−3.8 to +1.1)    |
| First possession   |   291 |     53.6% | 51.0% | −2.6 (−7.0 to +1.9)    |
| Level, later       |   329 |     54.9% | 53.5% | −1.4 (−4.4 to +1.5)    |
| Down 3             |    40 |     26.6% | 25.0% | −1.6 (−14.3 to +12.4)  |
| Under today's rule |    21 |     43.0% | 40.5% | −2.5 (−13.4 to +7.5)   |

Log loss is 0.607. A coin flip scores 0.693. Ranges resample games.

**This can't settle much about today's rule:** 21 plays. It also says how good the chosen option was, not whether another would have been better.

## Simulated games

The same test as for [regulation](nfl-range-coverage-v0.md), with overtime played under today's rules: 300 situations, each choice played out 200,000 times, and 12 simulated histories fitted 40 times each. 240 are fourth downs and 60 are tries. Spots where a team trails by 6 to 8 are borrowed from late in the fourth quarter, because until 2025 a touchdown on the first drive ended the game.

The even-numbered situations set the margin. This is the check on the odd-numbered ones, done once:

| 90% ranges that held the truth | Situations | Before |   After | Length after, points |
| ------------------------------ | ---------: | -----: | ------: | -------------------: |
| All                            |        150 |    30% |     88% |                   27 |
| Next score wins                |         45 |    32% | **84%** |                   15 |
| Each team's first drive        |        105 |    29% |     90% |                   32 |
| · first possession             |         45 |    27% |    100% |                   35 |
| · down 3                       |         15 |    41% |    100% |                   33 |
| · down 6 to 8                  |         15 |    22% | **67%** |                   21 |
| · after a touchdown            |         30 |    30% | **84%** |                   30 |

"Held" means every gap between a call's options at once. The target is 88%. Bold is under it.

**Why no label, when the total reaches 88%?** It gets there by being far too wide on the first possession, where 1% of calls would come out clear, and too narrow elsewhere. Every call that would have been labeled clear was right, but on ranges this uneven we don't lean on that.

| Margin added to each end | For a gap | For a chance of winning |
| ------------------------ | --------: | ----------------------: |
| Each team's first drive  |      16.2 |                     6.8 |
| Next score wins          |       4.4 |                     4.0 |

The app still draws the ranges with these margins.

## What's wrong

The model learns how overtime drives end from late in the fourth quarter. Two of those stand-ins are off, in the simulator and in real games from 2006 to 2023:

| Drives like                                   | Model says | Real teams | Difference (90% range) |
| --------------------------------------------- | ---------: | ---------: | ---------------------- |
| Any score helps, down 1 to 3, 2 to 5 min left |      56.4% |      62.4% | +5.9 (+3.2 to +8.6)    |
| Any score helps, tied, 2 to 5 min left        |      57.5% |      53.7% | −3.8 (−7.3 to −0.5)    |
| Needs a touchdown, inside the 20, 100–240 sec |      78.8% |      71.0% | −7.8 (−12.6 to −3.3)   |
| Needs a touchdown, from its own 20 or worse   |      22.3% |      27.2% | +5.0 (+0.8 to +8.9)    |

The share is drives that score any points in the first two rows, and that score a touchdown in the last two. The model was fitted on these games too, so its real misses may be a little larger.

- **A field goal on the first possession looks better than it is.** Tied and trailing teams share one set of drive chances. Trailing teams score more, so the answer to a field goal comes too easily. In simulated games the kick was 4.7 points too high.
- **A team that needs a touchdown gets too much near the goal line,** and too little from far away. In simulated games going for it down 6 to 8 was 8.7 points too high.

Splitting tied from trailing drives is the clear first fix. It changes the model behind the coach grades, so it needs its own change and its own check.

## Limits

- **Regular season only.** Playoff overtime has 15-minute periods and can't end in a tie. The Python engine handles it. The app doesn't.
- **Fourth downs and tries only.** No runs and passes on earlier downs, and no kickoffs.
- **Timeouts and home field** count only through the point spread and how long plays take.
- **Teams in the simulator hurry and kick in overtime as they do late in a close fourth quarter.** That's our assumption.

## Run it

From `pipelines/`, with the raw files in place:

| Command                                       | What it does                                         |
| --------------------------------------------- | ---------------------------------------------------- |
| `uv run python -m nfl.overtime_ranges truth`  | The true odds of 300 situations, about 3 minutes     |
| `uv run python -m nfl.overtime_ranges run 12` | 12 histories, each fitted 40 times, about 16 minutes |
| `uv run python -m nfl.overtime_ranges report` | The check, and the numbers above                     |
