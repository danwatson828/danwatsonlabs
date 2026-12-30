# Do coaches differ in how well they make these calls?

Every fourth down and every extra point or two-point choice from 1999 to 2025, graded for 174 head coaches. Code: `pipelines/nfl/coaches`. Method and rules: [methodology](../nfl/methodology.md), section 7. All numbers: [`nfl-coach-grades.json`](nfl-coach-grades.json). Run 2026-12-30. Season 2026 is sealed and isn't in here.

## Answer

- **Yes, a little.** A coach's score in one season helps predict the next (correlation 0.28, range 0.19 to 0.35), so ranks are shown.
- **Only the ends can be told apart.** Of 162 coaches with 100 or more graded calls, 13 are clearly above average and 13 clearly below. The typical coach's rank range is 110 places wide.
- **Choosing one point or two shows no repeatable skill.** It adds almost nothing to any score.
- **Luck doesn't carry over**, as it shouldn't (0.05, range −0.02 to 0.11).
- **A high score mostly means going for it more than usual.** So the ranks lean on the model being right about what going is worth ([later checks](nfl-coach-checks-v1.md)).
- **The model may rate going for it too highly.** The order holds if going is worth up to about a point less than it says, and not if it's worth 2 points less.

## Who ranks where

Points per 160 calls, about a season. 100 points is one win, so the best score is worth about a tenth of a win a season.

| Rank | Coach           | Score (90% range)     | Rank range |
| ---: | --------------- | --------------------- | ---------- |
|    1 | Jack Del Rio    | +11.2 (+7.7 to +14.8) | 1 to 8     |
|    2 | Kliff Kingsbury | +9.4 (+4.3 to +14.2)  | 1 to 27    |
|    3 | Nick Sirianni   | +7.5 (+2.9 to +11.8)  | 2 to 42    |
|    4 | Jim Haslett     | +7.2 (+3.2 to +12.0)  | 2 to 38    |
|    5 | Tom Cable       | +7.0 (+0.7 to +13.0)  | 1 to 72    |
|  158 | Brian Billick   | −6.1 (−10.2 to −2.3)  | 115 to 161 |
|  159 | Brian Callahan  | −6.2 (−12.9 to +0.1)  | 80 to 162  |
|  160 | Terry Robiskie  | −6.4 (−13.4 to +0.6)  | 73 to 162  |
|  161 | DeMeco Ryans    | −6.4 (−12.1 to −1.2)  | 100 to 162 |
|  162 | Antonio Pierce  | −7.5 (−13.6 to −0.8)  | 93 to 162  |

A score compares a coach with the league **that season**, so a coach from 2003 can lead one from 2023 while going for it far less.

## Who had the most luck

Career totals, in wins. This is how plays turned out against what the model expected from the choice. It mixes chance with how well the players did, and it isn't part of the score. A long career has room for a larger total.

| Luckiest       | Wins (90% range)    | Unluckiest    | Wins (90% range)    |
| -------------- | ------------------- | ------------- | ------------------- |
| Andy Reid      | +6.2 (+5.2 to +7.1) | Mike Shanahan | −3.8 (−4.5 to −3.3) |
| Bill Belichick | +6.2 (+5.2 to +6.8) | Herm Edwards  | −3.1 (−3.4 to −2.7) |
| Jeff Fisher    | +4.4 (+3.6 to +5.1) | Wade Phillips | −2.4 (−2.7 to −2.2) |

These ranges cover the model's uncertainty only. 27 of 162 coaches have more luck than chance alone would leave nine times in ten; about 16 would be expected. So some of it is probably the quality of the players.

## Does each score repeat?

The rule was set before any score was worked out: the 90% range of the correlation between one season and the next, same coach and team, must be above zero.

| Score                  | Season to season (range) | Repeats |
| ---------------------- | ------------------------ | ------- |
| Decisions, all         | 0.28 (0.19 to 0.35)      | Yes     |
| Fourth downs           | 0.28 (0.20 to 0.35)      | Yes     |
| One point or two       | 0.02 (−0.02 to 0.07)     | **No**  |
| Correct on clear calls | 0.61 (0.55 to 0.66)      | Yes     |
| Luck, all              | 0.05 (−0.02 to 0.11)     | No      |
| Luck on fourth downs   | 0.06 (0.01 to 0.12)      | Barely  |

Correct on clear calls repeats best partly because it isn't compared with the league that season: every coach has got better at it, from 56% in 1999 to 79% in 2025.

## Is going for it overrated?

An [earlier check](nfl-whole-engine-v0.md) on 2022–23 found that teams which kicked when the model preferred going won 1.6 points more often than it said. Here is the same check on every season before 2024, with each game judged by models that never saw it. Ranges are 90%, from resampling games.

