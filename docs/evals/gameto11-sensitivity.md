# Game to 11: which judgment calls the targets pin down

The engine has 30 weights I set by hand, because there are no real one-on-one games to fit them to. Instead, 14 calibration targets (C1–C14 in the [model spec](../gameto11/model-spec.md)) check the model against real box scores and reviews. This note asks which weights those targets actually constrain.

The short version:

- 13 weights are pinned by a target, 10 only nudge one, and 7 move nothing the targets measure. Those seven are still judgment, and the spec now names them.
- Shooting skill is held tightest. Among settings that pass everything, it stays within 5% below and 12% above where I set it.
- The shipped settings pass every target, but two only just. A two-weight change gives eight times the room. It was proposed as model 0.9.0 (#144) and not merged, so this note and the game are on model 0.8.0.
- The Hall of Fame check stays between 0.86 and 0.88 across 512 random settings, so the tuning didn't produce it.

Decision: [ADR-017](../adr/017-gameto11-sensitivity.md). Model 0.8.0, data version `2026-12-10.028e05`.

## 1. What was varied, and what was measured

I varied 30 weights, each as a multiple of its shipped value. They're the ones `params.ts` calls judgment or calibrated, from every step of a possession: turnovers, picking a move, getting open, blocks, makes, fouls, form, intangibles and rebounds. Base rates, which C1 and C3 fit directly, and cosmetic values stay fixed.

I measured 20 numbers from the targets. Each has the band the real tests use and a scale: how far counts as far for that number, about a third to half of its band. Every effect below is in these scales, so a win rate and a rank correlation can be compared. I also tracked V1, the Hall of Fame AUC from the [validation eval](gameto11-validation.md), which no target uses.

The harness uses the real tests' players, seeds and recounts, and CI checks that it agrees with them at the shipped settings.

<details>
<summary>The 30 weights, by step</summary>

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

</details>

<details>
<summary>The 20 target numbers, with bands and scales</summary>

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

C6, published isolation numbers, is optional and has no data.

</details>

## 2. One at a time: Morris screening

Morris screening is a cheap way to rank inputs when each run is expensive. Start at a random setting, move one weight at a time, and record how far each move shifts each target. Repeat from several starting points.

I ran ten trajectories. Each starts at a random point on a grid from 0.5× to 1.5× every weight, then moves one weight at a time by two thirds of its shipped value until all 30 have moved. That's 310 runs at 2,000 games per matchup. For each weight and target, μ\* is the average size of the shift, and σ is how much it varies between starting points.

![Ranked bars of how far each of 30 weights moves the target it affects most, colored by tier. Shooting skill is highest at 2.68 scales. Seven weights, including drawing fouls, move every target less than 0.2.](../../apps/web/public/projects/gameto11/sensitivity-weights.svg)

I sorted weights into tiers by their largest μ\*: pinned at 0.5 or more, nudged from 0.2, and free below 0.2. What stands out:

Shooting skill is the most tightly held weight, and it's a trade-off. It moves C2 and C11 hardest, in opposite directions. More skill ranks shooters better (C2) but overshoots real shooting (also C2) and makes a legend mind matter less (C11). That's the trade the shipped 0.33 was set on: 0.45 ranked shooters well but overshot.

Shaq vs Tatum (C8) is about the handle. A weak handle, on turnovers and on getting open, is what lets a skilled wing win some. That was the intent in model 0.4.0 ("Shaq can't dribble"), and now it's measured.

Game-day form pulls two targets apart. More spread means more upsets (C9 up) but less edge for a legend mind (C11 down). Among the sampled settings that pass, it never goes below 1.01× its shipped value. So the targets ask for at least as much noise as ships, while measured free-throw form is about a quarter of it ([validation eval](gameto11-validation.md#7-game-day-form-measured)). C9 is why.

Height on the shot no longer moves any target. Post height, the leap gap at the rim and the defender's size on open shots are all free. Model 0.8.0 cut them after a review said "we're giving too much weight to height." C14, height alone, now answers to the leap gap on rebounds and to reach, which are only nudged.

The seven free weights are leap at the rim, strong handle on turnovers, sagging off a non-shooter, post height, shot creation, size on open shots and drawing fouls. Nothing measured checks them. C6, published isolation numbers, could check sagging, drawing fouls and creation if that source becomes readable.

Effects are steady. σ is under half of μ\* for 70 of the 88 weight–target pairs where μ\* is 0.2 or more. The exceptions are the quickness gap on C5 (μ\* 0.50, σ 0.35) and anything on C9. C9 is a minimum over 120 pairs, so which pair is worst changes from one setting to the next.

<details>
<summary>Every weight's two largest effects</summary>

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

</details>

## 3. All at once: 512 random settings

The screen moves one weight at a time. To see what happens when they all move together, I drew 512 settings from a Latin hypercube, each weight between 0.75× and 1.25×, at 1,000 games per matchup.

![Bars of the share of 512 random settings that pass each target. Eight targets pass less than 90% of the time, led by C10, a better shooter still beating a fighter, at 51%.](../../apps/web/public/projects/gameto11/sensitivity-pass.svg)

Only 25 of 512 (4.9%) pass every target, even though no weight moves more than 25%. The most common single failure is C2's overshoot: in 56 draws it's the only target that fails. Next is C2's all-player rank, in 17.

The response is nearly linear. A linear regression on the 30 multipliers explains 83–100% of each target's variance (R² 0.83 for C7 and C12, 1.0 for C2's slope and C4), so effects mostly add up and interactions are small. What's left is mostly game-to-game noise.

How far can each weight move with everything still passing? Here are the tightest, as 5th–95th percentiles among the 25 passing draws:

| Weight                    | Range       |
| ------------------------- | ----------- |
| Shooting skill            | 0.95×–1.12× |
| Game-day form spread      | 1.01×–1.23× |
| Proven shot-maker         | 0.79×–1.09× |
| Sagging off a non-shooter | 0.81×–1.12× |
| Fight on defense          | 0.78×–1.11× |
| Fight on offense          | 0.77×–1.12× |

The rest span most of the 0.75×–1.25× box. With only 25 passing draws these percentiles are rough. Sagging looks tight here but moves no target much in the screen, so its range is likely chance. Shooting skill and form are tight in both.

## 4. How much room the shipped settings have

Using a linear model of each target (cross-validated R² 0.79–1.0) and linear programs over the box:

At the shipped settings, the least margin is 0.01 scales. C10's "still wins" sits at 0.5005 against a bar of 0.5 (4,000 games), and C2's all-player rank at 0.644 against 0.64. I set every weight by hand, stopping once the tests passed, so a thin margin is what you'd expect.

The most margin any setting in the box gets is 0.23 scales, and getting there moves nearly every weight to an edge. The cheapest gain is shooting skill at 1.067× and the signature-move bonus on makes at 0.967×. That's 0.07 scales, six times the shipped margin. Measured in the real harness at 4,000 games:

| Target                    | Shipped | Adjusted | Band      |
| ------------------------- | ------- | -------- | --------- |
| C10 still wins vs fighter | 0.501   | 0.507    | > 0.5     |
| C2 shooting rank, all     | 0.644   | 0.649    | ≥ 0.64    |
| C2 worst overshoot        | 0.183   | 0.196    | < 0.2     |
| C11 beats a legend mind   | 0.572   | 0.590    | > 0.55    |
| C11 legend mind vs twin   | 0.709   | 0.709    | 0.58–0.72 |
| C14 guard vs center body  | 0.350   | 0.350    | 1/3–0.5   |

Every target still passes, and the overshoot becomes the closest at 0.07 scales. A rounded version, shooting skill 0.35 (1.06×) and signature move 0.24 (0.96×), has a least margin of 0.081 at 4,000 games and moves well-known matchups 0.6 points or less. It was proposed as model 0.9.0 (#144) and not merged. The game still runs 0.8.0.

## 5. The Hall of Fame check doesn't depend on the tuning

V1's AUC stays between 0.857 and 0.883 across all 512 settings, and between 0.865 and 0.879 across the 25 that pass. Those runs use 200 games per player. At the shipped settings and 800 games per player it reads 0.885.

No weight moves it much. The largest Morris effect is the proven shot-maker bonus, +0.011 AUC per step. Game-day form's spread is −0.005, since more noise blurs everyone toward average, and rebounding skill −0.004. So the model's agreement with the Hall of Fame comes from the ratings, not from where the judgment weights sit.

## What this doesn't do

It doesn't fit the weights. No real one-on-one games exist, so this measures which weights the targets constrain, and how tightly.

A multiplier can't move a weight that's zero. Shot creation on jumpers has been 0 since calibration and isn't varied.

Win rates at 1,000 games move about ±1.5 points by chance. The lowest R² values, C7 and C12 near 0.8, are partly that noise.

Free doesn't mean it doesn't matter. It means nothing measured checks it. Drawing fouls changes the play-by-play even if no target notices.

## To reproduce

About 12 minutes on 10 cores. Run each shard `i` from 0 to 9, in parallel:

```
cd packages/gameto11-engine
SENSITIVITY=morris TRAJECTORIES=10 GAMES=2000 SHARD=i SHARDS=10 OUT=<dir>/morris-i.json npx vitest run src/sensitivity.test.ts
SENSITIVITY=sample SAMPLES=512 GAMES=1000 SHARD=i SHARDS=10 OUT=<dir>/sample-i.json npx vitest run src/sensitivity.test.ts
cd ../../pipelines && uv run python -m nba.gameto11_sensitivity <dir>
uv run python -m nba.gameto11_figures <validation report>
```

The summary goes to `data/gameto11/sensitivity.json`, and the figures to `apps/web/public/projects/gameto11/` (the last step also needs the report from the [validation eval](gameto11-validation.md#to-reproduce)).
