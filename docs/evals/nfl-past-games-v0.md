# Do the chances shown on past games hold up?

The past-games view gives each team's chance of winning before every play from 1999 to 2025. This checks those chances against who won. Every one comes from models that never saw that game. Code: `pipelines/nfl/games`. All numbers: [`nfl-past-games.json`](nfl-past-games.json). Run 2026-12-31. Season 2026 is sealed and isn't in here.

## Answer

- **Yes, overall.** On every down, teams won within about a third of a point as often as shown.
- **There is a small lean.** Teams won slightly less often than shown on kickoffs, second downs and third downs.
- **Overtime second and third downs have no number** (3,567 plays). The model doesn't cover them, and the page says so.

| Before       |   Plays | Won less often (−) or more (+) than shown, in points | Range        |
| ------------ | ------: | ---------------------------------------------------: | ------------ |
| Kickoffs     |  71,570 |                                                 −0.3 | −0.4 to −0.2 |
| First downs  | 428,315 |                                                  0.0 | −0.1 to +0.1 |
| Second downs | 322,653 |                                                 −0.2 | −0.3 to −0.1 |
| Third downs  | 208,454 |                                                 −0.2 | −0.3 to −0.1 |

Ranges are 90%, from resampling games. Overtime isn't in this table. Sorted into ten groups by chance, regulation plays are within about 1.2 points in every group.

**Weaker within an era.** Split into four eras, second and third downs miss by up to 2.4 points in the worst group (2006 to 2011).

## The last two minutes

First downs, other downs and kickoffs with 2:00 or less left and the score within 8 now use [the last-two-minutes model](nfl-late-final-v0.md). Seasons after 2023 aren't used to judge it.

| Seasons      |      Plays | Change in error, per 1,000 (90% range) |
| ------------ | ---------: | -------------------------------------- |
| **All**      | **27,060** | **−3.3 (−4.5 to −2.0)**                |
| 1999 to 2005 |      7,248 | **−5.5 (−8.1 to −3.1)**                |
| 2006 to 2011 |      6,070 | **−4.0 (−6.6 to −1.3)**                |
| 2012 to 2017 |      6,524 | −1.5 (−3.9 to +0.9)                    |
| 2018 to 2023 |      7,218 | −2.1 (−4.3 to +0.4)                    |

Error is log loss, and lower is better: 0.388 now, 0.391 before.

- **It's a small, steady gain.** Every stretch of seasons improved, two of the four clearly. The typical late chance moved by 0.6 points, and one in 20 moved by 5 or more. Plays with more than five minutes left didn't change.
- **Each season has its own table.** Kicking and kickoffs have changed so much that the same late spot can be worth up to 13 points more in 2025 than in 2005. So there's a table for every season in each of the five groups of games, built without that group's games.
- **The 100 refits take a shortcut.** Each has one table, moved for older seasons by as much as the group's own tables move. In the two we solved in full, that was typically within 0.4 points, against about 2 with no adjustment.
- **The jump at 2:00 is still there.** Chances move about 5 points on average across the two-minute mark, as before.

## Where not to trust it

- **Most of the last 2:15 of close games**, and overtime until the next score wins. The page gives no label there and carries a warning in the last 2:15. The exception is a fourth down with 1:30 or less left for a team that's tied, ahead or down 1 to 3.
- **The biggest decision swings mostly come from exactly those spots.** In 2008, Cincinnati's 35.1 points over Philadelphia came mainly from two late punts. So the page leads with clear calls, and the list of games is sorted by them.
- **Run and pass numbers** say what each has led to in similar spots. They aren't advice.

## Opening a play in the main tool

The main tool uses 2026 rules and kicking. A play opens there only if the tool picks the same option and every number is within 1 point of the one shown. That covers 68% of graded decisions. The rest say why not: overtime, playoffs, or an answer that would differ.
