# Team fit v0: what a player adds to one roster (2027-01-01)

**Takeaway:** the same player adds more wins to a thin team than a deep one, and that is what the Front Office now shows as "wins added". Roster balance (shooting, passing, rebounding and so on) helps forecast team results only a little: about 2% off the average miss. So skills and team needs are shown beside the win numbers and never added to them.

## What the app shows

- **Wins added** (`winsWithTeam` in `packages/player-model/src/fit.ts`): the drop in a team's top-8 current Game Score without the player, with everyone else moving up a spot, times 0.27 rating points per point of Game Score, times wins per rating point. It's the same strength model the trade simulation uses ([season-sim-v1.md](season-sim-v1.md), "Trades").
- **Role:** where his current Game Score ranks on the roster and at his position.
- **On/off:** this season only, with this team only, and only after 400 minutes on and 400 off. It isn't used in any number, because it depends heavily on teammates.
- **Team skills:** the top eight's per-36 stats, past seasons updated by this one, weighted by minutes and ranked 1 to 30. Ranked 21st or lower counts as a need. A strength is a skill at least 0.75 standard deviations above the average player projected for 15 minutes or more.

## This season's games

A preseason projection goes stale. So a player's Game Score here is his projection updated by this season: the projection counts as 8 games, and every game he has played counts as one. After 32 games it's one-fifth projection, four-fifths this season.

Tested on every player-season from 2002 to 2025 with 20 or more games left, using box scores from the NBA Analytics database. The weight was picked on 2002-14 and checked on 2015-25. The number is the average miss on his Game Score a game for the rest of the season, 2015-25:

| Games played | Projection only | Projection as 8 games | As 12 games | As 15 games |
| ------------ | --------------- | --------------------- | ----------- | ----------- |
| 5            | 2.144           | **1.821**             | 1.848       | 1.872       |
| 10           | 2.184           | **1.747**             | 1.761       | 1.781       |
| 20           | 2.284           | **1.661**             | 1.676       | 1.697       |
| 30           | 2.363           | **1.645**             | 1.659       | 1.675       |
| 45           | 2.533           | 1.692                 | 1.705       | 1.721       |

- Split by date instead, at New Year's, the blend misses by 1.641 and this season alone by 1.730 (2,941 player-seasons).
- Rookies, starting from what players drafted near them averaged, also do best near 8 games (2.315 to 1.916 at 10 games). By 30 games their own numbers alone do as well.
- **The projection tested is a 3-2-1 average of past seasons, not the app's ridge,** which is more accurate and may deserve a little more weight. Anywhere from 5 to 12 games moves the miss by under 0.03.
- The spread of the miss on 2015-25 is ±2.26 Game Score after 5 games, ±2.15 after 10 and ±2.05 after 20, and it stays about there. The range on a trade uses these. They come from the simpler projection too, so they may be slightly wide.
- It's used for wins added, roles, the trade lab and upgrade targets. **The season forecast still starts from preseason projections,** because it learns from team results and would count this season twice.

### Later seasons

Contract value needs the seasons after this one too. So: how much of a player's in-season change is still there later? For everyone with 30 or more games, I compared the change after 30 games with his Game Score one to four seasons on, against players with the same time in the league. Fitted on seasons through 2014, checked on updates made from 2015 on.

| Seasons ahead | Share carried, fitted | Share carried, checked | Players | Miss, projection only | Miss, with the change |
| ------------- | --------------------- | ---------------------- | ------- | --------------------- | --------------------- |
| 1             | 0.72                  | 0.80                   | 2,768   | 2.372                 | **1.995**             |
| 2             | 0.65                  | 0.81                   | 2,138   | 2.719                 | **2.407**             |
| 3             | 0.73                  | 0.76                   | 1,617   | 3.039                 | **2.731**             |
| 4             | 0.60                  | 0.78                   | 1,194   | 3.387                 | **3.080**             |

The app carries **70%** into every later season of a contract, then ages him as before. Only players still in the league with 20 or more games that year are in this test, so it says nothing about players who drop out.

### Rookies

A rookie starts at what his draft slot usually returns. His first 30 games say a lot more: about **90%** of his gap to the slot's average (after the 8-game blend) is still there later. Fitted on seasons through 2011, checked on rookies from 2012 on.

| Seasons later | Share carried, fitted | Share carried, checked | Players | Miss, slot only | Miss, with his games |
| ------------- | --------------------- | ---------------------- | ------- | --------------- | -------------------- |
| 1             | 0.96                  | 0.92                   | 399     | 2.570           | **2.058**            |
| 2             | 0.94                  | 0.93                   | 340     | 3.082           | **2.702**            |
| 3             | 0.84                  | 0.91                   | 285     | 3.458           | **3.083**            |

His contract value is the slot's value with every past pick's Game Score moved by 90% of his gap. Picks who washed out still count as zeros, so the risk stays in.

