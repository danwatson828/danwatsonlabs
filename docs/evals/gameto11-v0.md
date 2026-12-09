# Game to 11 v0: calibration against real box scores

**The takeaway.** Nobody has played recorded 1-on-1 games between NBA players, so the model can't be fitted to the thing it predicts. Instead it's checked against things real box scores do show. Model 0.5.0 passes every required check, and Shaq no longer beats Tatum every time: he wins 75 of 100, down from 99.8. Each player now has a good or bad night, so a star always wins some games. The fix counts each player's size once instead of twice, and adds what box scores can't see: Shaq can't dribble into a move from the check, and a defender can sag off him because he can't shoot. Players who aren't hand-rated, like Tatum, now get athleticism in line with how good they were. It also made shooting skill worth less per point, after a new level check found it was worth two to three times what it is in real games.

Model 0.5.0, data 2026-12-09 export (box scores 1946-47 to 2025-26). Spec: [`docs/gameto11/model-spec.md`](../gameto11/model-spec.md), sections 5 and 6. The 0.4.0 and 0.3.0 calibrations are kept below it for the record.

## Model 0.5.0: every star wins some

**The problem.** The third review: Shaq should beat Tatum only 75% of the time, and a superstar should always win some games. 0.4.0 had Shaq at 83%, and the most lopsided featured matchups near 87–13.

**What changed.** Game-day form. At the start of each game, each player draws one number from a normal with standard deviation 0.6 logits, and it moves every one of his make chances for the whole game. A player who makes half his shots makes about 35% on a cold night and 65% on a hot one (one standard deviation). The draw comes from the game stream, so links still replay exactly. The 0.6 is judgment, set so Shaq against Tatum lands at 75%. Real players do have good and bad nights, and a game to 11 is short enough for one to decide it.

**What it does.** It pulls every matchup toward a coin flip, the lopsided ones most. C1–C5 read the chances before form, so they don't move (table below, 0.4.0 column). Scalabrine's worst featured matchup is 96%. A new check: in every pair of featured players (Tatum included), the underdog wins at least one game in six. The worst is Hakeem against Tatum, 20%.

| Matchup          | 0.4.0 | 0.5.0 |
| ---------------- | ----: | ----: |
| Shaq vs Tatum    |   83% |   75% |
| Jordan vs LeBron |   38% |   42% |
| Shaq vs Curry    |   44% |   45% |
| Kareem vs Wilt   |   47% |   47% |
| Magic vs Bird    |   47% |   49% |
| Jokic vs Giannis |   29% |   34% |
| Kobe vs Durant   |   28% |   36% |
| Hakeem vs Duncan |   76% |   69% |
| Curry vs Jordan  |   59% |   57% |
| Shaq vs Durant   |   52% |   51% |
| Shaq vs Jordan   |   60% |   58% |

**Known gap.** Form is one number for the whole game, on makes only. Real streaks within a game (the hot hand) are left out, as before.

## Model 0.4.0: Shaq against Tatum

**The problem.** Peak Shaq beat peak Tatum 998 times in 1,000. Shaq scored on 87% of his shots against Tatum, 97% of his post-ups, and blocked 27% of Tatum's drives. Real 1-on-1 says Tatum wins some: Shaq can't dribble well, and he can't punish a defender who plays off him.

**What was wrong, and what changed.** Details and weights are in the spec, section 5.

1. **Size counted twice.** Shaq's finishing rating already describes him against the centers he usually faced. The model then added his whole size edge over Tatum on top. Now every edge is measured from each player's usual opponent: the average body for his era and position, written into each player's file. Against his usual opponent a player has no edge at all, and plays his real shot mix exactly (C3, which used to drift up to 18 points).
2. **Ball handling, new.** Every possession starts at the check, so every move starts off the dribble. A poor handle (below 50) costs turnovers and open looks; a great one helps only a little. Featured players' handles are judgment (Shaq 25, Curry 97); everyone else's are estimated from height, assists and usage.
3. **Defenders sag off poor shooters.** The lane gets crowded and the jumper open. Post-ups aren't affected.
4. **A smothered drive or post-up needs touch.** It never reaches the rim, so it's finished like a floater, with the shooter's touch as well as his finishing.
5. **Players lean toward what works.** Move choice now weighs each move by how much better or worse it works against this defender than against the usual one. Tatum shoots more jumpers over Shaq and drives into him less.
6. **Shooting skill was worth too much.** A new level check (C2, level) compares simulated effective FG % with the real thing, not only the ranks. At 0.45 logits per standard deviation, Curry made 69% of contested threes against an average defender. 0.33 keeps the ranks and halves the overshoot. Quickness and creation in separation came down by the same third, so the balance C2 found holds.
7. **Smaller judgment weights.** Post size and rim leap halved; foul drawing 0.25 → 0.15, because free-throw rate counts intentional fouls on poor free-throw shooters, and a foul here only gives the ball back.
8. **Estimated athleticism counts how good a player was.** Changes 1–7 got the matchup to 91%, and the second review said that's still too high. Part of the reason was Tatum: the formula for players who aren't hand-rated gave him an average player's athleticism (first step 52, handle 49). The 15 hand-rated stars sat 19–26 points above that formula on every rating. Adding 9 points per standard deviation of Game Score, fitted on those 15, closes the average gap to 2–3 points. Tatum's first step is now 62 and his handle 59.
9. **The back-down is all dribbling.** A post-up starts at the check, 20 feet out, so it needs the whole handle, not half. The poor-handle penalties went up with it: open looks 0.5 → 0.8 per 10 points below average, turnovers 0.35 → 0.4.

