"""The one-time test of the 2026 season. Its rules: docs/evals/nfl-2026-plan.md

    uv run python -m nfl.season_test rehearse    # the same scoring on 2025, to try the code
    uv run python -m nfl.season_test open        # score 2026. Works once

`open` writes docs/evals/nfl-2026-results.json and won't run again while that exists. It refuses
before the last regular-season game is in, and with uncommitted code. Once it has run, the app can
show 2026 (`nfl.weekly`).

`rehearse` fits on seasons before 2025, as the shipped files would have seen it. 2025 had already
been scored, and nothing is chosen from what it prints.
"""

import json
import subprocess
import sys
from dataclasses import replace
from datetime import date

import numpy as np
import polars as pl

from nfl import checks
from nfl.download import RAW, verify_inputs
from nfl.fourth import data as fourth_data
from nfl.fourth import engine as fourth
from nfl.fourth import go
from nfl.fourth.evaluate import from_decisions
from nfl.season_plan import THEIRS, by_chance
from nfl.wp import data as wp_data
from nfl.wp import engine as wp
from nfl.wp.evaluate import Games, losses, states, with_kickoffs
from nfl.wp.kickoff import kickoff_era

SEASON = wp_data.SEALED_FROM
SMALL = 0.0030  # a log loss gap under this is too small to matter: what a head start was worth
OLD_TARGET = 1.5  # points of calibration error, fair on two seasons and not on one
RAN_HIGH = 3.1  # points conversions ran above the model in 2024 and 2025
FEWEST_GAMES = 270  # a regular season is 272, less any that are never played


class NotReady(Exception):
    pass


# --- The rules -----------------------------------------------------------------------------------


def as_accurate(low: float, high: float) -> dict[str, bool]:
    """From the range of our log loss less theirs. Both can be true."""
    return {"as_good": high < SMALL, "worse": low > 0}


def chances_right(error: float, limit: float) -> str:
    return "no problem found" if error < limit else "a problem"


def still_high(low: float, high: float) -> str:
    """From the range of conversions, actual less predicted, in points."""
    if low > 0:
        return "still open"
    return "closed" if high >= 0 and high < RAN_HIGH else "can't tell"


# --- Scoring -------------------------------------------------------------------------------------


def spread(rows: pl.DataFrame, values: np.ndarray, times: float = 1) -> dict:
    low, high = Games(rows["game_id"]).mean_range(values)
    return {"value": times * float(values.mean()), "low": times * low, "high": times * high}


def chance_of_winning(win: wp.Engine, first: pl.DataFrame) -> dict:
    """Every regulation first down with a `vegas_wp`."""
    first = first.drop_nulls([THEIRS])
    p, won = win.win_probability(states(first, "first_down")), first["won"].to_numpy()
    theirs, games = first[THEIRS].to_numpy(), Games(first["game_id"])
    gap = spread(first, losses(p, won) - losses(theirs, won))
    error, by_luck = games.calibration(p, won)[0], by_chance(games, p, won)
    return {
        "first_downs": first.height, "games": int(games.n),
        "accuracy": {
            "ours": float(losses(p, won).mean()), "theirs": float(losses(theirs, won).mean()),
            "gap": gap, "verdict": as_accurate(gap["low"], gap["high"]),
        },
        "calibration": {
            "error": error, "theirs": games.calibration(theirs, won)[0],
            "by_luck": by_luck[0], "limit": by_luck[1],
            "verdict": chances_right(error, by_luck[1]), "old_target": OLD_TARGET,
        },
    }  # fmt: skip


def conversions(model: fourth.FourthDown, goes: pl.DataFrame) -> dict:
    """Fourth downs teams went for, actual less predicted."""
    rows = goes.filter(pl.col("fourth") == 1)
    p, made = model.go.convert.predict(go.inputs(rows)), rows["success"].cast(pl.Float64).to_numpy()
    gap = spread(rows, made - p, 100)
    return {
        "tries": rows.height, "made": 100 * float(made.mean()), "predicted": 100 * float(p.mean()),
        "gap": gap, "verdict": still_high(gap["low"], gap["high"]),
    }  # fmt: skip


