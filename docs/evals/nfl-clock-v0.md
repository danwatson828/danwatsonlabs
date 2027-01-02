# Running the clock late: what can be shown

**Status:** Checked 2027-01-01. Shown in Fourth Down at `/sheet/clock`. Seasons 1999 to 2025 only; 2026 stays sealed.

| Part                                                | Result                                 | In the app                     |
| --------------------------------------------------- | -------------------------------------- | ------------------------------ |
| Tied or behind with the ball: timeout, hurry, spike | Chances match held-out games           | Yes, with a best choice        |
| Time left after a stop                              | Typical miss 0 to 4 seconds            | Yes                            |
| **Ahead on third down: run or throw**               | **Failed the rule set before scoring** | Conversion rates and time only |

## Tied or behind with the ball

`pipelines/nfl/clock.py` reads each choice out of the [last-two-minutes model](nfl-endgame-v0.md). Nothing in that model changed. Snaps on first to third down, last two minutes, 2010 to 2023, each group of seasons scored by a fit that ends before it:

| Score    | Snaps | Games | Predicted |  Won | Won minus predicted, 90% range |
| -------- | ----: | ----: | --------: | ---: | ------------------------------ |
| Tied     | 2,192 |   368 |      68.8 | 68.0 | −3.3 to +1.7                   |
| Down 1-3 | 3,643 |   685 |      38.1 | 39.9 | −1.3 to +4.5                   |
| Down 4-8 | 5,073 |   986 |      18.8 | 21.0 | 0.0 to +4.5                    |

- No rule was set before this one. Read it as a check on the chances, not proof of each call.
- Down 4 to 8 in the last minute it runs low: 18.2 predicted and 21.7 won from 0:31 to 1:00, 11.0 and 14.1 after that.
- A choice is shaded when it's at least 1 point better than the next one and at least 45 of 50 refits agree.

## Time left after a stop

Arithmetic in `packages/gamecall-engine/src/clock.ts`: 5 seconds for a run, 44 for a run and a full play clock, 9 for a punt, and a free stop at 2:00. Checked on 222 real series of three runs in bounds and a punt, by a team ahead by 1 to 8, starting between 4:00 and 1:00. Real clock minus predicted at the punt snap, with as many timeouts as the defense really used:

| Timeouts used | Series | Median miss (s) | Within 6 seconds |
| ------------- | -----: | --------------: | ---------------: |
| 0             |     27 |              −4 |              78% |
| 1             |     81 |              −3 |              73% |
| 2             |     78 |              −2 |              85% |
| 3             |     36 |               0 |              92% |

That check used 43 seconds for a run and a play clock. The median miss pointed to 44, so the app uses 44.

## Run or throw with a lead

**Rule, set before scoring:** third downs with 45 or more yards to go, last five minutes, ahead by 1 to 8, 2010 to 2023. Each group of seasons is scored by a fit that ends before it. The app shows a pick only if the 90% range of won minus predicted includes zero for runs and for throws.

| Choice made | Plays | Predicted |  Won | 90% range    | Passes |
| ----------- | ----: | --------: | ---: | ------------ | ------ |
| Run         |   414 |      88.4 | 85.6 | −5.5 to −0.0 | **No** |
| Throw       |   783 |      82.3 | 81.0 | −3.7 to +1.2 | Yes    |

The miss is narrow, but it's in the worst place. Where the model preferred a run and the team ran, it said 95.4% and they won 90.3% of 155. So there's no pick. The app shows how often each converts (1,893 runs and 2,129 throws, 1999 to 2025, with 90% ranges from resampled games) and the time each leaves.

The last-two-minutes model was no help here. On first downs with a lead of 1 to 3 that kneeling couldn't settle, it said 96.6% and teams won 88.2% of 186.

## Run it again

```bash
cd pipelines
uv run python -m nfl.clock check        # tied or behind
uv run python -m nfl.clock              # the app's file, ~8 minutes; needs nfl.draws first
uv run python -m nfl.third_down check   # run or throw
uv run python -m nfl.third_down         # conversion rates
```