| Kicked, and the model preferred going | Fourth downs | Edge it gave going | Won more than it said (range) |
| ------------------------------------- | -----------: | -----------------: | ----------------------------- |
| All                                   |       38,146 |                1.4 | **+0.5 (+0.2 to +0.7)**       |
| Edge under 0.5                        |       12,523 |                0.2 | −0.3 (−0.7 to +0.2)           |
| Edge 0.5 to 1.5                       |       12,107 |                0.9 | **+0.6 (+0.0 to +1.2)**       |
| Edge 1.5 to 3                         |        8,933 |                2.1 | **+1.2 (+0.5 to +2.0)**       |
| Edge 3 or more                        |        4,583 |                4.4 | +0.4 (−0.6 to +1.5)           |
| Clear calls only                      |       16,205 |                2.4 | **+1.1 (+0.6 to +1.6)**       |
| 1999 to 2005                          |       12,251 |                1.5 | **+0.7 (+0.3 to +1.2)**       |
| 2006 to 2011                          |        9,703 |                1.4 | **+0.9 (+0.4 to +1.5)**       |
| 2012 to 2017                          |        8,963 |                1.4 | 0.0 (−0.5 to +0.6)            |
| 2018 to 2023                          |        7,229 |                1.2 | −0.2 (−0.8 to +0.5)           |

- **The gap is real but smaller** than 2022–23 suggested, and it comes from before 2012.
- **It isn't only small edges.** On clear calls it's about half the edge the model gave.
- **It doesn't show going was wrong.** Teams that went when the model preferred a kick also won more than it said (+1.6). Coaches may know things the model doesn't.

What that does to the ranking. The first two checks and their limits (correlation of at least 0.8, at least 7 of the top 10 kept) were set beforehand. **The third was added after seeing the table above**, because the second ignores edges over 1.5 points.

| Scored another way                       | Rank correlation | Top 10 kept | Within the limits |
| ---------------------------------------- | ---------------: | ----------: | ----------------- |
| Only clear calls count                   |             0.87 |           8 | Yes               |
| Edges for going under 1.5 points ignored |             0.99 |          10 | Yes               |
| Every edge for going cut in half         |             0.95 |           9 | Yes               |

**These are gentle tests.** Halving every edge mostly rescales the scores, so the order can hardly move. [A harder one](nfl-coach-checks-v1.md#does-the-order-survive-if-going-is-worth-less) takes a fixed amount off going everywhere: the order holds at 1.1 points, only just, and breaks at 2.

## Is Bill Belichick really 100th?

**He's about average, and 100th is too exact.** (He was 101st before [late plays got real lengths](nfl-win-probability-v0.md#real-play-lengths-2026-12-30).) His score is −0.9 points a season (−3.3 to +1.5), so any rank from 61st to 126th of 162 is plausible. The app now shows that span, not one place, for every coach who can't be told apart from average.

- **He was ahead, then the league passed him.** He ranks 13th of 80 for 2000–09, 32nd of 63 for 2010–16 and 69th of 70 for 2017–23. In 2020–23 he went for it 15.7% of the time in spots where the league's usual rate was 20.6%.
- **Four calls cost him 36.4 points, more than his whole deficit of 24.6.** Three were in overtime and one was in the last four seconds of a half. Without them he'd be about 74th. We looked for those calls only because the rank looked odd, so the grading rule hasn't changed.
- **This is only fourth downs and tries.** It says nothing about the rest of coaching.

## What to know before quoting this

- **Overtime was refitted on 2026-12-30** ([why](nfl-overtime-v0.md#the-fix-2026-12-30)). Of 162 ranked coaches, 100 changed rank, by 1.4 places on average. The largest move was Nathaniel Hackett, 83rd to 62nd, on 0.8 points of score.
- **One rule changed after a first look.** The average coach came out about 3 points a season above average, which can't be right. Each season's average is now set to zero. That was found from the league total, not from any coach's rank.
- **Ranges use 100 refits, not the planned 200.** Each game is valued by about 37 that never saw it, close to the 39 the ranges were tested with.
- **A mistake every refit shares isn't in the ranges.** Conversions already run a little better than the model expects, which gives coaches who go often slightly more luck.
- **The head coach gets the credit or blame** as listed for the game, even when someone stood in or an assistant made the call.
- **Not checked:** the grades against another public ranking of coaches.

Run it again: `uv run python -m nfl.coaches fit`, then `value`, then `grade` ([how](../../pipelines/nfl/README.md#coach-grades)).
