# ADR-016: Game to 11 learns from data where it can, and is checked against what it never saw

**Status:** Accepted · **Date:** 2026-12-10

## Context

Review: "Improve how data-science-y / data-driven this is ... nearest neighbors or other categorization models in addition to any regression models ... This shouldn't be apparent in the application, but in the writeup and validation."

Two gaps stood out:

- **Two inputs came from simple rules.**
  - One ridge regression filled every missing stat. Missing means anything before 1983-84 that box scores didn't count: blocks, steals, turnovers and the rebound split.
  - Positions came from the database, corrected by a height rule. That rule caught 100 bigs listed as guards (#141), and nothing checked what it missed.
- **Every check was against a target the model was tuned toward.**
  - C1–C14 compare the model with real numbers or with reviews, and the weights were set until those checks passed.
  - None of them tested the model against an outcome it had never seen.

## Decision

### 1. Missing stats: ridge, corrected by nearest neighbors and boosted trees

Ridge stays the base. Two models then learn what ridge gets wrong, and their average is added to its prediction:

- k-nearest neighbors (k = 30, distance-weighted, on standardized inputs)
- gradient-boosted trees

The correction applies only where there's data to correct with. It fades out as a player-season's average distance to its 30 nearest training neighbors goes from the training rows' 90th percentile to their 99th. Bill Russell and Wilt Chamberlain sit past the 99th, so they keep ridge's line.

A season the models trained on gets its out-of-fold prediction, so the prior that shrinks a measured value never saw that value.

All three candidates were scored on the same 5 folds, grouped by player ([eval](../evals/gameto11-validation.md)):

| Imputer                       | Held-out error vs ridge, 10 stats | On the most extreme 2% of player-seasons                     |
| ----------------------------- | --------------------------------- | ------------------------------------------------------------ |
| Ridge (before)                | n/a                               | n/a                                                          |
| Plain average of all three    | 2–11% lower on every stat         | Pulled toward the middle on all 10 stats, by up to 0.21 sd   |
| **Ridge + correction (this)** | 2–12% lower on every stat         | Within ±0.07 sd on 7 of 10 stats, up to +0.17 on the other 3 |

The plain average was nearly as accurate on average, but it moved the players the app is about. Russell's imputed rim protection fell from 1.6 to 1.2 sd above his era, and the sim then had him beating Hakeem 12% of the time. Neighbors and trees can't predict past the most extreme player they trained on. On residuals, with the fade, they only bend the line where modern players are dense.

### 2. Position labels: a classifier checks the database (confident learning)

A multinomial logistic regression learns G, F or C from each player's peak ratings, height and weight. It's trained on the database's own labels, with 5-fold out-of-fold probabilities, so no player votes on his own label.

Where the height rule kept a label and the classifier gives it under 5%, the export uses the classifier's pick. Curated players are exempt.

- It agrees with the height rule on 39 of its 100 fixes, without being told the rule.
- It finds 8 labels the rule couldn't catch: a 7'3" "forward" (Hasheem Thabeet), 6'5" "centers" (Gerald Henderson, Anthony Morrow), and Steve Smith, a 6'8" shooting guard listed at center.

### 3. Validation against outcomes the model never saw

`pipelines/nba/gameto11_validate.py` writes `data/gameto11/validation.json`. The app never loads it: `copy-data.mjs` copies only `players/` and `index.json`. `packages/gameto11-engine/src/validation.test.ts` runs the checks in CI:

- **Held-out era.**
  - Fit the imputer on 1991 on, then impute 1983–1990, where every stat was recorded.
  - The truth lands within ±1 sd 67–81% of the time, against a target of 68%. The ranges are honest, and a little wide for defense.
- **Hall of Fame.**
  - Nothing in the model knows who's in the Hall.
  - Each player's strength against the typical player of his era and position separates Hall of Famers from everyone else with an AUC of 0.88, against 0.92 for peak Game Score.
  - Before 1974, where box scores are thinnest, the sim does slightly better (0.91 vs 0.90).
  - Intangibles are set to typical for this check. They're hand-rated for legends because they're legends, so leaving them in would leak the answer and inflate the AUC to 0.95.
- **Comps.**
  - Each player's 5 nearest neighbors, in peak ratings and size against his era.
  - A player's strength tracks his comps' average strength, with a rank correlation of 0.89.
  - The biggest gaps all come from inputs outside the comparison space: hand-curated athleticism (Russell, Curry, Wilt), defensive awards (Dwight Howard) and extreme size (Boban Marjanović).
- **Player types.**
  - k-means on the same space. Four types are the only stable grouping, at a subsample stability of 0.93 (adjusted Rand index).
  - The silhouette is low (0.15): styles are a continuum, and the types summarize it.
  - Random pairs make shot-makers look like they beat rim bigs 70% of the time. That's quality, not style: pairs matched on strength land between 47% and 53% in every cell.

Types and comps exist for validation and this write-up. The model doesn't use them.

### 4. Two tests that passed or failed on one random draw

- **C9: every featured player wins one game in seven.** It now recounts any pair under 0.17 at 10,000 games. Russell vs Hakeem is 0.16 over 20,000 games, but it drew 0.141 from seed 5's first 1,000.
- **C14: height alone.** It now averages three seeds, with a bar of one third, as its name always said.
  - Fixing 108 position labels made today's average center 0.8" taller and 4 lb heavier.
  - On the same model, the guard's body now wins 34.6%. Seed 14 alone had passed at 35.2%, against a bar of 0.35.

## Consequences

- Ratings move little.
  - Mean change: 0.02–0.05 sd per rating.
  - Biggest moves, up to 1.1 sd: players before 1973 whose defense and rebounding are entirely imputed. Otto Moore's rim protection goes from 1.4 to 2.5; Jerry West's offensive rebounding, which ridge had extrapolated from his scoring, from −1.6 to −0.9.
  - The data version changes, so old share links show the "older version" note.
- The export takes about two minutes. The validation script takes about four, or seconds with `--quick`.
- **Still judgment, and now measured:** game-day form.
  - Free throws are the one shot that's the same every time. Their game-to-game variation beyond chance is about 0.16 logits.
  - The model uses 0.6, so that every star wins some games (C9).
  - The write-up says so: most upset variance is a design choice, not measured form.
- **Still not learned:**
  - The engine's weights. No real 1-on-1 games exist to fit them to; C1–C14 remain the targets.
  - Athletic ratings for players who aren't curated, which still come from a formula fit on the 17 curated players. Draft combine numbers would let a model learn them; that's phase 3.

## Alternatives considered

- **Trees or neighbors alone.** They are best on average for some stats, but they flatten the legends, the same failure as the plain average.
- **Types as a model input.** At equal strength, types differ by 3 points or less. A type term would add little, and hard boundaries between types would add jumps between near-identical players.
- **Relabel every position the classifier disputes.** It's 72% accurate overall, because forwards blur into both neighbors. Only labels it's sure are wrong, and that the height rule kept, change.
