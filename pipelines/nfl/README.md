# pipelines/nfl

Turns public NFL play-by-play into one table of coaching decisions, 1999 on, for Gamecall. Two sets of models are built on the same plays: [win probability](#win-probability) in `wp/`, and [fourth-down outcomes](#fourth-down-outcomes) in `fourth/`.

Run from `pipelines/`:

| Command                                                          | What it does                                                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `uv run python -m nfl.download`                                  | Fetch to `nfl/data/raw/` (git-ignored, about 550 MB). Fails if a file differs from its pin |
| `uv run python -m nfl.download --repin pbp_2026 --repin games`   | Take new files on purpose, by name. The old hash stays in the lock file's `history` |
| `uv run python -m nfl.build`                                     | Verify hashes, write `data/nfl/decisions.parquet` and `manifest.json`. Deterministic |
| `uv run pytest tests/test_nfl*`                                  | Rules on made-up plays, plus checks on the committed table. No downloads         |
| `uv run pytest -m live tests/test_nfl_dataset.py`                | Field checks on the raw files                                                    |

## The weekly update

In season, from `pipelines/`:

| Command                                                        | What it does                                                          |
| -------------------------------------------------------------- | --------------------------------------------------------------------- |
| `uv run python -m nfl.download --repin pbp_2026 --repin games` | Takes this week's files                                               |
| `uv run python -m nfl.build`                                   | Adds the week to the decisions table                                  |
| `uv run python -m nfl.weekly`                                  | Adds it to the coaches, teams, league, past games, calls and similar plays |

Then run both test commands, and commit the lock file and `data/nfl/`.

- **Nothing is fitted.** The season is valued by the shipped models, and its ranges come from all 100 refits. They stopped at 2025, so none of them saw any of it. Older seasons keep their values.
- **The study stands.** The tests, how much coaches differ and `docs/evals` stay as they were through 2025, so an old season's score doesn't move from week to week.
- **It needs the working files** in the git-ignored raw folder (`.coaches` and `.draws-2026`, 3.6 GB), so it runs on the computer that has them, not in CI. Making them again takes about 3 hours.
- **It stops until [the 2026 test](../../docs/evals/nfl-2026-plan.md) has been run.** `nfl.wp.data.SHOWN_THROUGH` is the last season the app may show, and `SEALED_FROM` is the first one no fit may see.

**Keep the committed table.** nflverse replaces files in place, so once it does, the old bytes can't be downloaded again; `games.csv` changes daily in season. The committed table is the lasting copy.

## The table

One row per fourth-down choice (go, field goal, punt) and per try (extra point, two-point). Each row has the state from the deciding team's side, the coach listed for that game, that season's rules, the choice and what happened. Row counts by season are in `data/nfl/manifest.json`.

| Column                 | Meaning                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `favored_by`           | Points the team was favored by before the game. Negative: underdog                          |
| `receives_second_half` | Whether the team is due the second-half kickoff. Blank after halftime                       |
| `game_seconds_left`    | In overtime, seconds left in the period                                                     |
| `overtime_rule`        | `any_score` wins, `fg_answer` (a first-drive field goal can be answered), or `both_possess` |
| `kickoff_era`          | First season of the kickoff rules in force                                                  |
| `execution`            | `normal`, `fake` or `botched_snap`                                                          |
| `success`              | Go: first down or touchdown. Kicks and tries: good. Blank for punts                         |

Team codes are today's (LV, LAC, LA) for every season, as nflverse has them; `game_id` keeps the old ones.

## What counts as a decision

| Situation                                                            | Treatment                                       |
| -------------------------------------------------------------------- | ----------------------------------------------- |
| Penalty before the snap, or a declined delay penalty                 | Not a decision                                  |
| Down replayed after a penalty                                        | Not counted. The snap that stood is             |
| Penalty on the defense gives a first down after the snap             | Counted, with outcome `first_down_penalty`      |
| Kneel-down, or running out of the end zone for a deliberate safety   | Not a decision                                  |
| Fake punt or field goal                                              | A go, marked `fake`                             |
| Botched snap in kick formation                                       | The kick it was meant to be, outcome `no_kick`  |
| Botched snap on an ordinary play                                     | A go, marked `botched_snap`                     |
| Two-point try run from kick formation at the 15 (2015 on)            | An extra point that went wrong                  |

**Limits.** A bad snap that nobody noted looks like a fake, so `fake` is a little too large. A replayed go attempt (usually offensive holding) is left out, which makes going look slightly better than it is; the manifest counts every play left out. A go attempt can't be told from a plan to draw the defense offside unless the ball is snapped.

## What the checks found

- **Scores:** all 7,512 games reach their final score, so none were dropped. The errors nflverse reported (2001-02 Jacksonville home games, `2011_13_DET_NO`) are fixed in these files.
- **Missing games:** `1999_01_BAL_STL`, `2000_03_SD_KC` and `2000_06_BUF_MIA` have no plays at nflverse.
- **The seasons don't share one nflfastR version.** Each file records its own (listed in the manifest): 1999 is 5.0, 2000 is 5.1, 2001-05 and 2021-26 are 7.0, and 2006-20 are 6.0 development builds. nflverse no longer rebuilds 1999 and 2000. The table takes no model columns (`wp`, `ep` and the like), and the fields it does use pass the same checks in every season. **Don't compare against nflfastR's `wp` across seasons** without accounting for this.
- **`home_opening_kickoff` is wrong in 149 games,** mostly Jacksonville and Oakland at home. The table reads the opening kickoff itself, which matches the real second half in all but 7 games.
- **Five impossible values** are repaired: two negative timeout counts, two distances past the goal line and one try spotted at the 70.

## Win probability

`wp/` values any state a decision can lead to. The fitted model is `data/nfl/win-probability.json`. Results: [eval note](../../docs/evals/nfl-win-probability-v0.md).

```python
from nfl.wp.engine import State, load

load().win_probability(
    State("kickoff", season=2025, quarter=4, seconds_left=90, score_diff=-3, favored_by=2.5)
)
```

- The answer is for the team that has the ball, is about to receive the kick, or just scored the touchdown. For the other team, take one minus it.
- Pass a polars table with the same columns to value many states at once.
- A state it can't value raises `UnknownState`.
- A leader in the last three minutes gets at least what [three runs and a punt](../../docs/evals/nfl-win-probability-v0.md#running-out-the-clock) would leave it with. This is a rule on top of the fitted model, not in the file.
- Known weak spots: a trailing team still gets about 20% without the ball when it has three timeouts and 48 to 60 seconds, which is probably high. With the ball far from scoring and under 10 seconds left, it gets about 7%, and such teams won 2%.
- `fit(tables, draws)` in `wp/engine.py` refits everything on a resampled set of games, in a few seconds. `draws` maps each game to how many times it was drawn.
- Commands to search for a better model, tune, score and ship are in the eval note. No fit ever reads season 2026.

## Fourth-down outcomes

`fourth/` says what going for it, a field goal and a punt each lead to. The fitted model is `data/nfl/fourth-down.json`. Results: [eval note](../../docs/evals/nfl-fourth-down-outcomes-v0.md).

```python
from nfl.fourth.engine import Fourth, load
from nfl.wp import engine as wp

state = Fourth(
    season=2025,
    quarter=4,
    seconds_left=300,
    score_diff=-2,
    favored_by=1.5,
    yards_to_goal=40,
    yards_to_go=3,
)
load().value(state, wp.load())  # legal, chance of success and win probability, by action
```

- `outcomes(state, "go")` lists every result with its chance and the next state. `mine` says whose side that state is seen from.
- Pass a list of states, or a polars table with the same columns, to value many at once.
- Between 3:20 and 0:16 left in a half, `value` gives a play that stops the clock every [length real ones have taken](../../docs/evals/nfl-win-probability-v0.md#real-play-lengths-2026-12-30). Otherwise it takes the usual one.
- `fit(tables, draws)` in `fourth/engine.py` refits all three in about 2 seconds. `draws` works as it does for win probability, so one resample can refit everything.
- Field goals over 70 yards aren't legal here. A state that makes no sense raises `UnknownState`.
- Known weak spot: conversions ran 3.1 points above predictions in 2024–25.

## Refits and the app's files

`draws.py` refits both sets of models on 50 resampled sets of games, for ranges. `export_web.py` packs the shipped fit and the refits into `data/nfl/gamecall/`, which `apps/gamecall` downloads. Why the app runs in the browser: [ADR-018](../../docs/adr/018-gamecall-runs-in-the-browser.md).

| Command                            | What it does                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `uv run python -m nfl.draws`       | 50 joint refits from a fixed seed, about 6 minutes. Written to the git-ignored raw folder      |
| `uv run python -m nfl.endgame_draws` | The last-two-minutes model for the shipped fit and the same 50 refits, about 8 minutes and 0.9 GB in the raw folder |
| `uv run python -m nfl.export_web`  | Packs them with the run and pass tables, and writes this engine's answers to 400 fourth downs, 120 tries, 120 kickoffs and 200 overtime decisions for the app's engine to match |
| `uv run python -m nfl.similar` | Packs past decisions through 2025 for the app's "Similar situations", from the committed table alone |

`ranges.py` tests those ranges on seasons played by `simulate.py`, where the true odds are known, and sets the margin the app adds to them. [Results](../../docs/evals/nfl-range-coverage-v0.md). Raw results stay in the git-ignored raw folder, so a run can stop and pick up again.

| Command                              | What it does                                                                |
| ------------------------------------ | --------------------------------------------------------------------------- |
| `uv run python -m nfl.ranges truth`  | The true odds of every option in 400 real situations, about 15 minutes      |
| `uv run python -m nfl.ranges run 12` | 12 simulated histories, each fitted 40 times, about an hour                 |
| `uv run python -m nfl.ranges margins`| The margins, from half the situations                                       |
| `uv run python -m nfl.ranges report` | Checks them on the other half and writes the numbers the eval note uses     |
| `uv run python -m nfl.agree`         | Our clear calls against nfl4th's picks, about 25 minutes. Needs its files   |

`ranges_again.py` repeats the test on new situations and histories with the margins as they are. It [narrowly missed](../../docs/evals/nfl-range-recheck-v1.md). Run `truth`, `run 8` and `refits`, then `report`: about an hour and a half in all. Run it again if `win-probability.json` or `fourth-down.json` changes, unless only the overtime model (`drives`) did.

`overtime_ranges.py` runs the same test in overtime. It passed only once the next score wins, so the app shows no label before that. [Results](../../docs/evals/nfl-overtime-v0.md). `truth` takes about 3 minutes and `run 12` about 25. `wp/drives.py` tests how overtime drives are modeled.

`checks.py` asks whether the engine holds up as a whole on real games before 2024: whether teams won as often as their choice's value said, whether a better situation ever looks worse, and how many calls are clear. [Results](../../docs/evals/nfl-whole-engine-v0.md).

`season_plan.py` measures how much one season can show, for [the sealed 2026 test](../../docs/evals/nfl-2026-plan.md). If you refit or change a fitted file before that test, add a line to the plan: a test fails until you do.

`early.py` counts what runs and passes on first to third down led to since 2018, by down, distance and field zone, redrawn with the same 50 sets of games. The app walks those tables down by down to the fourth-down models. At first and 10, playing the usual mix of runs and passes lands 0.4 points from the win probability model on average across 150 situations. They describe what each call has led to, not what the other call would have done.

`teams.py` writes `teams.json`: every team in every season since 1999, under the name it had then. It holds how strong and how high-scoring that season's pregame lines say each team was against its own season, its stadium and the roofs that place can have, and its record, scoring, fourth downs and field goals. The strength numbers set the point spread and expected total the model takes as inputs; the rest is only displayed. Season 2026 stays sealed: nothing here fits, chooses or scores a model on it, and the lines are set before kickoff. The derived spread misses the real one by about 2 points on average. Rerun it for a new week: `uv run python -m nfl.teams`.

**After changing or refitting a model, run both,** then `pnpm --filter @dwl/gamecall-engine test`. A test here fails if the packed fit is out of date.

## Coach grades

`coaches/` grades every head coach since 1999 on fourth downs and tries, always with models that never saw the game. The app's coach pages read its files. [Results](../../docs/evals/nfl-coach-grades-v0.md).

| Command                              | What it does                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `uv run python -m nfl.draws 100`     | 100 joint refits. Each game is judged by the ones that missed it                 |
| `uv run python -m nfl.coaches fit`   | Five more fits that each miss a fifth of games, about 10 minutes                 |
| `uv run python -m nfl.coaches endings` | The last-two-minutes model for each of those fits, with every season's own rules and kickers, about 30 minutes. Takes 1 GB of disk |
| `uv run python -m nfl.coaches value` | All 144,009 decisions under every fit, about 2 hours. Needs Node. Can be resumed |
| `uv run python -m nfl.coaches late` | Only the decisions the last two minutes could matter to, when nothing else changed |
| `uv run python -m nfl.coaches grade` | Scores, tests and the app's files in `data/nfl/gamecall/coaches`, half a minute  |
| `uv run python -m nfl.coaches.checks` | What the scores lean on, and picked spots, under a minute. [Results](../../docs/evals/nfl-coach-checks-v1.md) |

## Past games

`games/` works out each team's chance before every play since 1999, with models that never saw the game, and packs them for the app. It needs the coach grades above. [Checks](../../docs/evals/nfl-past-games-v0.md) · [Why files](../../docs/adr/019-gamecall-past-games-as-files.md)

| Command                            | What it does                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `uv run python -m nfl.games value`  | 1.2 million plays, about 45 minutes. Needs Node                                 |
| `uv run python -m nfl.games late` | Only the plays the last two minutes could matter to, when nothing else changed |
| `uv run python -m nfl.games export` | Checks them and writes one file a season to `data/nfl/gamecall/games`, 2 minutes |
| `uv run python -m nfl.calls`        | The costliest and smartest calls, for `data/nfl/gamecall/calls`, seconds. Run it last. [Checks](../../docs/evals/nfl-calls-v0.md) |

## Teams and the league

`trends.py` adds the coaches' seasons up into team seasons, and counts how the league's decisions changed. It reads only committed files. [Results](../../docs/evals/nfl-trends-v0.md)

| Command                       | What it does                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `uv run python -m nfl.trends` | Writes `data/nfl/gamecall/trends.json`, seconds. Run it after either of the two above |

## Source, license and credit

The public dataset is written from the past-games files each time the app is built (`apps/gamecall/lib/dataset.ts`), so it needs no step here. `uv run python -m nfl.figures` redraws the case study's charts.

Data: [nflverse-data](https://github.com/nflverse/nflverse-data), `pbp` and `schedules` releases, built with [nflfastR](https://github.com/nflverse/nflfastR). The repository is marked CC BY 4.0, so keep this credit wherever the table is used. The underlying NFL data belongs to its owners and is governed by their terms. No play descriptions or full play rows are stored in this repo.
