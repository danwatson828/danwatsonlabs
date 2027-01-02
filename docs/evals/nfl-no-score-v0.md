# Can the last-two-minutes model say when not to score?

**Status:** Checked 2027-01-01. Shown in Fourth Down at `/sheet/goal-line`, for ties and deficits of 1 or 2 only.

Near the goal line late in a close game, a touchdown now can be worse than running the clock and scoring later. The [last-two-minutes model](nfl-endgame-v0.md) already prices both: the best a team can do by playing on, and what it has after a touchdown on this play. `pipelines/nfl/no_score.py` reads them out. Nothing about the model changed.

**No rules were set before this check.** I looked at the results by score first, then chose which scores to show. So read it as a check on the chances, not as proof of the calls.

## Real games it hadn't seen

First to third and goal from the 10 or closer, in the last two minutes, 2010 to 2023. Each group of seasons is scored by a fit that ends before it. "Won" counts a tie as half.

| Team with the ball     | Snaps | Games | Playing on | After a touchdown |       Won |
| ---------------------- | ----: | ----: | ---------: | ----------------: | --------: |
| **Tied or behind 1-2** |   158 |    62 |      92.2% |             94.0% | **91.8%** |
| Behind 3               |   150 |    64 |      70.6% |             92.3% |     68.0% |
| Ahead 1-3              |    87 |    44 |      98.8% |             99.3% |     86.2% |

- **Tied or behind by 1 or 2:** the chances match. This is what the page shows.
- **Behind 3:** they match here too, but a touchdown is almost always right, so there's no page for it.
- **Ahead by 1 to 3:** far too sure, so it's left out. Snaps from one game share a result, so the real sample is 44 games.

## What it can't show

Where the model said waiting was better by 2 points or more, teams scored a touchdown on that snap only twice. That's too few to test the call directly. It rests on both chances being right, and only the first is well checked.

## How the page decides

It says wait or score when the two chances are at least 1 point apart and at least 45 of 50 refits agree on which is higher. Otherwise it says even. It assumes even teams, average kickers, outdoors, one timeout for the team with the ball, and a touchdown that takes 5 seconds.

## Run it again

```bash
cd pipelines
uv run python -m nfl.no_score check   # the table above
uv run python -m nfl.no_score         # the app's file; needs nfl.draws first
```
