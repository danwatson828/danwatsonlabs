# Game to 11: learned models and validation

The model was checked against outcomes it never saw. It picks out Hall of Famers with an AUC of 0.88, and players with similar numbers get similar results (rank correlation 0.89). The ranges on imputed stats hold up in an era they weren't fit on. Decision: [ADR-016](../adr/016-gameto11-learned-models-and-validation.md). Data version `2026-12-10.028e05`.

To reproduce:

```
cd pipelines && uv run python -m nba.gameto11_validate <snapshot.duckdb>
cd packages/gameto11-engine && VALIDATION_REPORT=<file> npx vitest run src/validation.test.ts
```

## 1. Filling in missing stats

Box scores before 1983-84 don't always count blocks, steals, turnovers or the rebound split. The model fills them from what was counted: points, FT%, rebounds, assists, size and position. Held-out error, 5 folds grouped by player, on 12,660 player-seasons from 1983 on, in sd of each stat's era-relative _z_:

| Stat           | Ridge (before) | Average of three | Ridge + correction (now) |
| -------------- | -------------- | ---------------- | ------------------------ |
| Offensive reb. | 0.548          | 0.488            | **0.480**                |
| Defensive reb. | 0.391          | 0.362            | **0.352**                |
| Usage          | 0.497          | 0.474            | **0.458**                |
| Blocks         | 0.729          | **0.691**        | 0.698                    |
| Fouls          | 0.816          | **0.781**        | 0.785                    |
| Turnovers      | 0.922          | **0.895**        | 0.896                    |
| FT%            | 0.887          | 0.868            | 0.868                    |
| Steals         | 0.880          | 0.862            | 0.862                    |
| 2P%            | 0.967          | 0.946            | 0.947                    |
| FT rate        | 0.931          | **0.913**        | 0.915                    |

Both learned imputers beat ridge on every stat. They differ on the players who matter most here.

Take the 2% of player-seasons ridge calls most extreme, chosen without looking at the truth. The plain average pulls every one of the 10 stats toward the middle, by 0.03–0.21 sd. With the correction, the bias is within ±0.07 sd on 7 stats and at most +0.17 on the rest.

Neighbors and trees can't predict past the most extreme player they trained on. So the correction fades out for player-seasons far from any modern one. Bill Russell and Wilt Chamberlain sit past the 99th percentile of that distance, so their numbers come from ridge's line.

Under the plain average, Russell's imputed rim protection fell from 1.6 to 1.2 sd, and the sim had him beating Hakeem 12% of the time. With the correction his ratings are unchanged, and he wins 16% (20,000 games), as before.

## 2. Are the ranges honest? A held-out era

Fit on 1991 on. Impute 1983–1990 as if those stats were missing, then compare with what was recorded (about 1,935 player-seasons per stat).

| Stat           | Error | Average sd | Truth within ±1 sd | Within ±2 sd |
| -------------- | ----- | ---------- | ------------------ | ------------ |
| Offensive reb. | 0.55  | 0.47       | 68%                | 91%          |
| Usage          | 0.49  | 0.45       | 68%                | 94%          |
| 2P%            | 0.99  | 0.94       | 67%                | 94%          |
| FT rate        | 0.95  | 0.91       | 69%                | 95%          |
| Turnovers      | 0.87  | 0.90       | 72%                | 96%          |
| FT%            | 0.90  | 0.86       | 72%                | 94%          |
| Fouls          | 0.75  | 0.79       | 74%                | 96%          |
| Steals         | 0.77  | 0.88       | 77%                | 98%          |
| Blocks         | 0.69  | 0.70       | 80%                | 94%          |
| Defensive reb. | 0.30  | 0.36       | 81%                | 97%          |

A well-sized range holds the truth 68% of the time at ±1 sd. These do, or a little better for defense, so the data-uncertainty band in the app is honest, and slightly cautious.

## 3. Positions

A classifier (multinomial logistic regression on peak ratings, height and weight) learns G, F or C from the database's own labels. Its probabilities are out-of-fold, so no player votes on his own label.

