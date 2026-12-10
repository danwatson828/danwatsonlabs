# Game to 11: intangibles (model 0.6.0)

**Date:** 2026-12-10 · **Decision:** [ADR-013](../adr/013-gameto11-intangibles.md) · **Spec:** [Intangibles](../gameto11/model-spec.md#intangibles)

## In short

- **LeBron still beats Garnett, about 68 games in 100, but shuts him out in about 2, down from 5.** Garnett's average score rises from 6.9 to 7.8. That's the review this answers.
- **Blowouts get rarer everywhere.** Most rated players compete harder than a typical one, so shutouts fall by a third to two-thirds across the headline matchups.
- **Skill still decides.** The greatest mind ever on a typical body wins 63 of 100 against his typical twin. A much better player still beats him 58 of 100.
- **Two typical players play exactly the same games as before.** The golden logs changed only in their version line.

## The ratings

337 players: every legend, every featured player and today's stars. 0 to 100, 50 is a typical NBA player.

| Rating          | Mean | Low                                     | High                                               |
| --------------- | ---: | --------------------------------------- | -------------------------------------------------- |
| Competitiveness |   75 | Walt Bellamy 48, Zion Williamson 50     | Jordan, Russell, Kobe, Garnett 99                  |
| Clutch          |   69 | Wilt 35, Elvin Hayes 35, Karl Malone 38 | Jordan 99, West 98, Horry, Miller and Lillard 97   |
| Aura            |   66 | role players in the mid-40s             | Jordan 99, Russell 98, Wilt, Kobe, Shaq, LeBron 97 |

Scalabrine is 90, 99 and 99, and the tale of the tape shows shamrocks, as it does for all his numbers.

Sources per row are in `data/gameto11/mental.csv`: Simmons's _The Book of Basketball_ informs 198 rows, the Bleacher Report lists about 40 each, the database's playoff shooting change 235 (as a cross-check only), and every row leans on the public record.

## Tuning

The strengths were set by hand against three questions, 4,000 games per matchup for real players and 10,000 for the fictional checks:

1. Does LeBron's shutout share against Garnett fall well under half? (Dan's example.)
2. Does a fighter cost a better player some games, but not the match? (C10)
3. Does a big skill gap survive the greatest mind ever? (C11)

| Setting (fight offense / defense / cap, clutch / aura) | LeBron shuts out KG | Legend vs twin | Better vs fighter | Much better vs legend |
| ------------------------------------------------------ | ------------------: | -------------: | ----------------: | --------------------: |
| None (0.5.0)                                           |                5.3% |            50% |               60% |                   70% |
| 0.4 / 0.25 / 6, 0.5 / 0.35 (first draft)               |                3.0% |            61% |               57% |                     — |
| 0.4 / 0.8 / 4, 0.5 / 0.35                              |                1.5% |            69% |               51% |                   52% |
| **0.3 / 0.6 / 4, 0.35 / 0.25 (chosen)**                |            **2.1%** |        **63%** |           **53%** |               **58%** |

Two things the tuning showed:

- **The defensive half of competitiveness is what stops shutouts.** Most 11-0 games are runs where the loser never touches the ball, so lifting his own shots barely helps. Cutting the leader's shots does.
- **Making fight grow with how close the leader is to 11 didn't help.** It spent the same win probability for a smaller cut in shutouts, so the rule stays simple: it grows with the deficit, up to 4 points.

## Headline matchups, before and after

Peak against peak, 4,000 games, seed 9. "Before" is model 0.6.0 with everyone typical, which plays like 0.5.0.

| Matchup                | Before | After | Shutouts by the first player, before → after |
| ---------------------- | -----: | ----: | -------------------------------------------- |
| LeBron vs Garnett      |    65% |   68% | 5.3% → 2.1%                                  |
| Duncan vs Garnett      |    63% |   66% | 4.4% → 1.4%                                  |
| Jordan vs LeBron       |    43% |   44% | 2.4% → 0.8%                                  |
| Jordan vs Kobe         |    60% |   60% | 5.4% → 2.0%                                  |
| Shaq vs Tatum          |    74% |   73% | 9.9% → 6.3%                                  |
| Curry vs Magic         |    60% |   59% | 8.0% → 4.0%                                  |
| Russell vs Wilt        |    36% |   46% | 1.2% → 0.7%                                  |
| Kareem vs Wilt         |    49% |   55% | 2.6% → 1.7%                                  |
| Karl Malone vs Barkley |    47% |   41% | 2.8% → 1.1%                                  |
| Harden vs Lillard      |    56% |   47% | 7.0% → 3.4%                                  |
| Giannis vs Jokic       |    67% |   67% | 6.3% → 3.5%                                  |
| Jordan vs Scalabrine   |     1% |    2% | —                                            |

The biggest moves are the ones the ratings are for: Russell closes most of the gap on Wilt, Lillard's late-game record flips his matchup with Harden, and Barkley gains on Malone. In the "why", competitiveness and clutch rank fourth and fifth for Russell against Wilt, and clutch is LeBron's third-biggest edge over Garnett.

## Checks

- Engine: 105 tests, including C7 (Scalabrine wins at least 90% against every featured player), C8 (Shaq beats Tatum 70–80%; every star wins at least one game in six) and the new C10–C12.
- Pipeline: the ratings file names real players, stays in 0–100, uses known sources and covers every legend and featured player.
- Browser, 375 px: the tale of the tape's "Intangibles" rows and notes for LeBron against Garnett, and the scorecard for Russell against Wilt.

## Reproduce

```bash
pnpm --filter @dwl/gameto11-engine exec vitest run src/mental.test.ts src/exported.test.ts
```
