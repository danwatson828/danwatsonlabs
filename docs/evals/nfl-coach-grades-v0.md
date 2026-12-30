# Do coaches differ in how well they make these calls?

Fourth downs and extra point or two-point choices from 1999 to 2025, graded for 174 head coaches. [Calls the app gives no verdict on](#calls-with-no-verdict-dont-count) are left out. Code: `pipelines/nfl/coaches`. Method and rules: [methodology](../nfl/methodology.md), section 7. All numbers: [`nfl-coach-grades.json`](nfl-coach-grades.json). Run 2026-12-30. Season 2026 is sealed and isn't in here.

## Answer

- **Yes, a little.** A coach's score in one season helps predict the next (correlation 0.31, range 0.23 to 0.38), so ranks are shown.
- **Only the ends can be told apart.** Of 162 coaches with 100 or more graded calls, 13 are clearly above average and 14 clearly below. The typical coach's rank range is about 105 places wide.
- **Choosing one point or two shows no repeatable skill.** It adds almost nothing to any score.
- **Luck barely carries over** (0.07, range 0.00 to 0.15). Pure chance wouldn't at all, so a little of it is probably how good the players are.
- **A high score mostly means going for it more than usual.** So the ranks lean on the model being right about what going is worth ([later checks](nfl-coach-checks-v1.md)).
- **The model may rate going for it too highly.** The order holds if going is worth up to about a point less than it says, and not if it's worth 2 points less.

## Who ranks where

Points per 160 calls, about a season. 100 points is one win, so the best score is worth about an eighth of a win a season.

| Rank | Coach           | Score (90% range)     | Rank range |
| ---: | --------------- | --------------------- | ---------- |
|    1 | Kliff Kingsbury | +12.1 (+7.3 to +16.7) | 1 to 12    |
|    2 | Jack Del Rio    | +11.4 (+8.1 to +14.8) | 1 to 9     |
|    3 | Nick Sirianni   | +8.3 (+3.8 to +12.5)  | 2 to 32    |
|    4 | Tom Cable       | +8.3 (+2.1 to +14.3)  | 1 to 51    |
|    5 | Jim Haslett     | +8.1 (+4.3 to +12.8)  | 2 to 28    |
|  158 | Rex Ryan        | −6.1 (−9.7 to −2.0)   | 108 to 160 |
|  159 | Terry Robiskie  | −6.4 (−13.5 to +0.5)  | 74 to 162  |
|  160 | DeMeco Ryans    | −6.4 (−11.7 to −1.3)  | 100 to 162 |
|  161 | Mike McCoy      | −7.2 (−11.7 to −1.9)  | 108 to 162 |
|  162 | Antonio Pierce  | −8.1 (−14.1 to −1.4)  | 101 to 162 |

A score compares a coach with the league **that season**, so a coach from 2003 can lead one from 2023 while going for it far less.

## Who had the most luck

Career totals, in wins. This is how plays turned out against what the model expected from the choice. It mixes chance with how well the players did, and it isn't part of the score. A long career has room for a larger total.

| Luckiest       | Wins (90% range)    | Unluckiest    | Wins (90% range)    |
| -------------- | ------------------- | ------------- | ------------------- |
| Andy Reid      | +6.7 (+5.8 to +7.5) | Mike Shanahan | −4.2 (−4.7 to −3.7) |
| Bill Belichick | +5.5 (+4.7 to +6.1) | Anthony Lynn  | −2.3 (−2.4 to −2.1) |
| John Harbaugh  | +3.9 (+3.2 to +4.4) | Chan Gailey   | −2.1 (−2.2 to −1.9) |

These ranges cover the model's uncertainty only. 28 of 162 coaches have more luck than chance alone would leave nine times in ten; about 16 would be expected. So some of it is probably the quality of the players.

## Does each score repeat?

The rule was set before any score was worked out: the 90% range of the correlation between one season and the next, same coach and team, must be above zero.

| Score                  | Season to season (range) | Repeats |
| ---------------------- | ------------------------ | ------- |
| Decisions, all         | 0.31 (0.23 to 0.38)      | Yes     |
| Fourth downs           | 0.30 (0.22 to 0.37)      | Yes     |
| One point or two       | 0.07 (−0.04 to 0.18)     | **No**  |
| Correct on clear calls | 0.61 (0.55 to 0.66)      | Yes     |
| Luck, all              | 0.07 (0.00 to 0.15)      | Barely  |
| Luck on fourth downs   | 0.06 (−0.00 to 0.13)     | No      |

Correct on clear calls repeats best partly because it isn't compared with the league that season: every coach has got better at it, from 56% in 1999 to 79% in 2025.

## Is going for it overrated?

An [earlier check](nfl-whole-engine-v0.md) on 2022–23 found that teams which kicked when the model preferred going won 1.6 points more often than it said. Here is the same check on every season before 2024, calls with no verdict included, with each game judged by models that never saw it. Ranges are 90%, from resampling games.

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
| Only clear calls count                   |             0.95 |           8 | Yes               |
| Edges for going under 1.5 points ignored |             0.99 |           8 | Yes               |
| Every edge for going cut in half         |             0.97 |           8 | Yes               |

**These are gentle tests.** Halving every edge mostly rescales the scores, so the order can hardly move. [A harder one](nfl-coach-checks-v1.md#does-the-order-survive-if-going-is-worth-less) takes a fixed amount off going everywhere: the order holds at 1.1 points, only just, and breaks at 2.

## Calls with no verdict don't count

The app gives no verdict in overtime until the next score wins, or in the last 2:15 of a one-score game, because the model is weakest there. Until 2026-12-30 those calls still counted toward a coach's score. Now they don't: if the model won't say which call was right, it shouldn't mark a coach on it. This follows [the check that recommended it](nfl-coach-checks-v1.md#what-leaving-out-no-verdict-calls-changed).

**5,236 calls drop out, 3.6% of them:** 5,025 late in close games and 211 in overtime. The other 496 overtime calls count, because the next score won.

| Grades                        | With them           | Without them            |
| ----------------------------- | ------------------- | ----------------------- |
| Calls                         | 144,009             | 138,773                 |
| Score, one season to the next | 0.28 (0.19 to 0.35) | **0.31 (0.23 to 0.38)** |
| Coaches clearly above, below  | 13, 13              | 13, 14                  |
| Typical width of a rank range | 109 places          | 105 places              |
| First, last                   | Del Rio, Pierce     | Kingsbury, Pierce       |

- **Ranks moved 10 places on average, and half moved 6 or fewer.** Nine of the top 10 stayed. The largest moves were Nathaniel Hackett (62nd to 127th), Jim Tomsula (103rd to 41st), Mike Macdonald (99th to 141st), Dick Jauron (91st to 49th) and Matt Nagy (81st to 122nd).
- **Repeating a little better is a good sign, not proof.** The two ranges overlap.
- **They're out of everything on coach and team pages:** score, luck, points given up and how often a coach went. The league page and past games still show every call.
- **It follows the app's own label.** If the model gets good enough to label another spot, those calls count again at the next rebuild.
- **Old overtimes are a stretch.** The overtime ranges were tested under today's rules, with 10 minutes or less left. Once the next score wins, every rule since 1999 plays the same way, and until 2012 that was true from the first possession of a regular-season overtime. So those calls count too, though some came with up to 15 minutes left.

## Where does Bill Belichick rank?

**98th of 162, about average.** His score is −1.1 points a season (−3.3 to +1.1), so any rank from 65th to 127th is plausible. The app shows that span, not one place, for every coach who can't be told apart from average.

- **Three calls still hold him down.** Four calls cost him 36.4 points when every call counted. The one in the last four seconds of a one-score game no longer counts. The other three were in overtimes where the next score won, in 2000 and 2001, so they do.
- **He was ahead, then the league passed him.** He ranks 13th of 80 for 2000–09, 30th of 63 for 2010–16 and 67th of 69 for 2017–23. In 2020–23 he went for it 14.1% of the time in spots where the league's usual rate was 19.1%.
- **This is only fourth downs and tries.** It says nothing about the rest of coaching.

## What to know before quoting this

- **Before that, overtime was refitted on 2026-12-30** ([why](nfl-overtime-v0.md#the-fix-2026-12-30)). Of 162 ranked coaches, 100 changed rank, by 1.4 places on average. The largest move was Nathaniel Hackett, 83rd to 62nd, on 0.8 points of score.
- **One rule changed after a first look.** The average coach came out about 3 points a season above average, which can't be right. Each season's average is now set to zero. That was found from the league total, not from any coach's rank.
- **Ranges use 100 refits, not the planned 200.** Each game is valued by about 37 that never saw it, close to the 39 the ranges were tested with.
- **A mistake every refit shares isn't in the ranges.** Conversions already run a little better than the model expects, which gives coaches who go often slightly more luck.
- **The head coach gets the credit or blame** as listed for the game, even when someone stood in or an assistant made the call.
- **Not checked:** the grades against another public ranking of coaches.

Run it again: `uv run python -m nfl.coaches fit`, then `value`, then `grade` ([how](../../pipelines/nfl/README.md#coach-grades)).