- Across 2,120 players it's 72% accurate. Forwards blur into guards and centers.
- It's sure 47 labels are wrong (under 5% for the label given). 39 of those are among the 100 the height rule fixed in #141. The classifier found them without being told the rule.
- It found 8 more the height rule couldn't, and the export now relabels them:

| Player           | Database label | Height | Now |
| ---------------- | -------------- | ------ | --- |
| Gerald Henderson | C              | 6'5"   | G   |
| Brevin Knight    | F              | 5'10"  | G   |
| Alonzo Gee       | C              | 6'6"   | G   |
| Ty Lawson        | F              | 5'11"  | G   |
| Cartier Martin   | C              | 6'7"   | F   |
| Anthony Morrow   | C              | 6'5"   | G   |
| Hasheem Thabeet  | F              | 7'3"   | C   |
| Steve Smith      | C              | 6'8"   | G   |

Fixing 108 labels in all made today's average center 0.8" taller and 4 lb heavier. On the same model, a guard's body now beats a center's 34.6% of the time (C14, three seeds). Before the first 100 fixes it was 37.6% (one seed).

## 4. Hall of Fame

The model has never been told who is in the Hall of Fame. Each player's strength is his chance of beating the typical player of his era and position: average skills, that position's average body, 400 games. It's measured on 1,636 players who finished by 2019, 150 of them Hall of Famers. AUC is the chance a random Hall of Famer outranks a random non-member.

| Debut     | Players | Hall of Famers | Sim strength | Peak Game Score |
| --------- | ------- | -------------- | ------------ | --------------- |
| 1946–1973 | 412     | 76             | **0.91**     | 0.90            |
| 1974–1995 | 718     | 56             | 0.91         | **0.94**        |
| 1996–2019 | 506     | 18             | 0.95         | **0.98**        |
| All       | 1,636   | 150            | 0.88         | **0.92**        |

Game Score summarizes the whole box score, and the Hall rewards all of it: passing, team defense, titles. A game of 1-on-1 rewards less of it, so the sim trails after 1974. Before 1974, where box scores are thinnest, the sim matches it or does better. Size and imputed defense add something the box score lacks.

The Hall of Famers the sim rates lowest (K.C. Jones, Lou Dampier, Dick McGuire, Slater Martin, Chuck Cooper, Guy Rodgers, Dennis Rodman, Bill Bradley) got in for passing, team defense, rebounding, pioneering or ABA careers. That's the expected miss, not a defect.

Intangibles are set to typical for everyone in this check. They're hand-rated for legends because they're legends. Left in, they push the AUC to 0.95, and that would be the label leaking in, not validation.

## 5. Comps: similar inputs, similar results

Each player's 5 nearest neighbors are found by peak ratings and size against his era. A few, across eras:

| Player  | Comps                                                                          |
| ------- | ------------------------------------------------------------------------------ |
| Hakeem  | Anthony Davis, Kareem, Kevin Garnett, David Robinson, Ewing                    |
| Curry   | Kyrie Irving, Hersey Hawkins, Terry Porter, Ray Allen, Ginóbili                |
| Jordan  | Kobe, Kawhi Leonard, LeBron, Shai Gilgeous-Alexander, Wade                     |
| Russell | Wes Unseld, Joakim Noah, Isaiah Hartenstein, Kenneth Faried, Jarred Vanderbilt |
| Jokić   | Arvydas Sabonis, Carlos Boozer, Shawn Kemp, Karl Malone, Greg Monroe           |

A player's strength tracks his comps' average strength, with a rank correlation of 0.89 and a median gap of 0.18 in log-odds. The biggest gaps point at inputs outside the comparison space, not at bugs:

- **Hand-curated athleticism:** Russell (+1.5), Curry (+1.2), Wilt (+1.2) and David Robinson (+1.0) are stronger than comps whose athleticism comes from a formula.
- **Defensive awards:** Dwight Howard (+1.3) has three Defensive Player of the Year awards that his comps don't.
- **Size past the data:** Boban Marjanović (+1.1) is 7'4". Size enters the sim through several channels at once, and the comparison treats it as one number.

