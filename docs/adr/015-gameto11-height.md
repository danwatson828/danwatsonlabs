# ADR-015: Game to 11 gives height less weight

**Status:** Accepted · **Date:** 2026-12-10

## Context

Review of model 0.7.0: "We're giving too much weight to height I think."

The model agreed. Take today's average guard and today's average center, give them the same athleticism and the same skills, and the center won 67% of the time on size alone. An average-rated center held an average guard to 91% of the points per possession an average guard defender allowed.

Real games point the other way. Offenses hunt bigs on switches, because one-on-one they don't stop guards. Rudy Gobert, the best switching big, allows about 0.98 points per isolation, close to the league's isolation average ([theScore](https://www.thescore.com/nba/news/3195631), [RealGM](https://basketball.realgm.com/wiretap-amp/246160/NBAs-New-Isolation-Is-Getting-Worst-Defender-Switched-Onto-Ball)).

Height enters the model six ways, each worth about 2–5 points of win probability between a guard and a center ([eval](../evals/gameto11-height.md)):

| Where                         | Weight per inch                              | Backed by                                                |
| ----------------------------- | -------------------------------------------- | -------------------------------------------------------- |
| Blocks                        | 0.06                                         | Real blocks per inch (C4)                                |
| Reach in separation           | 0.03                                         | C2: lower, and shooting stops ranking like real shooting |
| Leap at the rim, on the make  | 0.02                                         | Judgment                                                 |
| Reach on jumpers and floaters | 0.005–0.02                                   | Judgment                                                 |
| Size in post-ups              | height 0.03, weight and strength 0.05 per 10 | Judgment                                                 |
| Leap on rebounds              | 0.04                                         | Judgment, and counted twice (below)                      |

## Decision

Model 0.8.0 keeps the two weights that real data backs and changes the rest:

- **Rebounds are measured from the whole league.** A real rebound rate was earned against everyone crashing the glass, so a center's height was already in his rebounding rating. Measuring his leap edge against other centers (the usual opponent at his position) then counted it a second time against a guard. Each player's edge is now measured from his era's average body across every position. The export adds that body to each window as `field`.
- **The defender's leap at the rim and his reach on jumpers and floaters are halved.**
- **Weight and strength in post-ups double back, from 0.05 to 0.10.** A post-up is power more than length. Without this, Shaq falls below two wins in three against Tatum (C8), against the earlier review ("Shaq should win only 75% vs Tatum").
- **A new target, C14:** with the same athleticism and skills, today's average guard's body beats today's average center's 35–50% of the time. Size still counts; it no longer decides.

## Alternatives considered

- _Measure blocks from the whole league too:_ the same argument applies (a center's blocks come mostly in help, on smaller players). But the block weight is what reproduces real blocks per inch (C4): without it, simulated blocks rise with height at a third of the real rate. Kept.
- _Cut reach in separation:_ at 0.02 or below, C2 fails. Kept.
- _Rim finishing from the whole league:_ costs C2 and C8 together. Halving the weight does most of the same work.
- _Cut further:_ the binding limits are C2 and C4, both fitted to real data. Even now, an average-rated center holds an average guard to 93% of his points. The bigger remaining lever is the centers' estimated quickness, a separate question.

## Consequences

- Guards gain 1–5 points against bigs: SGA beats Towns 59% (was 55%), Iverson beats Howard 53% (48%), Magic beats Kareem 35% (31%).
- Shaq still beats Tatum 68%, and Russell vs Hakeem barely moves (17%, was 18%).
- Every outcome can change, so the minor version goes up to 0.8.0 ([ADR-012](012-gameto11-share-links-and-versions.md)). Old links replay on the new model, with the usual note.
