# How the 2026 test will be judged

The 2026 season is the cleanest test left, and it can only be used once. These are its rules, written before anyone has scored it. Planning code: `pipelines/nfl/season_plan.py`. The test itself: `pipelines/nfl/season_test.py`. Numbers: [`nfl-2026-plan.json`](nfl-2026-plan.json). Written 2026-12-30.

## In short

- **One season can't tell small differences apart.** So "no difference found" won't be reported as "as good".
- **The old calibration target doesn't work on one season.** A perfect model would show about 1.9 points of error by luck, and the target is 1.5.
- **Four results get published, whatever they say:** two about the chance of winning, one about conversions, and one with no verdict.

## What one season can show

We scored each season from 2014 to 2023 on its own, with first-down models fitted on earlier seasons.

| In one season                                            | Average | Lowest to highest |
| -------------------------------------------------------- | ------: | ----------------- |
| Calibration error of our model, points                   |     2.1 | 1.4 to 3.5        |
| Calibration error a perfect model would show by luck     |     1.9 | 1.8 to 2.2        |
| Level a perfect model would pass one time in 20          |     3.1 | 2.9 to 3.6        |
| Either side of the log loss gap to `vegas_wp`, 90% range |  0.0021 | 0.0017 to 0.0036  |

- **Nine of those ten seasons would have failed the 1.5 target.** It was fair on two seasons together, where luck gives about 1.3, and it isn't on one.
- **The gap seen on 2024–25 was 0.0015,** smaller than what one season can settle.

## The rules

Score once, on every regulation first down of the 2026 regular season that has a `vegas_wp`. Ranges are 90%, from resampling games.

**Changed 2027-01-01, before opening:** the test was to wait for the playoffs. It now runs when the regular season ends, so the app can show 2026 games during the playoffs. That leaves out 13 of 285 games. No model had been scored on a 2026 game.

| Question                                                 | Rule                                                                                                                                                                              |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **As accurate as nflfastR's `vegas_wp`?**                | **As good:** the whole range of the gap is under 0.0030. **Worse:** the whole range is above zero. Both can be true, and then we say so. **Otherwise: can't tell**                |
| **Are the chances right?**                               | **No problem found:** calibration error is under the level a perfect model would pass one time in 20 on the same games. **Otherwise: a problem.** The old 1.5 is shown beside it  |
| **Do conversions still run high?**                       | They ran 3.1 points above the model in 2024–25. **Still open:** the whole range is above zero. **Closed:** the range includes zero and stays under 3.1. **Otherwise: can't tell** |
| Did teams that kicked when we preferred going do better? | Reported with its range and no verdict. One season is too few                                                                                                                     |

**Why 0.0030?** It's what having already seen the games [was worth](nfl-win-probability-v0.md#how-much-of-the-gap-is-a-head-start) to a copy of nflfastR's model. A gap smaller than that is too small to matter here.

**If the two are truly equal,** this passes about three times in four. If ours is truly 0.0015 worse, about one time in three. That's how weak one season is.

**Is the match even this time?** Only if `vegas_wp` hasn't trained on 2026. Check which seasons it was fitted on before scoring. **Checked 2027-01-01:** nflfastR's models come from its `fastrmodels` package, last released in February 2026, before the season. So it can't have. Check again for a newer release on the day. If it has seen 2026, compare with [the public recipe](nfl-win-probability-v0.md#how-much-of-the-gap-is-a-head-start) fitted through 2025 instead.

## What's being tested

The fitted files as they stand. A test fails if either changes without a new line here.

| Date       | File                               | SHA-256                                                            | Why it changed                                                                                                                                                                                                                                                                       |
| ---------- | ---------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-30 | `data/nfl/win-probability.json`    | `75fdc0dd69302ebb97b722cc6bb700c2ddeecca50adcc6f6f0b0222210a7f52e` | First version                                                                                                                                                                                                                                                                        |
| 2026-12-30 | `data/nfl/fourth-down.json`        | `7e02e9f7a590f6a8db6212635a5531404bde294f3fe6ee7627bda49beb135e78` | First version                                                                                                                                                                                                                                                                        |
| 2026-12-30 | `data/nfl/win-probability.json`    | `76189c917cee371094699cd21e554f48a7a7f0a6fd12c848df4ceeeb48c3a852` | How overtime drives end, refitted: teams down 1 to 3 differ from tied ones, and the fit now runs to the end. [Why](nfl-overtime-v0.md#the-fix-2026-12-30). Nothing else in the file changed. In regulation, only plays in about the last minute and a half move, by up to 2.1 points |
| 2026-12-30 | `data/nfl/gamecall/endgame.bin.gz` | `a6eb196c5b05384d5201ac6ac5e7e715264f65bfc3f6f87e62bf45d5ac5f1e56` | First version. The app now mixes this last-two-minutes model into late one-score answers. This plan's test still judges the two files above on their own                                                                                                                             |
| 2027-01-01 | `pipelines/nfl/season_test.py`     | `cd56700a2f03778fab09cd133cf25da68714c6f092cd9148858317ff7a2ac0f8` | The scoring code, first version. Tried on 2025 with models fitted through 2024                                                                                                                                                                                                       |

- **Until 2026 is opened,** the model and these rules can still change. Each change gets a line with its reason. The rules around the fitted files, such as how the clock runs, are code: score the commit that's live the day before opening.
- **After it's opened,** nothing here changes. A better idea gets its own section, marked as an afterthought.
- **2026 kickoffs and overtime** use what's known through 2025. No 2026 drive starts, which is stricter than the 2024–25 test, where each game's kickoffs were valued with starts from the other test games.

## Running it

1. Re-pin `pbp_2026` and `games`, and run `nfl.build`.
2. Commit, then run `uv run python -m nfl.season_test open`. It refuses before every regular-season game is in, with uncommitted code, or a second time. It writes `nfl-2026-results.json`, which the app's model page reads. The page's wording for every outcome was written in advance (`apps/gamecall/lib/season.ts`).
3. Run `uv run python -m nfl.weekly` to add 2026 to the app. It refuses until step 2 is done.

**The rehearsal.** On 2025, with models fitted through 2024, the code gave a log loss gap to `vegas_wp` of 0.0014 (−0.0006 to +0.0035), a calibration error of 1.8 points against a limit of 3.2, and conversions 2.1 points above the model (−0.6 to +4.9). Those are in line with [2024 and 2025 together](nfl-win-probability-v0.md). By these rules, the first and third answers would both be "can't tell". All three steps were then run on a copy with 2025's games relabeled as 2026.

**What sealed means.** 2026 plays are in the committed decisions table and go through the data checks, and the app shows 2026 records and betting lines. No model has been fitted, chosen or scored on 2026 results.
