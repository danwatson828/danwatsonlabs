# Do teams differ, and has the league got better?

Team grades by season and league trends on fourth downs and tries, 1999 to 2025. Code: `pipelines/nfl/trends.py`, from the committed [coach grades](nfl-coach-grades-v0.md) and [past games](nfl-past-games-v0.md). All numbers: [`nfl-trends.json`](nfl-trends.json). Run 2027-01-01. Season 2026 is sealed and isn't in here.

## Answer

- **Team scores repeat, a little,** so ranks are shown, always as a range. One season to the next: 0.26 (90% range 0.18 to 0.33).
- **Ten of 32 teams stand apart over 27 years.** Above average: JAX, PHI, NO, GB and CLE. Below: SEA, LAC, NYG, KC and TB. The rest can't be told apart from average.
- **One season tells you little.** Only 16 of 861 team seasons are clearly above or below.
- **The league got much better.** When the model clearly said go, teams went 21% of the time in 1999 (19 to 23) and 58% in 2025 (56 to 61). Points given up per team per game fell from 5.1 to 2.5.

## Does a team's score repeat?

The rule is the coaches' one, unchanged: the 90% range of the correlation between one season and the next must be above zero, from resampling teams.

| Pairs of seasons | Pairs | Correlation (range) | Repeats |
| ---------------- | ----: | ------------------- | ------- |
| All              |   829 | 0.26 (0.18 to 0.33) | Yes     |
| Same coach both  |   637 | 0.29 (0.21 to 0.36) | Yes     |
| A new coach      |   192 | 0.12 (0.00 to 0.24) | Barely  |
| Luck, all        |   829 | 0.07 (0.02 to 0.13) | Barely  |

- It's weaker when the coach changes, so most of it seems to go with the coach. The two ranges overlap, so that isn't settled.
- Tested on fourth downs, 50 or more a season. Tries add almost nothing to any score, and their unshrunk part isn't in the committed files.

## How a team's season is worked out

- **It's its coaches' seasons added up.** 818 of 861 had one coach, so the numbers are the same as on the coach's page. For the other 43, each part's shrinking is undone, the parts are added, and the sum is shrunk again by the same rule.
- **Check:** adding seasons up this way gives back the published careers and team records to within 0.08 points, with ranges of the same typical width.
- **Calls with no verdict are left out of team scores** ([why](nfl-coach-grades-v0.md#calls-with-no-verdict-dont-count)). The league trend below still counts every call.
- **Totals match the coach files exactly:** decisions, clear calls and going for it, for every team and every season. The script stops if they don't.

## The league trend

The score can't show it, because every season's average is set to zero. So the trend uses plain counts and costs.

| Yards needed | Went, 1999–2003 | Went, 2021–2025 |
| ------------ | --------------: | --------------: |
| 1            |             36% |             71% |
| 2 or 3       |             14% |             41% |
| 4 to 6       |             13% |             30% |
| 7 or more    |             16% |             42% |

- **It isn't the mix of situations.** With the same mix of distances every season, going rises from 22% to 56%.
- **Most of the rise came after 2016:** 28% that season, 58% in 2025.
- **Early seasons may look worse than they were.** Before 2012, teams that kicked when the model preferred going won about a point more often than it said ([check](nfl-coach-grades-v0.md#is-going-for-it-overrated)).
- **The ranges cover chance only,** from resampling each season's games. A mistake the models make everywhere isn't in them.

Run it again after rebuilding coach or game files: `uv run python -m nfl.trends`. A test fails if you forget.
