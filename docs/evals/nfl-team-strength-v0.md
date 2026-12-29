# Would knowing more about the teams help Gamecall?

The models know a team only by its point spread and expected total. We tried adding more, on seasons before 2024. Code: `pipelines/nfl/strength.py`. Method: [methodology](../nfl/methodology.md), section 5. Run 2026-12-29.

## Answer

**No. Nothing we tried passes the rule, so nothing changes.** "They've been moving the ball all day" isn't a reason to go for it that the data can confirm.

## What we tried

- **Ratings:** how often a team's plays do their job, on offense and defense, from earlier games only. Recent games count more.
- **Today's form:** how much better or worse the offense is doing in this game than its rating expected, from plays already run.
- **Short yardage today:** how its third and fourth downs of 3 yards or less have gone so far.

A play does its job if it gains 40% of the distance on first down, 60% on second, and all of it after. The settings were set once and not searched, so a tuned version might do slightly better.

**The rule,** set in advance: keep a feature only if it lowers log loss, the 90% range of the improvement excludes zero, and calibration doesn't get worse.

## Results

Change in log loss, times 1,000. **Below zero is better.** Ranges are 90%, from resampling games. Each season is scored by models fitted on earlier ones.

**Converting on third and fourth down**

| Added               | All                    | Fourth downs only      | Calibration error (ships: 0.54) |
| ------------------- | ---------------------- | ---------------------- | ------------------------------: |
| Ratings             | +0.01 (−0.10 to +0.11) | +0.37 (−0.24 to +1.00) |                            0.45 |
| Today's form        | −0.10 (−0.20 to +0.01) | +0.37 (−0.08 to +0.79) |                            0.55 |
| Both                | −0.09 (−0.25 to +0.05) | +0.67 (−0.11 to +1.47) |                            0.45 |
| Short yardage today | +0.01 (−0.02 to +0.04) | +0.17 (−0.15 to +0.51) |                            0.49 |

**Chance of winning, at first downs**

| Added        | All                   | Fourth quarter         | Calibration error (ships: 0.49) |
| ------------ | --------------------- | ---------------------- | ------------------------------: |
| Ratings      | 0.00 (−0.03 to +0.04) | +0.01 (−0.04 to +0.06) |                            0.50 |
| Today's form | 0.00 (−0.05 to +0.05) | +0.02 (−0.10 to +0.14) |                            0.51 |
| Both         | 0.00 (−0.07 to +0.06) | +0.01 (−0.12 to +0.14) |                            0.51 |

- **Pregame ratings add nothing.** The betting line probably has them in it already.
- **Today's form** comes closest, on conversions, but its range includes zero.
- **On fourth downs alone, every addition scored slightly worse,** though no range excludes zero.

## Limits

- This can't rule out a small effect, only one big enough to see in these seasons.
- It tests how often plays work, not injuries, matchups or weather.
- Nothing was checked on 2024 or 2025, because nothing earned a final check.
