# Draft pick value, v0

What a pick is worth, and where each pick should land. Code: `packages/player-model/src/draft.ts` (35 tests), wired in `apps/trades/lib/draft.ts`. Data: [draft-picks-source](../data/draft-picks-source.md). Rules: [draft-picks](../cba/draft-picks.md).

## 1. What a slot is worth

For every pick in the 2003-2022 drafts (1,175 picks), take the player's first four seasons, the length of a first-round rookie deal (CBA Art. VIII §1(a)):

- **Worth:** each season's Game Score per game, priced at today's market value per Game Score (the same curve the player pages use), times the share of 82 games played.
- **Salary:** the 2026-27 rookie scale at that slot for firsts, the minimum for seconds.
- **Surplus = worth − salary.** A first-rounder's two guaranteed years count in full. Option years, and every year of a second-rounder's non-guaranteed deal, cost only what's left after worth (max(0, worth − salary)), because a team drops a player who isn't worth his pay.

Per-slot averages are noisy (about 20 drafts a slot), so each round's value is fitted as a straight line in log(slot), weighted by how many picks each slot has, then forced never to rise within a round (isotonic regression). The starter, rotation and bust shares are still smoothed with a Gaussian kernel (bandwidth 1.2 + 0.12 × slot), since a share can't follow a line past 0% or 100%.

### Which curve? Out of sample

Each class from 2009 to 2022 is predicted from the classes before it only (823 picks), in Game Score-seasons over the first four seasons. The same test runs in the bake-off (`docs/evals/model-bakeoff.md`) and in `draft.test.ts`:

| Curve                                  | Average miss |
| -------------------------------------- | -----------: |
| **Log-slot line (what ships)**         |     **7.75** |
| Poisson GLM on log(slot)               |         7.80 |
| Poisson GLM, exponential decay         |         7.84 |
| Isotonic regression / monotone XGBoost |         7.86 |
| Kernel smoother (v0)                   |         7.89 |
| Raw per-slot average                   |         8.11 |

The Poisson GLM is within noise (95% interval on the gap −0.01 to +0.11), so the simpler line ships. Priced at market value, the line also beats the kernel smoother on worth and on surplus for every market tried (replacement level at 4, 6 and 8 Game Score), so the result isn't an artifact of the unit.

v0 used a kernel smoother and a single split (fit 2003-2014, test 2015-2022). The line pulls the noisy late-first averages toward the trend of the round, so late firsts are worth less than v0 said (No. 30: $1.8M, was $4.0M).

### The curve at today's prices

| Slot |  Value | Before salary | Starter | Rotation | Bust |
| ---: | -----: | ------------: | ------: | -------: | ---: |
|    1 | $17.0M |        $76.8M |     76% |      85% |   3% |
|    3 | $12.1M |        $55.0M |     70% |      83% |   3% |
|    5 |  $9.8M |        $44.8M |     60% |      77% |   3% |
|   10 |  $6.7M |        $31.0M |     40% |      58% |   8% |
|   14 |  $5.2M |        $24.4M |     32% |      49% |  12% |
|   20 |  $3.6M |        $17.3M |     26% |      43% |  16% |
|   30 |  $1.8M |         $9.2M |     21% |      35% |  29% |
|   31 |  $4.9M |         $9.1M |     14% |      22% |  47% |
|   40 |  $3.3M |         $6.4M |     10% |      16% |  51% |
|   50 |  $1.9M |         $4.0M |      3% |       9% |  71% |
|   60 |  $0.8M |         $2.0M |      2% |       5% |  83% |

Starter: about a top-150 Game Score in season 3 or 4 with 41+ games. Rotation: top 240. Bust: under 100 games in four seasons.

**Early seconds can be worth more than late firsts.** They pay the minimum, and a team owes nothing for a second-rounder it cuts. The value isn't in the player; it's in the cheap option.

## 2. Where each pick lands

