# Game to 11: which judgment calls the targets pin down

The engine has 30 weights that were set by hand. I tested each one alone, then sampled all 30 at once. 13 are pinned by a target, 10 only nudge one, and 7 move nothing the targets measure. Those seven are still judgment, and the spec now says which ones they are.

The shipped settings pass every target, but two only just: C10 and C2's all-player rank. Raising shooting skill 6% and lowering the signature-move bonus 4% gives the closest target eight times the margin, and model 0.9.0 ships that. The Hall of Fame check stays between 0.86 and 0.88 across all 512 sampled settings, so the tuning didn't produce it.

Decision: [ADR-017](../adr/017-gameto11-sensitivity.md). Model 0.8.0, data version `2026-12-10.028e05`.

To reproduce (about 12 minutes on 10 cores; run each shard `i` from 0 to 9, in parallel):

```
cd packages/gameto11-engine
SENSITIVITY=morris TRAJECTORIES=10 GAMES=2000 SHARD=i SHARDS=10 OUT=<dir>/morris-i.json npx vitest run src/sensitivity.test.ts
SENSITIVITY=sample SAMPLES=512 GAMES=1000 SHARD=i SHARDS=10 OUT=<dir>/sample-i.json npx vitest run src/sensitivity.test.ts
cd ../../pipelines && uv run python -m nba.gameto11_sensitivity <dir>
```

## 1. What was varied, and what was measured

**30 weights**, each as a multiple of its shipped value. These are the ones `params.ts` calls judgment or calibrated:

| Step         | Weights                                                                                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Turnovers    | ball security, quickness gap, weak handle, strong handle                                                                            |
| Move choice  | signature-move bonus (how often)                                                                                                    |
| Getting open | quickness gap, shot creation, weak handle, strong handle, sagging off a non-shooter, on-ball defense, reach                         |
| Blocks       | rim protection, leap gap                                                                                                            |
| Makes        | shooting skill, size on open shots, signature move (how well), proven shot-maker, rim leap, post height, post weight, post strength |
| Fouls, form  | drawing fouls, game-day form spread                                                                                                 |
| Intangibles  | fight on offense, fight on defense, clutch, aura                                                                                    |
| Rebounds     | skill, leap gap                                                                                                                     |

Base rates (fitted directly by C1 and C3) and cosmetic values aren't varied.

**20 target numbers** from C1–C14 (C6 is optional and has no data), each with the band the real tests use and a scale: how far counts as far for it, about a third to half of the band. Every effect below is in these scales, so a win rate and a rank correlation can be compared. Plus **V1**, the Hall of Fame AUC from the [validation eval](gameto11-validation.md), which no target uses.

| Target                                        | Band               | Scale        |
| --------------------------------------------- | ------------------ | ------------ |
| C1 average vs average, share of possessions   | 0.42–0.48          | 0.06         |
| C2 shooting rank (featured / all)             | ≥ 0.65 / 0.64      | 0.1          |
| C2 shooting slope                             | 0.25–1             | 0.25         |
| C2 worst overshoot                            | < 0.2              | 0.05         |
| C3 shot-mix gap                               | < 0.05             | 0.05         |
| C4 blocks per inch, sim ÷ real                | 0.5–2              | 0.5          |
| C5 turnover rank (featured / all)             | ≥ 0.7              | 0.1          |
| C7 Scalabrine's worst                         | ≥ 0.9              | 0.05         |
| C8 Shaq vs Tatum                              | 0.65–0.8           | 0.075        |
| C9 worst underdog                             | ≥ 1/7              | 0.05         |
| C10 shutouts vs a fighter, ratio / still wins | < 0.6 / > 0.5      | 0.2 / 0.05   |
| C11 beats a legend mind / legend mind vs twin | > 0.55 / 0.58–0.72 | 0.05 / 0.07  |
| C12 LeBron vs Garnett / LeBron's shutouts     | > 0.6 / < 0.03     | 0.05 / 0.015 |
| C13 Gilgeous-Alexander vs Towns               | 0.52–0.65          | 0.065        |
| C14 guard body vs center body                 | 1/3–0.5            | 0.08         |

The harness uses the real tests' players, seeds and recounts. In CI it checks that it agrees with them at the shipped settings.

## 2. One at a time: Morris screening

Ten trajectories. Each starts at a random point on a grid from 0.5× to 1.5× every weight, then moves one weight at a time by two thirds of its shipped value until all 30 have moved. That's 310 runs at 2,000 games per matchup. A weight's effect on a target is the change per step, in the target's scale. μ\* is the mean absolute effect, and σ is how much it varies from one starting point to another.