Checked in dollars (`apps/trades/lib/rookie-value.test.ts`): the curve from the 2003-12 drafts, plus each rookie season, predicting what seasons 2 to 4 returned for 378 picks from 2013-22.

|                                                | Slot only | With his rookie season |
| ---------------------------------------------- | --------- | ---------------------- |
| Typical miss                                   | $11.2M    | **$10.2M**             |
| The quarter who most beat their slot: short by | $12.8M    | **-$0.6M**             |

A single rookie's value is still off by about $10M either way. What it fixes is the lean: good rookies were priced far too low.

### Skills this season

Strengths and team skills update too, each at its own speed. For players with 50 or more games: past seasons (3-2-1) against this season's first 30 games, predicting the rest. Weights picked on 2002-14, checked on 2,456 player-seasons from 2015-25. The number is the root-mean-square miss per 36 minutes.

| Skill              | Past seasons count as | Past seasons only | This season only | Blend at the chosen weight |
| ------------------ | --------------------- | ----------------- | ---------------- | -------------------------- |
| Passing            | 12 games              | 1.011             | 0.772            | **about 0.733**            |
| Threes             | 12 games              | 0.565             | 0.457            | **about 0.430**            |
| Defensive rebounds | 24 games              | 0.918             | 0.787            | **0.725**                  |
| Offensive rebounds | 24 games              | 0.436             | 0.412            | **0.361**                  |
| Blocks             | 24 games              | 0.290             | 0.279            | **0.244**                  |
| Turnovers          | 24 games              | 0.480             | 0.454            | **0.402**                  |
| Scoring efficiency | 48 games              | 0.0424            | 0.0471           | **0.0389**                 |
| Steals             | 64 games              | 0.293             | 0.335            | **about 0.269**            |

Three things not tested: rookies start from the average rotation player instead of past seasons, minutes use the 8-game weight from Game Score, and the roster-balance test below used preseason skills.

### Should the season forecast use it? No

If a team's players are beating their projections, is the team better than its record says? After 30 games I predicted each team's margin the rest of the way from its margin so far, last season's margin and its preseason top eight, then added the change in its top eight. Fitted on 356 team-seasons from 2002-14, checked on 330 from 2015-25: the average miss was 2.85 points without it and 2.86 with it. The margin already contains how the players are playing. So the forecast keeps learning from results only.

## Does depth count?

"Wins added" says a player is worth less to a deep team, because someone better moves up. Real games can check that. In each of 11,979 games from 2016-17 to 2025-26 we know who sat, so the margin can be split into two parts: the projected Game Score sitting out, and the projected Game Score moving into the top eight to replace it. Each team's season gets its own level, and home court is taken out.

| What moves the margin              | Points per point of Game Score | 95% range (by season) |
| ---------------------------------- | ------------------------------ | --------------------- |
| Game Score sitting out             | −0.24                          | −0.27 to −0.21        |
| Game Score moving up to replace it | +0.26                          | 0.19 to 0.33          |

If depth didn't matter, the second number would be 0. If it counts in full, the two would match. The ratio is 1.08 (0.89 to 1.25), so **depth counts in full, as far as these games can tell.** Counting the replacement also fits better than ignoring him in 9 of 10 seasons. `apps/trades/lib/depth.test.ts` reruns the main result.

## Do midseason trades deliver?

Partly. I took every player who changed teams between December 10 and the end of February since 2004-05 and played at least five games for both. That changed 434 team rosters over 19 seasons (the short 2011-12, 2019-20 and 2020-21 seasons are left out). For each team I worked out the change in its top eight the way the trade lab does, then compared its margin after the moves with its margin before, holding last season's margin fixed. Teams that made no move are in as a comparison, 569 team-seasons in all.

| Points a game for each point of Game Score added   | Estimate | 95% range (by season) |
| -------------------------------------------------- | -------- | --------------------- |
| Full season, used everywhere else                  | 0.27     | –                     |
| Rest of the season after a midseason move          | 0.16     | 0.08 to 0.24          |
| The same, counting only players who'd been playing | 0.14     | 0.03 to 0.25          |

So teams got about 60% of what the players' numbers promised. The likely reasons are time to fit in, smaller roles on a new team, injuries, and sellers resting players. This test can't tell them apart. The share also isn't steady: the slope is 0.08 before 2014-15 and 0.21 since.

The trade lab now counts 60% for the rest of the season, and widens its range for how unsure that share is (±15 points). Leaving one season out at a time, the fitted slope cut the typical miss on a team's margin from 3.97 to 3.93 points and did better in 13 of 19 seasons. The full 0.27 wasn't clearly better than ignoring the trade. The gain is small because most of what a team does after a trade isn't the trade.

"Wins added over 82 games" still uses the full value. It describes a whole season on a team, and that's what the 0.27 was fitted on.

The query is `pipelines/nba/trade_check.sql`, its output is `data/nba/trade_check.json`, and `apps/trades/lib/trade-share.test.ts` refits the slope.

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
