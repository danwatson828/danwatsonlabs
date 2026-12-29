# Can Gamecall's win model be fixed late in close games?

Down 6 late, a touchdown and the extra point win. Down 7 they only tie. The win probability model treats those two as nearly the same, and [the range test](nfl-range-coverage-v0.md) found its biggest errors in spots like that. We tried to fix it. Code: `pipelines/nfl/wp/search.py` and `late.py`. Run 2026-12-29.

## Answer

**The fix works in simulated seasons, but real games don't show a gain, so it doesn't ship.** The rule, set before any of this, is that a new model must beat the old one with a 90% range that excludes zero, and calibration can't get worse.

## Why the model misses

Both halves of the model start from a curve that always rises with the score, and it gets steep as time runs out. Everything added on top may only push the same way. So when a point is worth nothing, late in a close game, nothing can flatten the curve.

## What we tried

- **A step at every lead** from down 14 to up 12, instead of at 14 chosen leads.
- **The steep curve fades out** over the last ten minutes, so the steps can take over.
- **The trees get their own late starting point,** made of score, spread and time.
- Field position and timeouts can matter more at more leads.

Adding the steps alone barely helped: down 6 stayed 7 points too low. Letting the curve fade is what worked. About 20 versions were compared on simulated seasons. Two were then scored on real games.

## Simulated seasons: better

On the 400 situations of the range test, fitted on eight simulated histories. Errors are in points of win probability.

| Situations                          | Typical error in a gap, ships |   Tried | Given up by its picks, ships |    Tried |
| ----------------------------------- | ----------------------------: | ------: | ---------------------------: | -------: |
| All                                 |                           2.1 |     1.6 |                         0.11 |     0.07 |
| First three quarters                |                           0.7 |     0.7 |                         0.06 |     0.05 |
| Fourth quarter, except the next row |                           1.2 |     1.0 |                         0.07 |     0.07 |
| **Last five minutes, within 8**     |                       **4.6** | **3.4** |                     **0.37** | **0.16** |

## Real games: no gain we can see

Seasons 2010 to 2023, each scored by models fitted on earlier ones. Log loss times 1,000, against the model that ships. **Below zero is better.** Ranges are 90%, from resampling games.

| Version          | All first downs        | 2022–23                | Last 5 minutes, within 8 | Calibration error (ships: 0.49) |
| ---------------- | ---------------------- | ---------------------- | ------------------------ | ------------------------------: |
| Smooth half only | −0.09 (−0.26 to +0.10) | +0.23 (−0.32 to +0.85) | −1.21 (−3.16 to +0.68)   |                            0.52 |
| Both halves      | +0.02 (−0.18 to +0.23) | +0.29 (−0.24 to +0.94) | −0.31 (−2.81 to +2.10)   |                            0.52 |

How far off each is, by score, for the version with both halves changed. Below zero means too low:

| Team with the ball, 2 to 5 minutes left | Games | Ships                | Tried                |
| --------------------------------------- | ----: | -------------------- | -------------------- |
| Down 7                                  |   323 | −5.6 (−10.1 to −1.5) | −6.6 (−11.1 to −2.5) |
| Down 6                                  |   157 | −6.7 (−13.0 to −0.5) | −2.7 (−9.0 to +3.5)  |
| Down 5                                  |   125 | −2.4 (−10.1 to +4.6) | +3.2 (−4.3 to +10.3) |
| Down 4                                  |   227 | −0.9 (−6.6 to +4.4)  | +2.0 (−3.7 to +7.3)  |
| Down 1                                  |   139 | −2.8 (−9.7 to +4.6)  | −4.8 (−11.8 to +2.6) |

Down 6 improves. Down 7 and down 1 get a little worse, though not clearly.

## What to make of it

- **Real seasons are too few to settle it.** A gain the size of the simulated one would sit inside these ranges, so this doesn't show the fix is wrong either.
- **The simulator may exaggerate the problem.** Down 5, down 1 and up 1 look closer to right in real games than in simulated ones.
- **The wide late ranges stay.** They're the honest answer until the model gets better there.
- **2026 is the next fair test,** once the season ends and is unsealed.