- **This season** comes from the season forecast (`season-sim-v1`): 2,000 runs of the rest of the schedule, play-in included (7 v 8, then the loser against the 9-10 winner), then a lottery drawing per run (2019 odds).
- **Later seasons** (v1, from this release) start from each run's strength (points a game against an average team, the stand-in for scoring margin) and how long the team's rotation has been in the league. For each lag k, win% k seasons later = .500 + a(k) × margin + b(k) × (roster years − average) + noise, fitted on every team from 2013-14 to 2025-26 (`fitCarryover` in `packages/player-model/src/draft.ts`).
  - **Roster years:** minutes-weighted years since each player's draft. An undrafted player counts from the first season in the data; one already there in 2013-14 with no draft year counts as 10. Capped at 0-10; seasons split across teams are left out. League average about 5.0 (10th to 90th percentile: 3.0 to 7.0).
  - **Why not win% alone (v0):** margin is a better read of how good a team was, and older rotations fade sooner. Three seasons on, win% alone does worse than guessing .500 for everyone.

**Backtest:** rolling origin. Each season's teams are predicted k seasons on from a fit on pairs whose later season had already finished, scored once three seasons of pairs exist. Average miss, in wins over 82 games (`backtestCarryover`, tested in `draft.test.ts`; the same numbers as `docs/evals/model-bakeoff.md`):

| Seasons on | Teams scored | .500 for everyone | Win% alone (v0) | Margin + roster years (v1) |
| ---------: | -----------: | ----------------: | --------------: | -------------------------: |
|          1 |          270 |              10.1 |             8.1 |                    **8.0** |
|          2 |          210 |              10.2 |             9.9 |                    **9.3** |
|          3 |          150 |              10.1 |            10.3 |                    **9.8** |
|          4 |           90 |              11.1 |            11.1 |                   **10.6** |

An earlier version of this table left one season out and fitted on all the others, later seasons included, so every fit had seen the future. The ranking held when that was fixed.

The bake-off also tried OLS, ridge, a binomial GLM, random forest and XGBoost on margin, win%, net rating and roster age, and adding each roster's projected strength. None beat margin + roster years by more than noise; only knowing next season's actual roster helps, and that isn't known when the forecast is made.

Also tried, with the earlier leave-one-season-out folds: win% plus margin at one season on (9.9), and the share of minutes to players in their first three seasons in place of roster years (11.1 at two seasons, 11.7 at three). Adding a margin × roster-years term gained a tenth of a win two seasons on (11.0) and nothing at one or three, so it isn't used.

The fit, in wins over 82 games:

| Seasons on | Per point of margin | Per year of roster experience | Scatter |
| ---------: | ------------------: | ----------------------------: | ------: |
|          1 |                +1.7 |                          −1.2 |    ±9.8 |
|          2 |                +1.3 |                          −2.7 |   ±11.0 |
|          3 |                +0.6 |                          −2.6 |   ±11.6 |
|          4 |                +0.2 |                          −2.1 |   ±11.9 |

By five seasons on, neither says anything (12.2 vs 12.2 for .500), and later drafts are close to coin flips on the middle of the draft. Seasons past the sixth use the sixth-season fit.

**In the trade lab:** a deal changes both teams' strength this season (their top 8) and their roster years (players take their minutes with them), so the Simulate tab replays the drafts with and without it on the same draws and shows where each team's own firsts land and what the picks in the deal are worth after.

- Each run resolves every pick's terms (protection, swaps, pools) with the rules engine, so a pick's value to a team is the average surplus of the picks it actually makes.

**Check:** the worst team's own pick lands at No. 3.66 on average in the simulation, matching the lottery table.

## 3. Pricing new terms

The Picks tab and the trade lab price terms a user makes up from the team's slot odds:

- **Protection (top N):** the buyer gets the value of slots after N, the seller keeps the rest. Rollover to later years isn't priced.
- **Swap:** the gain to the holder is the value difference whenever the other pick is better. The two teams are treated as independent, which is a little generous this season, when two teams can't land the same slot.

## Limits

- **Four seasons only.** Value after the rookie deal (a star's second contract at below his worth, Bird rights) isn't counted, so top picks are worth more than shown here.
- **Average, not upside.** A pick's value is a mean. Teams pay for the chance of a star, and the curve doesn't price that skew.
- **Game Score** is the only measure of play, as on the player pages.
- **14 complex first-round webs** are valued with a best-guess holder and marked rough.