![Ranked bars: each weight's largest effect on any target. Shooting skill is highest at 2.68 scales; drawing fouls is lowest at 0.06.](gameto11-sensitivity.svg)

| Tier       | Weight                        | Target it moves most (μ\*)        | Next (μ\*)                        |
| ---------- | ----------------------------- | --------------------------------- | --------------------------------- |
| **Pinned** | Shooting skill                | C11 beats a legend mind (2.68)    | C2 worst overshoot (2.65)         |
|            | Fight on defense              | C11 beats a legend mind (1.63)    | C10 still wins (1.18)             |
|            | Weak handle, turnovers        | C8 Shaq vs Tatum (1.60)           | C9 worst underdog (0.33)          |
|            | Game-day form spread          | C9 worst underdog (1.13)          | C11 legend mind vs twin (1.05)    |
|            | Proven shot-maker             | C11 beats a legend mind (1.00)    | C13 SGA vs Towns (0.89)           |
|            | Weak handle, getting open     | C8 Shaq vs Tatum (0.89)           | C9 worst underdog (0.24)          |
|            | Clutch                        | C11 beats a legend mind (0.72)    | C11 legend mind vs twin (0.45)    |
|            | Rim protection                | C9 worst underdog (0.69)          | C4 blocks per inch (0.48)         |
|            | Signature move, how well      | C2 worst overshoot (0.61)         | C2 shooting rank, featured (0.58) |
|            | Rebounding skill              | C13 SGA vs Towns (0.58)           | C12 LeBron vs Garnett (0.47)      |
|            | Ball security                 | C13 SGA vs Towns (0.56)           | C5 turnover rank, featured (0.37) |
|            | Aura                          | C11 beats a legend mind (0.53)    | C11 legend mind vs twin (0.39)    |
|            | Quickness gap, turnovers      | C5 turnover rank, featured (0.50) | C13 SGA vs Towns (0.19)           |
| **Nudged** | Fight on offense              | C11 beats a legend mind (0.48)    | C10 still wins (0.34)             |
|            | Post weight                   | C13 SGA vs Towns (0.42)           | C9 worst underdog (0.40)          |
|            | Quickness gap, getting open   | C13 SGA vs Towns (0.37)           | C12 LeBron vs Garnett (0.22)      |
|            | Leap gap, blocks              | C13 SGA vs Towns (0.36)           | C8 Shaq vs Tatum (0.33)           |
|            | Leap gap, rebounds            | C14 guard vs center body (0.32)   | C8 Shaq vs Tatum (0.29)           |
|            | Signature move, how often     | C12 LeBron vs Garnett (0.31)      | C2 worst overshoot (0.22)         |
|            | Reach, getting open           | C14 guard vs center body (0.28)   | C13 SGA vs Towns (0.27)           |
|            | On-ball defense, getting open | C7 Scalabrine's worst (0.27)      | C9 worst underdog (0.15)          |
|            | Strong handle, getting open   | C12 LeBron vs Garnett (0.26)      | C13 SGA vs Towns (0.24)           |
|            | Post strength                 | C12 LeBron vs Garnett (0.21)      | C9 worst underdog (0.09)          |
| **Free**   | Leap gap at the rim           | C14 guard vs center body (0.17)   | C13 SGA vs Towns (0.11)           |
|            | Strong handle, turnovers      | C12 LeBron vs Garnett (0.13)      | C9 worst underdog (0.08)          |
|            | Sagging off a non-shooter     | C2 worst overshoot (0.12)         | C11 beats a legend mind (0.11)    |
|            | Post height                   | C13 SGA vs Towns (0.12)           | C8 Shaq vs Tatum (0.09)           |
|            | Shot creation, getting open   | C9 worst underdog (0.10)          | C12 LeBron vs Garnett (0.08)      |
|            | Size on open shots            | C13 SGA vs Towns (0.08)           | C8 Shaq vs Tatum (0.05)           |
|            | Drawing fouls                 | C8 Shaq vs Tatum (0.06)           | C13 SGA vs Towns (0.05)           |

What it shows:

- **Shooting skill is the most tightly held weight.** It moves C2 and C11 hardest, and in opposite directions. More skill ranks shooters better (C2) but overshoots real shooting (also C2) and makes a legend mind matter less (C11). That's the trade the shipped 0.33 was set on: 0.45 ranked shooters well but overshot.
- **C8, Shaq vs Tatum, is about the handle.** A weak handle, on turnovers and on getting open, is what lets a skilled wing win some. That was the intent in model 0.4.0 ("Shaq can't dribble"), and now it's measured.
- **Game-day form pulls two targets apart.** More spread means more upsets (C9 up) but less edge for a legend mind (C11 down). Among the sampled settings that pass, it never goes below 1.01× its shipped value. The targets ask for at least as much noise as ships, while measured free-throw form is about a quarter of it ([validation eval](gameto11-validation.md#7-game-day-form-measured)). C9 is why.
- **Height on the shot no longer moves any target.** Post height, the leap gap at the rim, and the defender's size on open shots are all free. Model 0.8.0 cut them after the review "we're giving too much weight to height." C14 (height alone) now answers to the leap gap on rebounds and reach, which are only nudged.
- **Seven weights are free.** Leap at the rim, strong handle on turnovers, sagging off a non-shooter, post height, shot creation, size on open shots and drawing fouls each move every target less than a fifth of a scale. Nothing measured checks them. C6, published isolation numbers, could check sagging, drawing fouls and creation if that source becomes readable.
- **Effects are steady.** σ is under half of μ\* for 70 of the 88 weight–target pairs where μ\* is 0.2 or more. Two exceptions: the quickness gap on C5 (μ\* 0.50, σ 0.35), and anything on C9. C9 is a minimum over 120 pairs, so which pair is worst changes from one setting to the next.

## 3. All at once: 512 sampled settings

A Latin hypercube: 512 draws of all 30 weights at once, each from 0.75× to 1.25×, at 1,000 games per matchup.

- **25 of 512 (4.9%) pass every target.** Most draws fail at least one target, even though no weight moves more than 25%.
- **Which targets fail.** C10 still wins (passes in 51% of draws), C11 legend mind vs twin (57%), C2 shooting rank for all players (59%), C2 worst overshoot (65%), C9 worst underdog (67%), C14 (71%), C11 beats a legend mind (73%), C8 (87%). The rest pass in 97% or more, and C1, C3, C5, C2's featured rank and slope, and C10's shutout ratio never fail.
- **The most common single failure is C2's overshoot.** In 56 draws it's the only target that fails. Next is C2's all-player rank, in 17.
- **The response is nearly linear.** A linear regression on the 30 multipliers explains 83–100% of each target's variance (R² 0.83 for C7 and C12, 1.0 for C2's slope and C4), so effects add up and interactions are small. The rest is mostly game-to-game noise.

How far each weight can move with everything passing (5th–95th percentile among the 25 that pass). The tightest:

| Weight                    | Range       |
| ------------------------- | ----------- |
| Shooting skill            | 0.95×–1.12× |
| Game-day form spread      | 1.01×–1.23× |
| Proven shot-maker         | 0.79×–1.09× |
| Sagging off a non-shooter | 0.81×–1.12× |
| Fight on defense          | 0.78×–1.11× |
| Fight on offense          | 0.77×–1.12× |

The rest span most of the 0.75×–1.25× box. With 25 passing draws these percentiles are rough. Sagging looks tight here, but it moves no target much in the screen, so its range is likely chance. Shooting skill and form are tight in both.

## 4. How much room the shipped settings have

A linear model of each target (cross-validated R² 0.79–1.0) and linear programs over the box:

- **At the shipped settings, the least margin is 0.01 scales.** C10's "still wins" sits at 0.5005 against a bar of 0.5 (4,000 games), and C2's all-player rank at 0.644 against 0.64. Every weight was set by hand sweeps that stopped once tests passed, so this is what you'd expect.
- **The most margin any setting in the box gets is 0.23 scales**, and getting there moves nearly every weight to an edge.
- **The cheapest gain:** shooting skill 1.067× and the signature-move bonus on makes 0.967×. That's 0.07 scales, six times the shipped margin. Measured in the real harness at 4,000 games:

| Target                    | Shipped | Adjusted | Band      |
| ------------------------- | ------- | -------- | --------- |
| C10 still wins vs fighter | 0.501   | 0.507    | > 0.5     |
| C2 shooting rank, all     | 0.644   | 0.649    | ≥ 0.64    |
| C2 worst overshoot        | 0.183   | 0.196    | < 0.2     |
| C11 beats a legend mind   | 0.572   | 0.590    | > 0.55    |
| C11 legend mind vs twin   | 0.709   | 0.709    | 0.58–0.72 |
| C14 guard vs center body  | 0.350   | 0.350    | 1/3–0.5   |

Every target still passes. The overshoot becomes the closest at 0.07 scales. Model 0.9.0 ships a rounded version: shooting skill 0.35 (1.06×) and signature move 0.24 (0.96×). Its least margin is 0.081 at 4,000 games, and well-known matchups move 0.6 points or less (#144). Everything else in this note is measured on 0.8.0.

## 5. The Hall of Fame check doesn't depend on the tuning

- **V1's AUC stays between 0.857 and 0.883 across all 512 settings,** and between 0.865 and 0.879 across the 25 that pass. Those runs use 200 games per player. At the shipped settings and 800 games per player it reads 0.885.
- **No weight moves it much.** The largest Morris effect is the proven shot-maker bonus, +0.011 AUC per step. Game-day form's spread is −0.005 (more noise blurs everyone toward average) and rebounding skill −0.004.
- So the model's agreement with the Hall of Fame comes from the ratings, not from where the judgment weights sit.

## What this doesn't do

- **A multiplier can't move a weight that is zero.** Shot creation on jumpers is 0 since calibration and isn't varied.
- **Noise.** Win rates at 1,000 games move about ±1.5 points. The lowest R² values, C7 and C12 near 0.8, are partly noise.
- **Free doesn't mean it doesn't matter.** It means nothing measured checks it. Drawing fouls changes the play-by-play even if no target notices.
- **It doesn't fit the weights.** No real 1-on-1 games exist. This measures which weights the targets constrain, and how tightly.