def kicked_instead(win: wp.Engine, model: fourth.FourthDown, rows: pl.DataFrame) -> dict:
    """Teams that kicked where the model preferred going: won, less what it said kicking was
    worth. No verdict: one season is too few."""
    worth = checks.values(model, win, from_decisions(rows))
    pick = rows["choice"].replace_strict({c: i for i, c in enumerate(checks.CHOICES)}).to_numpy()
    said = worth[np.arange(len(pick)), pick]
    some = np.isfinite(said) & (pick > 0) & (worth[:, 0] >= np.nanmax(worth, axis=1))
    home = (pl.col("team") == pl.col("home_team")).cast(pl.Int8) * 2 - 1
    won = rows.select(((home * pl.col("margin")).sign() + 1) / 2).to_series().to_numpy()
    return {
        "calls": int(some.sum()), "said": 100 * float(said[some].mean()),
        "won": 100 * float(won[some].mean()),
        "gap": spread(rows.filter(pl.Series(some)), (won - said)[some], 100),
    }  # fmt: skip


def score(win: wp.Engine, model: fourth.FourthDown, season: int) -> dict:
    """The four results, on one regular season."""
    regular = pl.col("season_type") == "REG"
    columns = tuple(dict.fromkeys([*fourth_data.EXTRA, THEIRS]))
    plays = wp_data.load_plays(RAW, columns, through=season).filter(
        (pl.col("season") == season) & regular
    )
    first = wp_data.build_tables(plays, (THEIRS,), for_test=True).first_downs
    goes = fourth_data.build_tables(plays, for_test=True).goes
    table = checks.decisions(season, season).filter(regular)
    table = table.join(checks.results(), on="game_id", how="left", maintain_order="left")
    return {
        "season": season,
        "winning": chance_of_winning(win, first),
        "conversions": conversions(model, goes),
        "kicked_instead": kicked_instead(win, model, table),
    }


# --- Running it ----------------------------------------------------------------------------------


def check_season(games: pl.DataFrame, played: set[str]) -> None:
    """Stops unless every regular-season game has a result and its plays."""
    regular = games.filter((pl.col("season") == SEASON) & (pl.col("game_type") == "REG"))
    waiting = regular.filter(
        pl.col("home_score").is_null() | ~pl.col("game_id").is_in(list(played))
    )
    if regular.height < FEWEST_GAMES or waiting.height:
        raise NotReady(
            f"{regular.height - waiting.height} of {regular.height} regular-season games are in"
        )


def committed_code() -> str:
    """The commit being scored. Stops if any code here isn't in it."""

    def git(*args: str) -> str:
        found = subprocess.run(["git", *args], capture_output=True, text=True, check=True)
        return found.stdout.strip()

    top = git("rev-parse", "--show-toplevel")
    if changed := git("-C", top, "status", "--porcelain", "--", "pipelines/**/*.py"):
        raise NotReady(f"commit the code first:\n{changed}")
    return git("rev-parse", "HEAD")


def open_season() -> dict:
    """Scores the fitted files as they stand, and writes the result whatever it says."""
    if wp_data.RESULTS.exists():
        raise NotReady(f"{SEASON} has been scored: {wp_data.RESULTS.name}")
    commit, inputs = committed_code(), verify_inputs(RAW)
    games = pl.read_csv(RAW / "games.csv", null_values=["NA"], infer_schema_length=None)
    ids = pl.read_parquet(RAW / f"play_by_play_{SEASON}.parquet", columns=["game_id"])
    check_season(games, set(ids["game_id"].unique()))
    table = checks.decisions(SEASON, SEASON).filter(pl.col("season_type") == "REG")
    due = games.filter((pl.col("season") == SEASON) & (pl.col("game_type") == "REG")).height
    if table["game_id"].n_unique() < due:
        raise NotReady("the decisions table is out of date: run `nfl.build`")
    body = {
        "opened": date.today().isoformat(),
        "commit": commit,
        "inputs": {k: inputs[k] for k in ("games", f"pbp_{SEASON}")},
        **score(wp.load(), fourth.load(), SEASON),
    }
    wp_data.RESULTS.write_text(json.dumps(body, indent=1) + "\n")
    return body


def rehearse(season: int = SEASON - 1) -> dict:
    verify_inputs(RAW)
    plays = fourth_data.load_plays(RAW, through=season - 1)
    win = wp.fit(wp_data.build_tables(plays))
    # A season's new kickoff rules aren't known before it, so it borrows the latest ones.
    normal = win.kickoffs.normal
    borrowed = {kickoff_era(season): normal[max(normal)], **normal}
    win = with_kickoffs(win, replace(win.kickoffs, normal=borrowed))
    return score(win, fourth.fit(fourth_data.build_tables(plays)), season)


def main(step: str) -> int:
    steps = {"rehearse": rehearse, "open": open_season}
    if step not in steps:
        print(__doc__)
        return 2
    try:
        print(json.dumps(steps[step](), indent=1))
    except NotReady as error:
        print(f"not scored: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else ""))