Also tried and dropped: finishing contested post-ups partly with midrange touch. It moved the matchup by less than a point and pushed the C2 rank below its mark.

**Where it lands.** The usual opponent and ball handling took the matchup from 99.8% to 97.6%. The smaller weights, the sag and the touch rule took it to 91%, and changes 8 and 9 to 83%. Make-it-take-it turns a small edge per possession into a much bigger edge per game. Tatum's own record keeps it there: at his peak he finished and shot threes about as efficiently as an average player of his era (+0.25 and +0.14 standard deviations). His value was creating shots. Rating his shooting above that record would push Shaq lower, but it would also make Shaq a clear underdog to Curry and Durant.

| Check                                      | Pass mark                            | 0.3.0                | 0.4.0                 |
| ------------------------------------------ | ------------------------------------ | -------------------- | --------------------- |
| C1. Two average players score              | 42–48% of possessions                | 46.9% ✓              | ✓                     |
| C2. Efficiency ranks like real eFG%        | Spearman ≥ 0.65, handle held average | 0.69 · 0.69 all      | 0.79 ✓ · 0.66 all ✓   |
| C2. … with handle as it is                 | reported                             | n/a                  | 0.62 · 0.41 all       |
| C2, level. Sim eFG per point of real eFG   | under 1                              | not measured         | 0.51 ✓                |
| C2, level. Worst featured player vs real   | under 20 points ahead                | not measured         | Curry 17.6 ahead ✓    |
| C3. Shot mix against the usual opponent    | within 5 points                      | median 5.6, worst 18 | 0.07 ✓                |
| C4. Blocks per inch of height (real: +18%) | half to double the real rate         | +14.5% ✓             | +9.9% ✓ (56% of real) |
| C5. Turnovers rank like real ratios        | Spearman ≥ 0.7, handle held average  | 0.85 · 0.98 all      | 0.95 ✓ · 0.98 all     |
| C5. … with handle as it is                 | reported                             | n/a                  | 0.51 · 0.63 all       |
| C7. Scalabrine wins                        | ≥ 90% against every featured         | 93.5% ✓              | ✓                     |
| C8. Shaq beats Tatum                       | more than 60%, less than 88%         | 99.8% ✗              | 83% ✓                 |

**Why C2 and C5 hold handle at average.** They check box-score skills against box scores. No box score measures dribbling into a move from a check, and Shaq's real turnover ratio is low (z −0.9) because he caught the ball near the rim. With handle included the ranks fall to 0.41 and 0.63, and that gap is the point of the change. The rows are reported so the trade-off is visible.

**Headline matchups.** Peak against peak, 10,000 games, seed 11.

| Matchup          | 0.3.0 | 0.4.0 |
| ---------------- | ----: | ----: |
| Shaq vs Tatum    |  100% |   83% |
| Jordan vs LeBron |   48% |   38% |
| Shaq vs Curry    |   95% |   44% |
| Kareem vs Wilt   |   20% |   47% |
| Magic vs Bird    |   51% |   47% |
| Jokic vs Giannis |   11% |   29% |
| Kobe vs Durant   |   22% |   28% |
| Hakeem vs Duncan |   72% |   76% |
| Curry vs Jordan  |   40% |   59% |

The biggest moves follow the changes: bigs who can't dribble or shoot lose ground to perimeter players who can (Shaq wins 44% against Curry, 52% against Durant, 60% against Jordan), and a 2-point three is worth more once shooting stops being outweighed by size. Curry against Jordan is the result to argue with: Curry's real three-point edge is large, but the model still gives him 17.5 points more efficiency than his real numbers, the biggest overshoot of any featured player.

**Known gaps in 0.4.0.**

- **Handle is judgment.** Sixteen handles are entered by hand and everyone else's come from a formula. No data checks them, and the 0.8 weight was set against one matchup (C8).
- **Estimated athleticism is one formula.** The quality term closes the average gap to the hand-rated stars, but single ratings still miss them by 13–21 points.
- **Shot creation isn't credited.** A high-usage scorer at average efficiency takes harder shots than a low-usage one. In 1-on-1 every shot is self-created, so players like Tatum are probably rated a little low.
- **Shooting skill still overshoots** about twice the real spread at the top (Curry). Lowering it further costs the C2 rank, because other terms then set the order.
- **Blocks rise with size at 56% of the real rate**, down from 82%, because a blocker's own size now counts only through his rim-protection rating and his usual opponent. It passes, near the bottom of the range.

## Model 0.3.0 (kept for the record)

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
