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

### Follow-up review: LeBron vs Garnett

"Does LeBron beating KG 77% of the time feel right? KG was 7ft, had a great shot, and was super competitive and great on defense. What are we missing?"

- **The database lists Garnett as a guard**, along with 99 other players whose height contradicts the label (Mutombo at 7'2", Divac, Mourning, Jermaine O'Neal). The label set his usual opponent to a guard's body, so LeBron looked like a big man against him. A guard 6'9" or taller, or a center 6'4" or shorter, now goes by height.
- **Garnett wasn't hand-rated, and LeBron is.** So his 12 All-Defensive teams and Defensive Player of the Year didn't count, he had no signature move, and his athletic ratings came from a formula that marks 7-footers down. He joins the featured players with scouted ratings, his awards and his elbow turnaround jumper.
- **His clutch rating goes from 50 to 70** (owner's call: the 2008 title run outweighs passing up last shots).
- **The price:** C2 across all players drops from 0.652 to 0.646. The wrong labels had given those 100 players a size edge over their "usual" defender that happened to match their real efficiency. The bar for all players moves to 0.64. Hand-rated players stay at 0.65 (now 0.80).
- **Result:** LeBron beats Garnett 65% of the time (was 77%) and shuts him out 1.5% of the time.

## Alternatives considered

- _Measure blocks from the whole league too:_ the same argument applies (a center's blocks come mostly in help, on smaller players). But the block weight is what reproduces real blocks per inch (C4): without it, simulated blocks rise with height at a third of the real rate. Kept.
- _Cut reach in separation:_ at 0.02 or below, C2 fails. Kept.
- _Rim finishing from the whole league:_ costs C2 and C8 together. Halving the weight does most of the same work.
- _Cut further:_ the binding limits are C2 and C4, both fitted to real data. Even now, an average-rated center holds an average guard to 93% of his points. The bigger remaining lever is the centers' estimated quickness, a separate question.

## Consequences

- Guards gain 1–5 points against bigs: SGA beats Towns 59% (was 55%), Iverson beats Howard 53% (48%), Magic beats Kareem 35% (31%).
- Shaq still beats Tatum 68%, and Russell vs Hakeem barely moves (17%, was 18%).
- Every outcome can change, so the minor version goes up to 0.8.0 ([ADR-012](012-gameto11-share-links-and-versions.md)). Old links replay on the new model, with the usual note.
