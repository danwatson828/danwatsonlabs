# Can playing out the last two minutes beat the win model?

**Status:** Rules set and test run 2026-12-30. Nothing in the app has changed.

The win probability model learns from final results, so in the last two minutes it only knows what similar scores and clocks led to. It doesn't know that a field goal wins a tied game, or that down 4 it doesn't help. This model plays the ending out snap by snap instead: real rates for gains, incompletions, turnovers, field goals, extra points and kickoffs, with the clock and timeouts tracked, and each side picking its best choice. Code: `pipelines/nfl/endgame.py`.

## Answer

**Mixed evenly with the current model, it's clearly more accurate. It still fails, because one of the four rules was no worse calibration, and its is slightly higher.** So by the rules set in advance, it doesn't ship. The calibration gap is well within luck, which makes this the most promising late-game result so far. The new model alone is no better than the current one.

| 5,331 first downs, 1,649 games, 2010–23 | Log loss | Change × 1,000 (95% range) | Calibration error | By luck alone |
| --------------------------------------- | -------: | -------------------------- | ----------------: | ------------: |
| Current model                           |   0.4674 |                            |              1.38 |          1.95 |
| New model alone                         |   0.4662 | −1.27 (−7.10 to +4.57)     |              2.21 |          2.01 |
| **Even mix**                            |   0.4641 | **−3.34 (−6.29 to −0.35)** |          **1.74** |          1.98 |

| Rule, for the mix                  | Met?                                             |
| ---------------------------------- | ------------------------------------------------ |
| 1. Clearly lower log loss          | **Yes**                                          |
| 2. Calibration error no worse      | **No.** 1.74 against 1.38                        |
| 3. No group of leads clearly worse | **Yes**                                          |
| 4. Settled spots right             | New model: yes. The mix: yes, in the second test |

**After the fact:** both calibration errors are below what a perfect model would show by luck. On the same resampled games, the mix's is between 0.48 lower and 0.88 higher. Rule 2 should have asked for that range, not the bare number. It didn't, so this stays a miss.

**These seasons aren't fresh.** More than 30 earlier changes to the win model were scored on 2010 to 2023 too, many of them overlapping: see [win probability](nfl-win-probability-v0.md), [late scores](nfl-late-scores-v0.md) and [team strength](nfl-team-strength-v0.md). One was another endgame model, which came close. The more ideas are scored on the same games, the likelier one looks good by luck, and the range above doesn't allow for that. So a gain this small is weaker evidence than it looks.

Where the mix gains, by lead. Below zero is better:

| Team with the ball | First downs |  Won | Current |  Mix | Change × 1,000 (90% range) |
| ------------------ | ----------: | ---: | ------: | ---: | -------------------------- |
| Down 4 to 8        |       2,250 | 21.1 |    21.1 | 21.5 | −2.4 (−6.4 to +1.3)        |
| Down 1 to 3        |       1,558 | 39.6 |    40.7 | 40.0 | −3.7 (−8.2 to +1.2)        |
| **Tied**           |         976 | 70.6 |    68.5 | 68.5 | **−7.3 (−10.4 to −4.3)**   |
| Ahead              |         547 | 95.4 |    95.5 | 96.4 | +1.1 (−5.7 to +8.9)        |

## What it says to do

The new model's own answers, fitted through 2023, for even teams with one timeout each. Chance of winning by going for it, then by kicking a field goal:

| Fourth down                 |         10 s |        30 s |        60 s |        2:00 |
| --------------------------- | -----------: | ----------: | ----------: | ----------: |
| Tied, 4th and 2 at the 20   |  77 / **94** | 77 / **89** | 76 / **80** | **74** / 72 |
| Down 1, 4th and 2 at the 20 |  55 / **88** | 55 / **81** | 55 / **65** | **56** / 53 |
| Down 3, 4th and 2 at the 20 |  28 / **44** | 30 / **43** | 35 / **39** | **39** / 37 |
| Down 4, 4th and 2 at the 20 |    **7** / 0 |  **17** / 3 |  **29** / 4 |  **33** / 6 |
| Up 3, 4th and 2 at the 20   | **100** / 99 | **98** / 97 | **95** / 93 | **91** / 82 |
| Up 4, 4th and 2 at the 20   | **100** / 99 | **99** / 98 | **98** / 97 | **93** / 90 |

- **Tied or down 1 with 30 seconds left, kick.** It's worth 12 points or more from the 20.
- **With two minutes left it's about even,** because a kick leaves the other team time to answer.
- **Up 3 with two minutes left, going from 3 up to 6 isn't worth much.** A first down that keeps the ball is worth 9 points more. These rows leave out punting, which is close to going when ahead with 30 seconds left.

These come from the model that is no better than the current one by itself, so read them as what the rules and real play rates imply, not as advice.

## How it works

It starts at 0:00, where the score settles it, and works back one second at a time to 2:00. At each second it values every score, spot, down, distance and timeout count, by averaging over what real plays led to.

- **Plays** come from the last two minutes of games within 11 points. Teams that need a touchdown get their own rates, because they throw deeper. From the 11 to the 20 they score on 14% of plays, against 5% for teams a field goal helps.
- **The clock:** a play that stops it takes 5 seconds. Otherwise the offense can hurry, wait, spike the ball or call a timeout, and the defense can call one too. Each does what's best for it.
- **Kicks, extra points and kickoffs** use the rates already fitted for the rest of the engine.
- **Real teams:** three numbers fitted on earlier seasons add the point spread and correct a lean. By itself it's too sure of itself.

