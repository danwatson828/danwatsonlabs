# Second opinion on players v0: a public impact rating (2027-01-01)

**Takeaway:** a public rating built from who was on the floor helps forecast teams. Added to our projections before the season, it cuts the average miss on a team's net rating from 2.91 to 2.73 points per 100 possessions. The help fades once games are played, and by game 30 it's close to nothing. So the Front Office shows the rating beside Current GS, and the forecast doesn't use it.

## Why

Game Score is made from the box score, so it misses most defense. Players like Alex Caruso and Derrick White rate lower on it than teams value them.

## The rating

[SportsDataverse's `nba_current_impact`](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_current_impact): offense and defense in points per 100 possessions against an average player, one row per player per week since 2006-07. Each row uses only games before its date. `pipelines/nba/impact_export.py` keeps the latest date for players on a team's books.

## Tests

Code: `pipelines/nba/impact_check.py`. Results: `data/nba/impact_check.json`.

**Before the season.** Each team's net rating from its roster and last season's rating, fitted only on earlier seasons, for the 420 team-seasons from 2012-13 to 2025-26. Opening-night ratings, with each player's projected minutes. The gap's range is 90%, from resampling seasons.

| Forecast from                            |  Miss | Gap to ours           | Seasons closer |
| ---------------------------------------- | ----: | --------------------- | -------------: |
| Our projections and last season (in use) | 2.906 |                       |                |
| Impact ratings and last season           | 2.737 | −0.169 (−0.30, −0.04) |       10 of 14 |
| All three                                | 2.731 | −0.175 (−0.27, −0.07) |       10 of 14 |

**During the season.** How each team played the rest of the way, forecast from its results so far, our projections and last season, with and without the rating as of that day. Full seasons only, 2012-13 to 2025-26.

| Games in | Miss without | Miss with | Gap                    | Seasons closer |
| -------: | -----------: | --------: | ---------------------- | -------------: |
|       10 |        2.591 |     2.499 | −0.092 (−0.14, −0.04)  |       10 of 12 |
|       20 |        2.564 |     2.499 | −0.066 (−0.10, −0.03)  |       11 of 12 |
|       30 |        2.640 |     2.625 | −0.016 (−0.03, +0.002) |        9 of 12 |
|       41 |        2.770 |     2.761 | −0.009 (−0.02, +0.004) |        7 of 12 |
|       60 |        3.125 |     3.128 | +0.002 (−0.01, +0.01)  |        6 of 12 |

These misses are in points a game. They grow late because fewer games are left to average over. Teams had played 31 to 36 games when this was written, so adding the rating now would change little.

**When players sit.** Margins of 11,979 games from 2016-17 to 2025-26, with what each side lost to players out (10-fold).

| Price the absences with  | Miss on one game | Change in squared miss | Seasons closer |
| ------------------------ | ---------------: | ---------------------- | -------------: |
| Our projections (in use) |           13.259 |                        |                |
| Impact ratings           |           13.273 | +0.38 ± 0.62           |        2 of 10 |
| Both                     |           13.241 | −0.48 ± 0.28           |        9 of 10 |

Here the rating alone is no better than ours. The two together are a little better, but 0.02 points a game is too small to matter.

## Why it isn't in the forecast

- **The gain may be flattering.** Every season's ratings were rebuilt in December 2026 with one method, whose makers knew how those seasons went. Each row uses only earlier games, but the method doesn't.
- **The rules weren't set in advance.** I didn't fix a pass mark first. Early drafts also tried offense and defense as separate inputs and opening-night ratings during the season. Neither changed the picture.
- **The help fades.** It's real before the season and through about 20 games, then close to zero. It's worth trying again in the 2027-28 preseason forecast, with the pass mark set first.
- **The in-season test is a simpler model** than the live forecast, which also handles injuries, drift and the schedule.
- It would make the daily forecast depend on another project's file.

## What the app shows

- **Points added:** (rating + 2) × minutes a game ÷ 48. Replacement level is −2, the usual choice. Players need 600 offensive possessions this season (about 300 minutes) to be ranked.
- **Two ranks,** by points added and by Current GS, among the same players.
- `/second-opinion` lists the biggest differences where at least one rank is in the top 150. Player pages, the player panel and the trade lab show his numbers.

## Limits

- **Matching players.** The ratings use NBA ids and our history doesn't. For the tests, players were matched by their possessions in every season. With 201 known players hidden, 147 were matched and 145 of those were right. Matches cover 98% of minutes. Players without one count as replacement level. The app itself uses NBA ids from the contract data.
- Teammates still affect a rating, and it starts from a prior that pulls rookies down.
- The daily refresh downloads the latest file. If that fails, the site keeps the last good one, and the page gives its date.
