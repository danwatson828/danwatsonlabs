# ADR-017: Game to 11 measures which judgment calls its targets pin down

**Status:** Accepted · **Date:** 2026-12-10

## Context

Review: "Improve how data-science-y / data-driven this is." ADR-016 made the inputs learned where data exists and checked the model against outcomes it never saw. That left the engine's own weights.

- No real 1-on-1 games exist to fit them to. Each weight is either calibrated (moved until a target in model spec section 6 passed) or judgment (set by reasoning, then checked against the targets).
- Both were set by hand sweeps: one weight at a time, until the tests passed. That showed that the shipped settings pass. It didn't show which targets each weight answers to, how far a weight could move with everything still passing, or how close the shipped settings sit to a band's edge.
- Without that, "judgment" in the ADRs is a claim nobody can check.

## Decision

### 1. One harness scores every target under any settings

`packages/gameto11-engine/src/sensitivity.test.ts` sets 30 weights to multiples of their shipped values and measures every target in C1–C14 (20 numbers; C6 is optional and has no data) plus V1, the Hall of Fame AUC. It uses the same players, seeds and recounts as the real tests. In CI it checks one thing: at the shipped settings, it agrees with the real tests. The analyses run on request, in shards.

The 30 weights are the ones the code calls judgment or calibrated: turnover, separation, block, make, foul, form, mental and rebound weights. Base rates, which C1 and C3 fit directly, and cosmetic values aren't included.

Each target has a scale, roughly a third to half of its band: how far counts as far for it. Effects are measured in scales, so a 0.03 change in a win rate and a 0.1 change in a rank correlation can be compared.

### 2. Screen one weight at a time, then sample all at once

- **Morris elementary effects** (Morris 1991). 10 trajectories, each moving every weight once by two thirds of its shipped value, on a grid from 0.5× to 1.5×. That's 310 runs at 2,000 games per matchup. For each weight and target: μ\*, the mean absolute effect, and σ, its spread. A high σ means the weight's effect depends on the others.
- **Latin hypercube.** 512 draws of all 30 weights at once, each from 0.75× to 1.25×, at 1,000 games per matchup. Which draws pass every target, which target fails most, and how far each weight can move among the draws that pass.
- **Linear emulators and linear programs.** The targets respond almost linearly over that range (cross-validated R² 0.79–1.0), so a regression per target predicts it from the 30 multipliers. Linear programs then find the least margin to any band edge at the shipped settings, the most margin any setting in the box gets, and the cheapest change that buys margin.

`pipelines/nba/gameto11_sensitivity.py` summarizes the runs into `data/gameto11/sensitivity.json` (not loaded by the app) and draws the chart in the eval.

### 3. Every weight gets a tier

- **Pinned:** some target moves half a scale or more per step. The targets decide the weight.
- **Nudged:** the largest effect is a fifth to half a scale. A target notices, but the weight could move a long way before it fails.
- **Free:** under a fifth of a scale on every target. Nothing measured checks it. It stays judgment, and the spec now says so.

### 4. The analysis doesn't retune

The analysis changes no weight. Its cheapest gain, rounded, was proposed separately as model 0.9.0 (#144): shooting skill 0.33 → 0.35 and the signature-move bonus 0.25 → 0.24. That pull request was closed without merging, so the game stays on 0.8.0. Moving to the most central setting would change every weight, so it isn't adopted either.

## Consequences

- The model spec lists each weight's tier, and the eval shows which target pins each one. Results: [eval](../evals/gameto11-sensitivity.md).
  - 13 weights are pinned, 10 nudged and 7 free. The free ones include every height term on the shot, which model 0.8.0 cut.
  - The shipped settings pass every target with a least margin of 0.01 scales (C10 and C2). The two changes proposed in #144, not merged, would make it 0.08.
  - The Hall of Fame AUC stays within 0.857–0.883 over all 512 sampled settings: the validation doesn't depend on the tuning.
- A new weight, or a new target, can be screened with the same harness before a hand sweep.
- The analyses take about 12 minutes on 10 cores. CI runs only the 3-second agreement check.
- **Still not learned:** the weights themselves. The targets constrain them; nothing fits them to real 1-on-1 games, because there aren't any.

## Alternatives considered

- **Sobol indices.** They split variance exactly, interactions included, but need thousands of runs per weight. Morris ranks the weights in 310 runs, and the regression on the sample (R² near 1) shows interactions are small.
- **Fit the weights by optimization.** Maximizing the least margin is easy with the emulators. But the targets were chosen to rule settings out, not to pick one, and the free weights would be set by noise. Reported, not adopted.
- **A wider range for the sample.** Already at 0.75× to 1.25×, only 1 draw in 20 passes every target. A wider box would spend most runs on settings that fail. The one-at-a-time screen covers 0.5× to 1.5×.
