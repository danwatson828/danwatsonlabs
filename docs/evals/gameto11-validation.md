# Game to 11: learned models and validation

Game to 11's engine is hand-built, because no one has recorded real one-on-one games to fit it to. This note covers the learned models that prepare its data and the checks against outcomes it never saw.

The short version:

- Missing old-era stats are filled by ridge regression with a learned correction. It's 2–12% more accurate than ridge alone, and it doesn't drag legends toward average the way a plain model average does.
- A position classifier found 8 mislabeled players a height rule missed, including a 7'3" "forward."
- Ranked by one-on-one strength, Hall of Famers come out on top with an AUC of 0.88. The model was never told who's in.
- Similar players get similar results (rank correlation 0.89), and no playing style wins by itself.
- The ranges on filled-in stats hold up in an era they weren't fit on.

Decision: [ADR-016](../adr/016-gameto11-learned-models-and-validation.md). Data version `2026-12-10.028e05`. Figures are drawn by `pipelines/nba/gameto11_figures.py` (see [To reproduce](#to-reproduce)).

## 1. Filling in missing stats

Box scores before 1983-84 often skip blocks, steals, turnovers and the offensive/defensive rebound split. The pipeline fills them from what was recorded: points, free-throw percentage, rebounds, assists, size and position.

How it works:

1. A ridge regression makes the first guess.
2. Two models learn what ridge gets wrong: k-nearest neighbors (k = 30, distance-weighted, on standardized inputs) and gradient-boosted trees.
3. Their average correction is added to ridge's guess.
4. The correction fades out for player-seasons far from any modern one, between the 90th and 99th percentile of distance to their 30 nearest neighbors. Neighbors and trees can't predict past the most extreme player they trained on. Bill Russell and Wilt Chamberlain are past the 99th, so they keep ridge's line.

I scored three options with 5-fold cross-validation, grouped by player, on 12,660 player-seasons from 1983 on. Errors are in standard deviations of each stat's era-relative z-score.

![Two dot plots. Left: held-out error for ten stats; ridge plus a correction beats ridge alone on every stat. Right: bias on the 2% most extreme player-seasons; a plain average pulls all ten toward the middle, and the correction mostly doesn't.](../../apps/web/public/projects/gameto11/imputation.svg)

Both learned options beat ridge on every stat, and a plain average of all three models is about as accurate overall. They differ on the extremes. Take the 2% of player-seasons ridge calls most extreme, chosen without looking at the truth. The plain average pulls every stat toward the middle, by 0.03–0.21 sd. With the correction, 7 of 10 stats are within ±0.07 sd, and the worst is +0.17.

That difference shows up in the game. Under the plain average, Russell's rim protection fell from 1.6 to 1.2 sd above his era, and his chance against Hakeem fell from 16% to 12% (20,000 games). With the correction his ratings don't move.

<details>
<summary>Held-out error by stat</summary>

| Stat           | Ridge alone | Average of three | Ridge + correction |
| -------------- | ----------- | ---------------- | ------------------ |
| Offensive reb. | 0.548       | 0.488            | **0.480**          |
| Defensive reb. | 0.391       | 0.362            | **0.352**          |
| Usage          | 0.497       | 0.474            | **0.458**          |
| Blocks         | 0.729       | **0.691**        | 0.698              |
| Fouls          | 0.816       | **0.781**        | 0.785              |
| Turnovers      | 0.922       | **0.895**        | 0.896              |
| FT%            | 0.887       | 0.868            | 0.868              |
| Steals         | 0.880       | 0.862            | 0.862              |
| 2P%            | 0.967       | 0.946            | 0.947              |
| FT rate        | 0.931       | **0.913**        | 0.915              |

</details>

## 2. Are the ranges honest? A hidden era

Every filled-in stat comes with a range, and the app widens its odds when the data is thin. To check those ranges, I fit the model on 1991 on, filled in 1983–1990 as if those stats were missing, and compared with what was recorded (about 1,935 player-seasons per stat).

![Dot plot of how often the true 1983–90 value fell inside the stated ±1 sd range, for ten stats. All are between 67% and 81%, against a 68% target.](../../apps/web/public/projects/gameto11/held-out-era.svg)

A well-sized ±1 sd range holds the truth 68% of the time. These hold it 67–81% of the time, and 91–98% at ±2 sd. The ranges are honest, and a little wide for defense, which is the safe side.

<details>
<summary>Error and coverage by stat</summary>

| Stat           | Error | Average sd | Within ±1 sd | Within ±2 sd |
| -------------- | ----- | ---------- | ------------ | ------------ |
| Offensive reb. | 0.55  | 0.47       | 68%          | 91%          |
| Usage          | 0.49  | 0.45       | 68%          | 94%          |
| 2P%            | 0.99  | 0.94       | 67%          | 94%          |
| FT rate        | 0.95  | 0.91       | 69%          | 95%          |
| Turnovers      | 0.87  | 0.90       | 72%          | 96%          |
| FT%            | 0.90  | 0.86       | 72%          | 94%          |
| Fouls          | 0.75  | 0.79       | 74%          | 96%          |
| Steals         | 0.77  | 0.88       | 77%          | 98%          |
| Blocks         | 0.69  | 0.70       | 80%          | 94%          |
| Defensive reb. | 0.30  | 0.36       | 81%          | 97%          |

</details>

## 3. Positions

The database labels each player G, F or C, and some labels are wrong. A multinomial logistic regression learns position from peak ratings, height and weight, trained on those same labels. Its probabilities are out-of-fold, so no player votes on his own label. When it gives the database's label under a 5% chance, the export uses its pick instead. This is the idea behind confident learning.

It's 72% accurate across 2,120 players; forwards blur into guards and centers. It flagged 47 labels as wrong. 39 of those were among the 100 a height rule had already fixed (#141), so it found them without being told the rule. The other 8 are ones the rule couldn't catch:

| Player           | Database | Height | Now |
| ---------------- | -------- | ------ | --- |
| Gerald Henderson | C        | 6'5"   | G   |
| Brevin Knight    | F        | 5'10"  | G   |
| Alonzo Gee       | C        | 6'6"   | G   |
| Ty Lawson        | F        | 5'11"  | G   |
| Cartier Martin   | C        | 6'7"   | F   |
| Anthony Morrow   | C        | 6'5"   | G   |
| Hasheem Thabeet  | F        | 7'3"   | C   |
| Steve Smith      | C        | 6'8"   | G   |

Fixing 108 labels in all made today's average center 0.8" taller and 4 lb heavier. That matters because every size edge is measured against the average body at a player's position. A guard's body now beats a center's 34.6% of the time (C14, three seeds), down from 37.6% before the fixes.

## 4. Hall of Fame

The model has never been told who's in the Hall of Fame. Each player's strength is his chance of beating a typical player of his era and position: average skills, that position's average body, 400 games. I measured it on the 1,636 players who finished by 2019, 150 of them Hall of Famers. AUC is the chance a random Hall of Famer outranks a random non-member.

![ROC curves for picking Hall of Famers: the one-on-one sim at an AUC of 0.88 and peak Game Score at 0.92. By debut era, the sim matches or beats Game Score before 1974.](../../apps/web/public/projects/gameto11/hall-of-fame.svg)

Game Score, which summarizes the whole box score, does better overall. I'd expect that. The Hall rewards passing, team defense and titles, and a game of one-on-one rewards less of it. Before 1974, where box scores are thinnest, the sim matches or beats it, because size and filled-in defense add something the box score lacks.

The Hall of Famers the sim rates lowest are K.C. Jones, Lou Dampier, Dick McGuire, Slater Martin, Chuck Cooper, Guy Rodgers, Dennis Rodman and Bill Bradley. They got in for passing, team defense, rebounding, pioneering or ABA careers. That's the miss I'd expect.

Intangibles are set to typical for everyone in this check. They're hand-rated high for legends because they're legends. Left in, they push the AUC to 0.95, and that would be the label leaking in.

## 5. Comps: similar inputs, similar results

Each player's 5 nearest neighbors are found by his era-relative peak ratings and size. A few, across eras:

| Player  | Comps                                                                          |
| ------- | ------------------------------------------------------------------------------ |
| Hakeem  | Anthony Davis, Kareem, Kevin Garnett, David Robinson, Ewing                    |
| Curry   | Kyrie Irving, Hersey Hawkins, Terry Porter, Ray Allen, Ginóbili                |
| Jordan  | Kobe, Kawhi Leonard, LeBron, Shai Gilgeous-Alexander, Wade                     |
| Russell | Wes Unseld, Joakim Noah, Isaiah Hartenstein, Kenneth Faried, Jarred Vanderbilt |
| Jokić   | Arvydas Sabonis, Carlos Boozer, Shawn Kemp, Karl Malone, Greg Monroe           |

If the model is consistent, a player's strength should track his comps'. It does: rank correlation 0.89, with a median gap of 0.18 in log-odds.

![Scatter of each player's chance against a typical player versus his five comps' average. Points follow the diagonal; Hakeem, Shaq, Jordan and Curry sit near the top.](../../apps/web/public/projects/gameto11/comps.svg)

The biggest gaps point at inputs the comparison leaves out. Russell (+1.5), Curry (+1.2), Wilt (+1.2) and David Robinson (+1.0) have hand-entered athleticism, and their comps get a formula's. Dwight Howard (+1.3) has three Defensive Player of the Year awards his comps don't. Boban Marjanović (+1.1) is 7'4", and size reaches the sim through several channels while the comparison treats it as one number.

My first try put shot mix in the comparison space. Then every hand-rated player's nearest neighbors were other hand-rated players, and Russell's included Curry. Hand-entered shot mixes are set one by one, and everyone else's follow from position and size, so shot mix came out.

## 6. Player types

k-means on the same space, for 4 to 10 clusters. I picked k by two measures: silhouette (how well separated the clusters are) and stability (refit 20 times on random 80% samples and compare with the adjusted Rand index).

| k   | Silhouette | Stability |
| --- | ---------- | --------- |
| 4   | **0.147**  | **0.93**  |
| 5   | 0.140      | 0.88      |
| 6   | 0.128      | 0.88      |
| 7   | 0.120      | 0.78      |
| 8   | 0.113      | 0.72      |

A silhouette this low says playing styles blend into each other. Four is the grouping that comes back the same when refit, so the types summarize the continuum without pretending to split it.

![Four scatter plots of all 2,121 players on two principal-component axes, one panel per type, with stars labeled: shot-makers like Curry, rim bigs like Shaq, attacking guards like Jordan, all-around frontcourt like LeBron and Hakeem.](../../apps/web/public/projects/gameto11/player-types.svg)

| Type                  | Players | Stands out for                                     |
| --------------------- | ------- | -------------------------------------------------- |
| Shot-makers           | 595     | Threes and midrange, ball security; small          |
| Rim bigs              | 396     | Offensive boards, rim protection, finishing        |
| Attacking guards      | 473     | Steals and on-ball defense; small                  |
| All-around frontcourt | 657     | Size and defensive boards, everything near average |

Does any style win by itself? Each cell below is the row type's win rate against the column type, over 60 pairs of players.

![Two four-by-four heat maps of win rates between player types. Random pairs range from 38% to 69%. Pairs matched on strength range from 47% to 53%.](../../apps/web/public/projects/gameto11/type-matrix.svg)

With random pairs, shot-makers seem to beat rim bigs 69% of the time. Most rim bigs are role players and most shot-makers are scorers, so that's quality, not style. Matched on strength, within 0.25 in log-odds, every cell lands between 47% and 53%.

So the model has no dominant style, which a fair game needs. Its style effects work player by player, like Shaq's size against Tatum, and wash out across whole types. Real isolation data would be the way to learn matchup effects.

## 7. Game-day form, measured

The model gives each player a random good or bad night, sd 0.6 in log-odds, so every star wins some games (C9). How much does real shooting form vary from game to game?

Free throws are the one shot that's the same every time. Across 3,063 player-seasons since 1983-84 with 250+ attempts, games vary 1.03 times as much as chance alone would make them. That's a true game-to-game form of about 0.16 in log-odds. Twos and threes vary less than chance (0.95), because the mix of shots within a game hides any form there.

Real form is about a quarter of what the model uses. The rest is a design choice, and I'd rather say so than dress it up as measured.

## What this doesn't do

The engine's weights still aren't learned, because no real one-on-one games exist to fit them to. C1–C14 remain the targets, now with these checks beside them. [The sensitivity analysis](gameto11-sensitivity.md) measures which of those weights the targets actually pin down.

Athletic ratings for players who aren't hand-rated come from a formula fit on 17 players. Draft combine measurements would let a model learn them, shot zones would do the same for shot mix, and isolation play types would check one-on-one efficiency directly. That needs a data source beyond the box-score database.

## To reproduce

```
cd pipelines && uv run python -m nba.gameto11_validate <snapshot.duckdb>
cd packages/gameto11-engine && VALIDATION_REPORT=<file> npx vitest run src/validation.test.ts
cd pipelines && uv run python -m nba.gameto11_figures <file>
```

The first writes `data/gameto11/validation.json`. The second runs the checks and, with `VALIDATION_REPORT`, writes each player's strength for the figures. The third draws the figures into `apps/web/public/projects/gameto11/`.
