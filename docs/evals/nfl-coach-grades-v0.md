# Do coaches differ in how well they make these calls?

Fourth downs and extra point or two-point choices from 1999 to 2025, graded for 174 head coaches. [Calls the app gives no verdict on](#calls-with-no-verdict-dont-count) are left out. Code: `pipelines/nfl/coaches`. Method and rules: [methodology](../nfl/methodology.md), section 7. All numbers: [`nfl-coach-grades.json`](nfl-coach-grades.json). Run 2027-01-01. Season 2026 is sealed and isn't in here.

## Answer

- **Yes, a little.** A coach's score in one season helps predict the next (correlation 0.29, range 0.21 to 0.36), so ranks are shown.
- **Only the ends can be told apart.** Of 162 coaches with 100 or more graded calls, 12 are clearly above average and 14 clearly below. The typical coach's rank range is about 107 places wide.
- **Choosing one point or two shows no repeatable skill.** It adds almost nothing to any score.
- **Luck barely carries over** (0.07, range −0.00 to 0.13), and not clearly enough to say it does.
- **A high score mostly means going for it more than usual.** So the ranks lean on the model being right about what going is worth ([later checks](nfl-coach-checks-v1.md)).
- **The model may rate going for it too highly.** The order holds if going is worth up to about a point less than it says, and not if it's worth 2 points less.

## Who ranks where

Points per 160 calls, about a season. 100 points is one win, so the best score is worth about a ninth of a win a season.

| Rank | Coach           | Score (90% range)     | Rank range |
| ---: | --------------- | --------------------- | ---------- |
|    1 | Kliff Kingsbury | +11.5 (+6.8 to +16.1) | 1 to 12    |
|    2 | Jack Del Rio    | +11.1 (+7.7 to +14.4) | 1 to 9     |
|    3 | Bill Parcells   | +7.7 (+3.3 to +11.9)  | 2 to 36    |
|    4 | Jim Haslett     | +7.3 (+3.5 to +12.0)  | 2 to 34    |
|    5 | Doug Pederson   | +7.2 (+3.6 to +11.0)  | 3 to 35    |
|  158 | Jon Gruden      | −5.6 (−8.4 to −2.2)   | 113 to 159 |
|  159 | Brian Billick   | −6.0 (−9.9 to −2.5)   | 116 to 161 |
|  160 | DeMeco Ryans    | −6.1 (−11.4 to −1.0)  | 97 to 162  |
|  161 | Terry Robiskie  | −6.7 (−13.6 to −0.0)  | 80 to 162  |
|  162 | Antonio Pierce  | −7.7 (−13.5 to −1.1)  | 97 to 162  |

A score compares a coach with the league **that season**, so a coach from 2003 can lead one from 2023 while going for it far less.

## Who had the most luck

Career totals, in wins. This is how plays turned out against what the model expected from the choice. It mixes chance with how well the players did, and it isn't part of the score. A long career has room for a larger total.

| Luckiest       | Wins (90% range)    | Unluckiest    | Wins (90% range)    |
| -------------- | ------------------- | ------------- | ------------------- |
| Andy Reid      | +6.4 (+5.6 to +7.3) | Mike Shanahan | −3.1 (−3.7 to −2.6) |
| Bill Belichick | +5.3 (+4.4 to +5.8) | Anthony Lynn  | −2.8 (−3.0 to −2.6) |
| Jeff Fisher    | +4.6 (+3.9 to +5.3) | Matt LaFleur  | −2.6 (−2.9 to −2.3) |

These ranges cover the model's uncertainty only. 26 of 162 coaches have more luck than chance alone would leave nine times in ten; about 16 would be expected. So some of it is probably the quality of the players.

## Does each score repeat?

The rule was set before any score was worked out: the 90% range of the correlation between one season and the next, same coach and team, must be above zero.

| Score                  | Season to season (range) | Repeats |
| ---------------------- | ------------------------ | ------- |
| Decisions, all         | 0.29 (0.21 to 0.36)      | Yes     |
| Fourth downs           | 0.29 (0.21 to 0.36)      | Yes     |
| One point or two       | 0.07 (−0.04 to 0.18)     | **No**  |
| Correct on clear calls | 0.61 (0.55 to 0.67)      | Yes     |
| Luck, all              | 0.07 (−0.00 to 0.13)     | No      |
| Luck on fourth downs   | 0.07 (0.01 to 0.13)      | Barely  |

Correct on clear calls repeats best partly because it isn't compared with the league that season: every coach has got better at it, from 56% in 1999 to 79% in 2025.

## Is going for it overrated?

An [earlier check](nfl-whole-engine-v0.md) on 2022–23 found that teams which kicked when the model preferred going won 1.6 points more often than it said. Here is the same check on every season before 2024, calls with no verdict included, with each game judged by models that never saw it. Ranges are 90%, from resampling games.

| Kicked, and the model preferred going | Fourth downs | Edge it gave going | Won more than it said (range) |
| ------------------------------------- | -----------: | -----------------: | ----------------------------- |
| All                                   |       38,132 |                1.4 | **+0.4 (+0.2 to +0.7)**       |
| Edge under 0.5                        |       12,520 |                0.2 | −0.3 (−0.7 to +0.1)           |
| Edge 0.5 to 1.5                       |       12,100 |                0.9 | **+0.6 (+0.1 to +1.2)**       |
| Edge 1.5 to 3                         |        8,949 |                2.1 | **+1.2 (+0.5 to +1.9)**       |
| Edge 3 or more                        |        4,563 |                4.4 | +0.5 (−0.6 to +1.6)           |
| Clear calls only                      |       16,214 |                2.4 | **+1.1 (+0.6 to +1.6)**       |
| 1999 to 2005                          |       12,248 |                1.5 | **+0.7 (+0.2 to +1.2)**       |
| 2006 to 2011                          |        9,700 |                1.4 | **+0.9 (+0.4 to +1.5)**       |
| 2012 to 2017                          |        8,961 |                1.4 | +0.1 (−0.5 to +0.6)           |
| 2018 to 2023                          |        7,223 |                1.2 | −0.2 (−0.9 to +0.5)           |

- **The gap is real but smaller** than 2022–23 suggested, and it comes from before 2012.
- **It isn't only small edges.** On clear calls it's about half the edge the model gave.
- **It doesn't show going was wrong.** Teams that went when the model preferred a kick also won more than it said (+1.7). Coaches may know things the model doesn't.

What that does to the ranking. The first two checks and their limits (correlation of at least 0.8, at least 7 of the top 10 kept) were set beforehand. **The third was added after seeing the table above**, because the second ignores edges over 1.5 points.

| Scored another way                       | Rank correlation | Top 10 kept | Within the limits |
| ---------------------------------------- | ---------------: | ----------: | ----------------- |
| Only clear calls count                   |             0.94 |           8 | Yes               |
| Edges for going under 1.5 points ignored |             0.99 |           9 | Yes               |
| Every edge for going cut in half         |             0.96 |           9 | Yes               |

**These are gentle tests.** Halving every edge mostly rescales the scores, so the order can hardly move. [A harder one](nfl-coach-checks-v1.md#does-the-order-survive-if-going-is-worth-less) takes a fixed amount off going everywhere: the order holds at 1.1 points, only just, and breaks at 2.

## What the late-game model changed

Since 2026-12-31, the last two minutes of one-score games use [their own model](nfl-late-final-v0.md) here, as on the call page. Fourth downs with 1:30 or less left now get a label, and count, when the team is tied, ahead or down 1 to 3. This is the change as measured that day, when some overtime calls still counted.

| Grades                        | Before              | After               |
| ----------------------------- | ------------------- | ------------------- |
| Calls graded                  | 138,773             | 140,404             |
| Score, one season to the next | 0.31 (0.23 to 0.38) | 0.29 (0.21 to 0.36) |
| Coaches clearly above, below  | 13, 14              | 13, 13              |
| First, last                   | Kingsbury, Pierce   | Del Rio, Pierce     |

- **1,631 late calls came back:** 900 clear and 731 close.
- **Ranks moved 7 places on average, and half moved 4 or fewer.** Nine of the top 10 stayed. The largest moves were Jay Gruden (104th to 67th), Jimmy Johnson (63rd to 99th) and Matt Rhule (57th to 23rd).
- **Scores repeat slightly less well than before.** The ranges overlap almost entirely, so that may be chance. Late calls carry big gaps and come up rarely, which adds noise to a season.
- **No game is judged by a model that saw it,** the late one included, and every season has [its own rules and kickers](nfl-past-games-v0.md#the-last-two-minutes).

## Calls with no verdict don't count

The app gives no verdict on fourth downs in overtime, or on most calls in the last 2:15 of a one-score game, because the model is weakest there. If the model won't say which call was right, it shouldn't mark a coach on it. This follows [the check that recommended it](nfl-coach-checks-v1.md#what-leaving-out-no-verdict-calls-changed).

**4,101 calls drop out, 2.8% of them:** 3,394 late in close games and 707 in overtime.

| Grades                        | With them           | Without them        |
| ----------------------------- | ------------------- | ------------------- |
| Calls                         | 144,009             | 139,908             |
| Score, one season to the next | 0.28 (0.19 to 0.35) | 0.29 (0.21 to 0.36) |

- **Leaving them out moves ranks 10 places on average, and half by 6 or fewer.** All of the top 10 stay. The largest move is Nathaniel Hackett (64th to 134th).
- **They're out of everything on coach and team pages:** score, luck, points given up and how often a coach went. The league page and past games still show every call.
- **It follows the app's own label.** If the model gets good enough to label another spot, those calls count again at the next rebuild.
- **All overtime calls left on 2027-01-01.** Until then the 496 made once the next score won still counted. A bigger test found the ranges there [too narrow](nfl-overtime-v0.md), so they went too. Ranks moved 4 places on average and half moved 2 or fewer; nine of the top 10 stayed. The largest moves were Ben McAdoo (151st to 83rd) and Dan Reeves (105th to 150th).

## Where does Bill Belichick rank?

**81st of 162, about average.** His score is −0.2 points a season (−2.5 to +2.0), so any rank from 53rd to 116th is plausible. The app shows that span, not one place, for every coach who can't be told apart from average. He was 107th until overtime calls stopped counting: three of his four costliest were in overtime.

- **His costliest call that counts** came with four seconds left in a tied 2010 game against Baltimore: a deep pass on 4th and 1 instead of a 62-yard field goal, 12.0 points.
- **He was ahead, then the league passed him.** He averaged +2.2 points a season for 2000–09, 0.0 for 2010–16 and −3.3 for 2017–23. In 2020–23 he went for it 14.0% of the time in spots where the league's usual rate was 19.2%.
- **This is only fourth downs and tries.** It says nothing about the rest of coaching.

## What to know before quoting this

- **Overtime was refitted on 2026-12-30** ([why](nfl-overtime-v0.md#the-fix-2026-12-30)). Of 162 ranked coaches, 100 changed rank, by 1.4 places on average. The largest move was Nathaniel Hackett, 83rd to 62nd, on 0.8 points of score.
- **One rule changed after a first look.** The average coach came out about 3 points a season above average, which can't be right. Each season's average is now set to zero. That was found from the league total, not from any coach's rank.
- **Ranges use 100 refits, not the planned 200.** Each game is valued by about 37 that never saw it, close to the 39 the ranges were tested with.
- **A mistake every refit shares isn't in the ranges.** Conversions already run a little better than the model expects, which gives coaches who go often slightly more luck.
- **The head coach gets the credit or blame** as listed for the game, even when someone stood in or an assistant made the call.
- **Not checked:** the grades against another public ranking of coaches.

Run it again: `uv run python -m nfl.coaches fit`, then `endings`, `value` and `grade` ([how](../../pipelines/nfl/README.md#coach-grades)).
