# Team fit v0: what a player adds to one roster (2027-01-01)

**Takeaway:** the same player adds more wins to a thin team than a deep one, and that is what the Front Office now shows as "wins added". Roster balance (shooting, passing, rebounding and so on) helps forecast team results only a little: about 2% off the average miss. So skills and team needs are shown beside the win numbers and never added to them.

## What the app shows

- **Wins added** (`winsWithTeam` in `packages/player-model/src/fit.ts`): the drop in a team's top-8 projected Game Score without the player, with everyone else moving up a spot, times 0.27 rating points per point of Game Score, times wins per rating point. It's the same strength model the trade simulation uses ([season-sim-v1.md](season-sim-v1.md), "Trades").
- **Role:** where his projection ranks on the roster and at his position.
- **On/off:** this season only, with this team only, and only after 400 minutes on and 400 off. It isn't used in any number, because it depends heavily on teammates.
- **Team skills:** the top eight's projected per-36 stats, weighted by minutes and ranked 1 to 30. Ranked 21st or lower counts as a need. A strength is a skill at least 0.75 standard deviations above the average player projected for 15 minutes or more.

## Does depth count?

"Wins added" says a player is worth less to a deep team, because someone better moves up. Real games can check that. In each of 11,979 games from 2016-17 to 2025-26 we know who sat, so the margin can be split into two parts: the projected Game Score sitting out, and the projected Game Score moving into the top eight to replace it. Each team's season gets its own level, and home court is taken out.

| What moves the margin              | Points per point of Game Score | 95% range (by season) |
| ---------------------------------- | ------------------------------ | --------------------- |
| Game Score sitting out             | −0.24                          | −0.27 to −0.21        |
| Game Score moving up to replace it | +0.26                          | 0.19 to 0.33          |

If depth didn't matter, the second number would be 0. If it counts in full, the two would match. The ratio is 1.08 (0.89 to 1.25), so **depth counts in full, as far as these games can tell.** Counting the replacement also fits better than ignoring him in 9 of 10 seasons. `apps/trades/lib/depth.test.ts` reruns the main result.

## Does balance forecast results?

Walk-forward test on 2012 to 2025 (420 team-seasons): fit on earlier seasons, forecast the next one's net rating, compare the average miss. Each roster is described only by what its players did in earlier seasons. Ranges are 95%, resampling seasons.

| Model                                           | Miss  | Change | 95% range        | Seasons better |
| ----------------------------------------------- | ----- | ------ | ---------------- | -------------- |
| Talent and last season                          | 2.924 | –      | –                | –              |
| Plus each skill on its own                      | 2.896 | −0.028 | −0.115 to 0.063  | 9 of 14        |
| Plus balance (weakest skill, size of the holes) | 2.862 | −0.062 | −0.082 to −0.042 | 12 of 14       |
| Plus size of the holes only                     | 2.870 | −0.054 | −0.077 to −0.031 | 12 of 14       |
| Plus talent squared (a control)                 | 2.913 | −0.011 | −0.027 to 0.001  | 8 of 14        |
| Plus balance and talent squared                 | 2.865 | −0.059 | −0.080 to −0.039 | 13 of 14       |
| Plus usage overlap (several high-usage players) | 2.917 | −0.007 | −0.030 to 0.018  | 9 of 14        |

- Holes matter a little, and it isn't just talent counted twice: the gain holds with talent squared in the model.
- Individual skills and usage overlap show no clear gain.

## Read with care

- **Seven models were compared on the same seasons,** so the best one's gain is likely a bit flattering.
- **Rosters are the season's own.** Each player is placed on the team he played most for that season, which a preseason forecast wouldn't know.
- **Talent here is a simple 3-2-1 average,** not the app's ridge projection. A better talent measure could shrink the gain further.
- **Defense is thin.** Blocks, steals and rebounds miss most of it, and position only shows up as depth.
- **Wins added assumes everyone is healthy** and ignores minutes past the eighth man.

Rerun: `cd pipelines && uv run python -m nba.fit_check` (writes `data/nba/fit_check.json`).
