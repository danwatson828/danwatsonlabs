# Does the Gamecall engine hold up as a whole?

Earlier notes scored each model alone. These checks put them together on real fourth downs before 2024. Code: `pipelines/nfl/checks.py`. Method: [methodology](../nfl/methodology.md), section 6. Run 2026-12-29.

2024 and 2025 weren't scored again, and 2026 stays sealed.

## Answer

- **Teams won about as often as the value of their choice said.**
- **A better situation almost never looks worse.**
- **Nearly half of fourth downs get a clear call** (48%).
- **The advice to go for it more isn't confirmed.** Where teams kicked and the model preferred going, kicking did better than the model expected.

## Did teams win as often as their choice's value said?

Models fitted through 2021, then every regulation fourth down in 2022 and 2023: 8,305 of them. Ranges are 90%, from resampling games.

| What the team did          | Fourth downs | Model said |   Won | Difference (range)  |
| -------------------------- | -----------: | ---------: | ----: | ------------------- |
| Every choice               |        8,305 |      47.0% | 46.8% | −0.3 (−0.6 to +0.1) |
| Went for it                |        1,627 |      34.2% | 33.4% | −0.8 (−2.3 to +0.7) |
| Kicked a field goal        |        2,043 |      56.4% | 55.9% | −0.5 (−1.8 to +0.9) |
| Punted                     |        4,635 |      47.4% | 47.4% | 0.0 (−0.5 to +0.6)  |
| Fourth quarter, any choice |        2,447 |      48.1% | 48.0% | −0.2 (−0.9 to +0.6) |

No range excludes zero, so none of these shows a problem.

**Splitting by whether the model agreed is less comfortable:**

| What the team did                     | Fourth downs | Difference (range)      |
| ------------------------------------- | -----------: | ----------------------- |
| Went, and the model agreed            |        1,516 | −0.8 (−2.5 to +0.8)     |
| Went, and the model preferred not     |          111 | −0.9 (−6.0 to +4.6)     |
| Kicked, and the model agreed          |        4,451 | **−1.1 (−2.0 to −0.3)** |
| Kicked, and the model preferred going |        2,155 | **+1.6 (+0.3 to +2.9)** |

In the last row the model said going was worth 1.1 points more than the kick. Teams that kicked won 1.6 points more often than the model gave them. So these games don't show that going would have been better.

They don't show it was worse either:

- We can't see what would have happened if those teams had gone.
- Some of this pattern is expected from any imperfect model. Picking the option with the highest estimate favors options that were estimated too high, and the ones passed over were more often estimated too low.
- Coaches see things the model can't, such as a tired line or a hurt quarterback, and may kick when going is a worse idea than it looks.

**What it means for the app:** a small edge for going shouldn't be read as advice. The clear or close label, with its [corrected ranges](nfl-range-coverage-v0.md), is what guards against that.

## How many real calls are clear?

A random 1,500 fourth downs from 2022 and 2023, valued by the shipped model and its 50 refits, with the corrected ranges. This looks only at situations and choices, never at who won. The shipped model was fitted on these seasons too.

| Label                           | Share |
| ------------------------------- | ----: |
| Clear                           |   48% |
| Close, with something ruled out |   21% |
| Too close to call               |   31% |

One published study could call 48% of fourth downs with confidence, using a different method ([Brill, Yurko and Wyner](https://arxiv.org/abs/2311.03490)). Clear calls are more common in the first three quarters (57%) than in the last five minutes of one-score games (35%) or the rest of the fourth quarter (26%).

| Clear call        | Count | Coaches did the same |
| ----------------- | ----: | -------------------: |
| Go for it         |   280 |                  54% |
| Kick a field goal |   158 |                  96% |
| Punt              |   288 |                 100% |

**Clear calls to go are sturdy.** None would change if teams converted 3 points less often than the model thinks. At 10 points less, 8% would.

## Does a better situation ever look worse?

About 1,000 real fourth downs from 2018 to 2023, the shipped model, one change at a time:

| Change                       | Biggest drop in any option | How often a drop tops 0.5 points |
| ---------------------------- | -------------------------: | -------------------------------: |
| A yard less to go            |                       0.02 |                            Never |
| A yard closer, same distance |                       1.14 |                0.2% (going only) |
| One more point               |                       None |                            Never |
| Favored by one more          |                       None |                            Never |
| One more timeout             |                       0.66 |                0.1% (going only) |

Small and rare. The drops come from several models meeting at one play, since each one alone can only move the right way in score, spread and timeouts.

## Not done

- **Agreement with `nfl4th` on clear calls** (target 90%). It needs a download of that package's data, which hasn't been approved yet.
- **2024 and 2025.** The models have already been scored on them twice, so another look would mean less.
