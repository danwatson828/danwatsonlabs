"""The chance of winning before every play, from models that didn't train on the game.

    uv run python -m nfl.games value     # about half an hour, after `nfl.coaches fit`

- First and 10: the win probability model.
- Other first to third downs: down by down to the next first down, with the league's usual mix of
  runs and passes from the years around that season (`nfl.early`), also without the game.
- Fourth downs and tries: each option's value from `nfl.coaches value`, in the league's usual mix.
- Overtime: the overtime model, on first downs and kickoffs. It has no answer on second and third
  down, so those are blank.
"""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import polars as pl

from nfl import early
from nfl.coaches import endings, fits
from nfl.coaches.states import FOLDS
from nfl.wp.engine import MODEL, UnknownState

ENGINE = Path(__file__).parents[3] / "packages/gamecall-engine/scripts/plays.ts"
# Runs and passes lead to different things in different years, so each stretch has its own tables.
YEARS = [(1999, 2005), (2006, 2011), (2012, 2017), (2018, 2025)]
PARTS = 7
OUT = fits.OUT


def early_tables(plays: pl.DataFrame) -> list[dict]:
    """For each group of games left out: the tables for each season."""
    rows = early.rows(plays)
    out = []
    for k in range(FOLDS):
        used = fits.games_used(f"fold-{k}")
        found = {}
        for first, last in YEARS:
            body = early.fit(rows.filter(pl.col("season").is_between(first, last)), used)
            found |= {str(y): body for y in range(first, last + 1)}
        out.append(found)
    return out


def engine_rows(t: pl.DataFrame) -> dict[str, list]:
    return t.select(
        "season", "playoff", "quarter", "seconds_left", "score_diff", "favored_by", "yards_to_goal",
        "yards_to_go", "roof", "home", "timeouts", "opponent_timeouts", "receives_second_half",
        "fold", total="total_line",
        down=pl.col("down").fill_null(0),
        free_kick=pl.col("free_kick").cast(pl.Int8),
    ).to_dict(as_series=False)  # fmt: skip


def run_part(name: str, version: Path, late: Path, t: pl.DataFrame) -> np.ndarray:
    rows, out = OUT / f".{name}.json", OUT / f".{name}.out"
    rows.write_text(json.dumps(engine_rows(t)))
    try:
        subprocess.run(["node", str(ENGINE), *map(str, (version, rows, out, late))], check=True)
        return np.fromfile(out).reshape(-1, 3)
    finally:
        rows.unlink(missing_ok=True)
        out.unlink(missing_ok=True)


def overtime(t: pl.DataFrame, new: bool = False) -> np.ndarray:
    """First downs and kickoffs in overtime. The rest stay blank."""
    out = np.full(t.height, np.nan)
    kind = (
        pl.when((pl.col("event") == "kickoff") & pl.col("free_kick"))
        .then(pl.lit("free_kick"))
        .when(pl.col("event") == "kickoff")
        .then(pl.lit("kickoff"))
        .otherwise(pl.lit("first_down"))
    )
    can = (pl.col("event") == "kickoff") | (pl.col("down") == 1)
    states = t.with_columns(kind=kind, playoff=pl.col("playoff") == 1).select(
        "kind", "season", "quarter", "seconds_left", "score_diff", "favored_by", "playoff", "home",
        "timeouts", "opponent_timeouts", "possession", "yards_to_goal",
        receives_second_half=pl.lit(None, pl.Boolean),
    )  # fmt: skip
    rows = np.flatnonzero(t.select(can.fill_null(False)).to_series().to_numpy())
    fold = t["fold"].to_numpy()
    for i in rows:
        try:
            win = fits.load(fits.SHIPPED if new else f"fold-{fold[i]}", new).win
            out[i] = win.win_probability(states[int(i)])[0]
        except UnknownState:
            continue
    return out


def value_all(plays: pl.DataFrame, t: pl.DataFrame, before: np.ndarray | None = None) -> np.ndarray:
    """Row x (chance of winning, with a run, with a pass), for the team with the ball. Given the
    values from `before`, only plays the last two minutes could matter to are valued again."""
    fits._load()
    tables = early_tables(plays)
    out = np.full((t.height, 3), np.nan) if before is None else before.copy()
    regulation = ((t["quarter"] <= 4) & (t["event"] != "try")).to_numpy()
    if before is not None:
        regulation &= ((t["quarter"] == 4) & (t["seconds_left"] <= endings.FROM)).to_numpy()
    fold, order = t["fold"].to_numpy(), np.arange(t.height)
    jobs = []
    for k in range(FOLDS):
        version = OUT / f".games-{k}.bin.gz"
        version.write_bytes(fits.packed(f"fold-{k}", tables[k]))
        late = OUT / f".games-{k}.late"
        late.write_text(json.dumps(endings.for_engine(f"fold-{k}")))
        rows = np.flatnonzero(regulation & (fold == k))
        jobs += [(f"games-{k}-{p}", version, late, rows[p::PARTS]) for p in range(PARTS)]

    def one(job: tuple) -> None:
        name, version, late, rows = job
        out[rows] = run_part(name, version, late, t[rows])
        print("valued", name, len(rows), flush=True)

    with ThreadPoolExecutor(PARTS) as pool:
        list(pool.map(one, jobs))
    for k in range(FOLDS):
        (OUT / f".games-{k}.bin.gz").unlink()
        (OUT / f".games-{k}.late").unlink()
    if before is not None:
        return out  # overtime is as it was
    extra = order[(t["quarter"] > 4).to_numpy() & (t["event"] != "try").to_numpy()]
    out[extra, 0] = overtime(t[extra])
    return out


def value_new(t: pl.DataFrame) -> np.ndarray:
    """The same for the season no version saw, from the shipped models and the app's own table of
    what runs and passes lead to. `nfl.coaches.value.value_new` comes first."""
    out, name = np.full((t.height, 3), np.nan), "games-new"
    version, late = OUT / f".{name}.bin.gz", OUT / f".{name}.late"
    early_downs = json.loads((MODEL.parent / "early-downs.json").read_text())
    version.write_bytes(fits.packed(fits.SHIPPED, {str(fits.NEW): early_downs}, new=True))
    late.write_text(json.dumps(endings.for_engine(fits.SHIPPED)))
    kind = (t["event"] != "try").to_numpy()
    rows = np.flatnonzero((t["quarter"] <= 4).to_numpy() & kind)
    try:
        out[rows] = run_part(name, version, late, t[rows])
    finally:
        version.unlink()
        late.unlink()
    extra = np.flatnonzero((t["quarter"] > 4).to_numpy() & kind)
    out[extra, 0] = overtime(t[extra], new=True)
    return out
