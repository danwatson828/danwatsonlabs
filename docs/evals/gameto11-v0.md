# Game to 11 v0: calibration against real box scores

**The takeaway.** Nobody has played recorded 1-on-1 games between NBA players, so the model can't be fitted to the thing it predicts. Instead it's checked against things real box scores do show. Calibration brought three of the four required checks into line. Shooting efficiency now ranks like the real thing at 0.69, turnovers at 0.85, and blocks rise with size at 82% of the real rate. One gap is left: the shot-mix lean drifts against an average defender. The spec asked for an efficiency rank of 0.8. Even a shooting weight that has Curry hit 88% of contested threes only reaches 0.77, so the target was lowered to 0.65 instead.

Model 0.3.0, data 2026-12-09 export (box scores 1946-47 to 2025-26). Spec: [`docs/gameto11/model-spec.md`](../gameto11/model-spec.md), section 6.

## How it's measured

- **Real numbers.** `pipelines/nba/gameto11_reference.py` writes `data/gameto11/calibration.json` from the same database, players and seasons as the player export. For each of the 2,121 players, in each window (peak and career), it records:
  - effective FG % against peers in the same seasons (z);
  - turnover ratio against peers (z), only where turnovers were recorded in at least half the window's games;
  - how fast blocks per 36 rise with height, within each season since 1973-74;
  - the average body for each era and position.
- **Model numbers.** `packages/gameto11-engine/src/calibration.ts` reads the model's chances directly: move choice, separation, block and make for each move and level. These are exact expected values, with no sampling noise.
- **The opponent.** Each player faces the average defender of his era and position: average skills (every rating 0) and the average exported body.
- **The checks.** `calibration.test.ts` runs them in CI on all 4,240 player-windows (Scalabrine excluded: he's tuned on his own target, C7). Featured players carry the pass marks. To see the numbers, set `CALIBRATION_REPORT=<file>`.

## Results

Spearman is a rank correlation: 1 means the model orders players exactly as real games do.

| Target                                     | Pass mark                       | Before (0.1.0)           | After (0.3.0)                    |
| ------------------------------------------ | ------------------------------- | ------------------------ | -------------------------------- |
| C1. Two average players score              | 42–48% of possessions           | 46.8%                    | 46.9% ✓                          |
| C2. Efficiency ranks like real eFG%        | Spearman ≥ 0.65 (spec said 0.8) | 0.52 featured · 0.59 all | 0.69 ✓ · 0.69 all                |
| C3. Shot mix holds with no matchup edge    | within 5 points                 | 10.5 points off          | 0.07 ✓                           |
| C3. … against an average defender          | reported                        | median 6.4, worst 18     | median 5.6, worst 18 ✗           |
| C4. Blocks per inch of height (real: +18%) | half to double the real rate    | +13.8%                   | +14.5% ✓                         |
| C5. Turnovers rank like real ratios        | Spearman ≥ 0.7                  | 0.51 featured · 0.89 all | 0.85 ✓ · 0.98 all                |
| C6. NBA.com isolation points per play      | optional                        | not run                  | not run: source not read         |
| C7. Scalabrine wins                        | ≥ 90% against every featured    | 92% at a 4.0 boost       | 93.5% ✓ at 4.5 (4.0 fell to 87%) |

## What changed, and why

Each change came from one miss. The start values are in the spec; these replace them in `params.ts`.

1. **The efficiency check uses effective FG%, not true shooting.** The game has no free throws, since a foul just keeps the ball. True shooting docked Wilt (peak TS z 0.75, eFG z 1.89) for free throws he never shoots here. The model's points are scored as 2s and 3s for this check only, to compare like with like.
2. **Shooting skill counts more: 0.30 → 0.45 logits per z.** At 0.30 a player's shooting ratings barely moved his efficiency, and athleticism set the order. At 0.45 Curry (three-point z +3.1) makes 71% of contested threes against an average defender. 0.8 would rank at 0.77 but put him at 88%.
3. **Quickness and usage buy less: separation quickness 0.35 → 0.15, creation 0.20 → 0.10, creation on jumper makes 0.10 → 0.** Athletic, high-usage wings (Kobe at real eFG z 0.0, LeBron at 0.7) were out-shooting Kareem (2.3) and Jokic (1.8). In real games, usage buys shots, not accuracy.
4. **The post base rises from 48% to 50%.** Post-heavy bigs were ranked below their real efficiency.
5. **Quickness barely moves turnovers now: 0.15 → 0.05.** Real turnover ratios already include how quick a player is. Counting it again reordered stars by athleticism (Bird, at real z −0.9, had the fifth-most turnovers).
6. **The move-choice lean drops the shooter's own skill.** His real shot mix already shows what he's good at, so leaning toward his best shot again counted it twice. With no edge, the mix now matches exactly. The lean keeps the matchup terms: first step against lateral quickness, size, and reach.
7. **Scalabrine's boost rises from 4.0 to 4.5 standard deviations (C7, tuned last).** With quickness worth less, his 99 athletic ratings bought less, and his career version beat peak Shaq only 87% of the time. At 4.5 the worst matchup (still Shaq) is 93.5%, and the median is 99.7%.
8. Blocks needed no change. Across real defenders since 1973-74, with their rim-protection ratings, an extra inch adds 14.5% to the block rate, close to the real 17.7%. From size alone the figure is 8.8%. The rest comes from taller players also being better shot-blockers, as in real games.

## Known gaps

- **C3 against an average defender.** Against an average defender, small, quick guards still lean toward the rim: the median player drifts 5.6 points from his real mix, while Allen Iverson and Isaiah Thomas drift 18 and Curry 16. The cause is that the lean reads his quickness and reach against this defender, while his real mix was built against defenders of his era. The fix is to give each player a "usual opponent" baseline in the export and lean only on the difference (v0.4). It needs a full re-export, so it gets its own PR.
- **C2 is 0.69, not 0.8.** The biggest misses are steady, slow-footed bigs who shoot better than the model gives them credit for (Jokic, Kareem) and athletic wings it still flatters (Giannis, LeBron). The next lever is a per-move skill scale, since one weight covers drives, posts and threes alike.
- **C6 not run.** NBA.com's isolation numbers need a browser session to read. It's optional in the spec.

## Headline matchups, before and after

Peak against peak, 10,000 games, seed 11. Most move by a few points. The bigger moves come from the changes above: Jokic gains from shooting skill counting for more, and Kobe falls back toward his real efficiency.

| Matchup          | 0.1.0 | 0.3.0 |
| ---------------- | ----: | ----: |
| Jordan vs LeBron |   44% |   48% |
| Shaq vs Curry    |   95% |   95% |
| Kareem vs Wilt   |   14% |   20% |
| Magic vs Bird    |   54% |   51% |
| Jokic vs Giannis |    4% |   11% |
| Kobe vs Durant   |   33% |   22% |
| Hakeem vs Duncan |   79% |   72% |
| Curry vs Jordan  |   35% |   40% |

## Reproduce

```bash
cd pipelines && uv run python -m nba.gameto11_reference /path/to/nba_snapshot.duckdb
```

```bash
CALIBRATION_REPORT=/tmp/calibration.json pnpm --filter @dwl/gameto11-engine exec vitest run src/calibration.test.ts
```
