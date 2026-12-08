# Draft pick value, v0

What a pick is worth, and where each pick should land. Code: `packages/player-model/src/draft.ts` (17 tests), wired in `apps/trades/lib/draft.ts`. Data: [draft-picks-source](../data/draft-picks-source.md). Rules: [draft-picks](../cba/draft-picks.md).

## 1. What a slot is worth

For every pick in the 2003-2022 drafts (1,175 picks), take the player's first four seasons, the length of a first-round rookie deal (CBA Art. VIII §1(a)):

- **Worth:** each season's Game Score per game, priced at today's market value per Game Score (the same curve the player pages use), times the share of 82 games played.
- **Salary:** the 2026-27 rookie scale at that slot for firsts, the minimum for seconds.
- **Surplus = worth − salary.** A first-rounder's two guaranteed years count in full. Option years, and every year of a second-rounder's non-guaranteed deal, cost only what's left after worth (max(0, worth − salary)), because a team drops a player who isn't worth his pay.

Per-slot averages are noisy (20 drafts a slot), so each round is smoothed with a Gaussian kernel (bandwidth 1.2 + 0.12 × slot), then forced never to rise within a round (isotonic regression).

### Does smoothing help? Out of sample

Fit on 2003-2014 drafts (704 picks), test on 2015-2022 (471), in Game Score-seasons per slot:

| Curve                       | RMSE |
| --------------------------- | ---: |
| Smoothed (what ships)       | 3.61 |
| Raw per-slot average        | 4.77 |
| Flat: one average per round | 6.76 |

### The curve at today's prices

| Slot |  Value | Before salary | Starter | Rotation | Bust |
| ---: | -----: | ------------: | ------: | -------: | ---: |
|    1 | $16.9M |        $71.4M |     76% |      85% |   3% |
|    3 | $12.4M |        $58.5M |     66% |      83% |   3% |
|    5 | $10.7M |        $48.0M |     55% |      77% |   3% |
|   10 |  $7.0M |        $30.4M |     37% |      56% |   8% |
|   14 |  $5.9M |        $24.4M |     30% |      46% |  12% |
|   20 |  $4.7M |        $18.8M |     23% |      42% |  16% |
|   30 |  $4.0M |        $15.0M |     19% |      34% |  29% |
|   31 |  $4.6M |         $8.3M |     13% |      22% |  47% |
|   40 |  $4.6M |         $8.2M |      9% |      16% |  51% |
|   50 |  $1.9M |         $4.1M |      2% |       9% |  71% |
|   60 |  $1.2M |         $2.7M |      2% |       5% |  83% |

Starter: about a top-150 Game Score in season 3 or 4 with 41+ games. Rotation: top 240. Bust: under 100 games in four seasons.

**Early seconds can be worth more than late firsts.** They pay the minimum, and a team owes nothing for a second-rounder it cuts. The value isn't in the player; it's in the cheap option.

## 2. Where each pick lands

- **This season** comes from the season forecast (`season-sim-v1`): 2,000 runs of the rest of the schedule, play-in included (7 v 8, then the loser against the 9-10 winner), then a lottery drawing per run (2019 odds).
- **Later seasons** start from each run's final record and drift toward .500, by how records have carried over since 2013 (team seasons 2013-2025):

| Years later | Distance from .500 still there | Scatter (win %) | Team seasons |
| ----------: | -----------------------------: | --------------: | -----------: |
|           1 |                            60% |           0.121 |          360 |
|           2 |                            32% |           0.141 |          330 |
|           3 |                             5% |           0.147 |          300 |
|           4 |                            −6% |           0.148 |          270 |

Each lag uses its own fitted value, not the one-year value compounded. One-year-compounded (AR(1)) would keep 21% at three years, about five times what the data shows.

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