A first try included shot mix in the comparison space. Then every hand-curated player's nearest neighbors were the other curated players: Russell's included Curry. Curated shot mixes are set by hand, and everyone else's follow from position and size. Shot mix is out of the space now.

## 6. Player types

k-means on the same space, for k from 4 to 10:

| k   | Silhouette | Stability (adjusted Rand, 20 refits on 80%) |
| --- | ---------- | ------------------------------------------- |
| 4   | **0.147**  | **0.93**                                    |
| 5   | 0.140      | 0.88                                        |
| 6   | 0.128      | 0.88                                        |
| 7   | 0.120      | 0.78                                        |
| 8   | 0.113      | 0.72                                        |

Silhouettes this low say styles are a continuum, not clusters. Four types is the grouping that comes back the same when refit, so the types summarize the continuum and don't split it.

| Type                  | Players | Stands out for                                     | Best known                         |
| --------------------- | ------- | -------------------------------------------------- | ---------------------------------- |
| Shot-makers           | 595     | Threes and midrange, ball security; small          | West, Curry, Durant, Bird          |
| Rim bigs              | 396     | Offensive boards, rim protection, finishing        | Shaq, Giannis, Duncan, Barkley     |
| Attacking guards      | 473     | Steals and on-ball defense; small                  | Jordan, Westbrook, Harden, Iverson |
| All-around frontcourt | 657     | Size and defensive boards, everything near average | Robinson, LeBron, Jokić, Hakeem    |

Who wins by style: each cell is the row type's win rate against the column type, over 60 pairs of players.

| Random pairs          | Shot-makers | Rim bigs | Attacking guards | All-around |
| --------------------- | ----------- | -------- | ---------------- | ---------- |
| Shot-makers           |             | 70%      | 61%              | 55%        |
| Rim bigs              | 39%         |          | 43%              | 48%        |
| Attacking guards      | 38%         | 57%      |                  | 40%        |
| All-around frontcourt | 44%         | 58%      | 54%              |            |

| Pairs matched on strength (within 0.25) | Shot-makers | Rim bigs | Attacking guards | All-around |
| --------------------------------------- | ----------- | -------- | ---------------- | ---------- |
| Shot-makers                             |             | 51%      | 49%              | 51%        |
| Rim bigs                                | 49%         |          | 49%              | 53%        |
| Attacking guards                        | 49%         | 53%      |                  | 52%        |
| All-around frontcourt                   | 48%         | 50%      | 47%              |            |

Random pairs make shot-makers look like they beat rim bigs 70% of the time. Most rim bigs are role players and most shot-makers are scorers, so that's quality. Matched on strength, every cell lands between 47% and 53%.

The model has no dominant style, which is what a fair game needs. It also shows the model's style effects work player by player, such as Shaq's size against Tatum's, and wash out across whole types. Learning matchup effects from real isolation data would be the way to add more.

## 7. Game-day form, measured

The model adds random game-day form, sd 0.6 in log-odds, so that every star wins some games (C9). How much does real shooting form vary from game to game?

Free throws are the one shot that's the same every time. Across 3,063 player-seasons since 1983-84 with 250+ attempts, games vary 1.03 times as much as chance alone. That's a true game-to-game form of about **0.16** in log-odds.

Twos and threes vary less than chance (0.95). The mix of shots within a game hides any form there.

So real form is about a quarter of what the model uses. The rest is a design choice, and it says so here, not dressed up as measured.

## What this doesn't do

- **The engine's weights aren't learned.** No real 1-on-1 games exist to fit them to. C1–C14 remain the targets, now with these checks beside them.
- **Athletic ratings for players who aren't curated** come from a formula fit on 17 curated players. Draft combine measurements would let a model learn them. So would shot zones for shot mix, and isolation play types for checking 1-on-1 efficiency directly. That's the next phase, and it needs a data source beyond the box-score database.
