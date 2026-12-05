# ADR-006: Player value v0 is projected Game Score per game

**Status:** Accepted · **Date:** 2026-12-05

## Context

The hub needs one number for "how good will he be next season" before it can weigh trades or contracts. The stats source ([stats-source](../data/stats-source.md)) has box scores only: no possessions, no play-by-play, no birth dates.

## Decision

- **Measure:** John Hollinger's Game Score per game. It uses only box-score columns we have, it's public and easy to explain, and one number ranks every player.
- **Model:** `packages/player-model`. Per-minute rates from the last three seasons weighted 3-2-1, plus 500 minutes of league-average play; minutes per game and games are projected separately. The app only shows results.
- **Bar to ship:** the backtest must beat "repeat last season" (a test enforces it). Ranges come from the backtest's 10th and 90th percentile errors.

## Results

Projecting 2025-26 from 2023-24 and 2024-25, 335 players with 500+ minutes: mean absolute error 2.28 Game Score per game, vs 2.35 for last season repeated (3% better). The error range runs from −3.0 to +4.1 (skewed: the model under-projects players who improve). Details: [evals](../evals/nba-projections-v0.md).

## Consequences

- The edge over the baseline is small. Next: an age curve (needs birth dates), more history for the weights, and a measure that values defense better.
- No dollar value yet: there's no salary source. Contract value waits on contracts-source.
- Game Score favors scorers and doesn't see most defense. The page says what it counts.
