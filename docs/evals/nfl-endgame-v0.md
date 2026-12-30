# Can playing out the last two minutes beat the win model?

**Status:** Rules set 2026-12-30, before anything was scored. No results yet.

The win probability model learns from final results, so in the last two minutes it only knows what similar scores and clocks led to. It doesn't know that a field goal wins a tied game, or that down 4 it doesn't help. This model plays the ending out snap by snap instead: real rates for gains, incompletions, turnovers, field goals, extra points and kickoffs, with the clock and timeouts tracked, and each side picking its best choice. Code: `pipelines/nfl/endgame.py`.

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