## The rules

**Development.** Every choice about how the model works is made on seasons 1999 to 2009. Seasons 2010 to 2023 are scored once, at the end. 2024 and 2025 aren't scored, and 2026 stays sealed.

**The test.** First downs in the last 2:00 of the fourth quarter, within 8 points, that the leader can't simply kneel out. Seasons 2010 to 2023, each scored by models fitted only on earlier seasons, in the same four steps as [the earlier searches](nfl-win-probability-v0.md). Games are resampled whole.

**Two candidates:** the new model alone, and an even mix of it and the current one (in log odds).

**One ships only if all of these hold:**

1. Its log loss beats the current model's, and the 95% range of the gain leaves out zero. It's 95% and not the usual 90% because there are two candidates.
2. Its calibration error is no worse.
3. It isn't clearly worse (90% range all on the wrong side) for any of four groups: down 4 to 8, down 1 to 3, tied, and ahead.
4. It gets the settled spots right. Tied or down 1 to 3 on 4th down in easy field goal range with seconds left, kick. Down 4 to 8 on the last play, don't. In the last minute, more time never hurts a team that's behind and 50 or more yards out, beyond half a point.

**One rule was corrected before the test.** Rule 4 first said more time never hurts any team that's behind with the ball. That's wrong about football: down 6 at the 1, scoring with two minutes left gives the other team time to answer. It was fixed on 1999 to 2009, before 2010 to 2023 was scored.

If both pass, the one with the lower log loss ships. If neither does, the result is published and nothing changes.

**The no-verdict window** is a separate question. Passing here doesn't bring back clear and close labels. The ranges in the last 2:15 would have to pass their own test first.

## What's next

- **The ranges decide whether it's worth using.** Better first-down numbers barely change the answers, so the case for the mix is whether its ranges can be trusted late, where the app gives no verdict now. That needs the refits, on top of the overtime fix.
- **The jump has to go first.** Easing the mix in below 2:00 would do it. That's a change to what was tested, so it needs its own check.
- **Size matters too.** The full table is about 18 MB for one fit, and the app uses 50 refits. It would need a much smaller form.
- **2024 and 2025 are unscored** for this model.

## Second test: fourth-down choices

**Rules set 2026-12-30, before scoring.** The first test scored first downs. This one asks whether the even mix makes the fourth-down answers better. The owner chose to go on after the calibration miss above, which stays on the record.

**What's scored:** real fourth downs with 2:00 or less left in the fourth quarter, within 8 points, 2010 to 2023. Each is valued by models fitted only on earlier seasons, in the same four steps. We only see the result of the choice the team made, so that choice's value is scored against whether the team won. These games were also in the first test, so this isn't fresh evidence. 2024 and 2025 stay unscored for this model.

**The mix is used** where the first test tried it: first downs with 2:00 or less left, within 8 points, that kneeling doesn't settle. The current model covers everything else.

It moves on to the ranges only if all of these hold:

1. **Accuracy:** log loss is lower than the current model's, and its 90% range isn't entirely on the wrong side.
2. **No choice gets clearly worse:** going, kicking and punting are each scored alone. None may have a 90% range entirely on the wrong side.
3. **Settled spots:** every kick and go spot from rule 4 of the first test comes out right for the mix, with no timeouts for either side and with two each.

**Added before any score was seen:** a model fitted through 2009 has never seen the 2011 kickoffs, for example. Rules it hasn't seen borrow the newest ones it has, for both models.

Also reported, but not rules: how many best choices change, the calibration error with its range, and how much the answer jumps at 2:00.

### Result

**The mix meets all three rules, but only just. On real fourth downs we can't tell it from the current model.** 1,878 fourth downs, 2010 to 2023:

| Choice made  |     n |  Won | Current said | Mix said | Log loss change × 1,000 (90% range) |
| ------------ | ----: | ---: | -----------: | -------: | ----------------------------------- |
| Every choice | 1,878 | 49.7 |         50.0 |     50.2 | −0.42 (−2.29 to +1.67)              |
| Go for it    |   824 | 21.0 |         20.6 |     20.4 | −0.77 (−3.07 to +1.58)              |
| Field goal   |   491 | 70.6 |         72.3 |     72.8 | +0.05 (−3.32 to +3.47)              |
| Punt         |   563 | 73.5 |         73.6 |     74.2 | −0.31 (−4.77 to +4.35)              |

- **Settled spots:** all 1,008 are right with each timeout count. The current model gets them all right too, so it already kicks when a late field goal wins the game.
- **Few answers change:** the best choice moves on 110 of 1,878 (6%). Those were close calls, with a typical gap of 0.8 points before and after.
- **Calibration error:** 3.68, against 2.95 now. The difference could be anywhere from 0.60 lower to 1.59 higher, so again it's within luck. About 3 is expected by chance.
- **It adds a jump at 2:00.** With two timeouts each, a first down's value moves 1.4 points on average, and 6.1 at most, between 2:01 and 2:00. The current model moves 0.1 at most.

## Run it

```bash
uv run python -m nfl.endgame_check test   # about 6 minutes
uv run python -m nfl.endgame_spots 2023   # settled spots and the choices above
uv run python -m nfl.endgame_fourth fit 2009     # then 2013, 2017 and 2021, about a minute each
uv run python -m nfl.endgame_fourth value 2009   # the same four
uv run python -m nfl.endgame_fourth score        # fourth-down choices
uv run python -m nfl.endgame_fourth spots        # settled spots, and the jump at 2:00
```
