"""Values every decision with models that didn't see its game.

The app's TypeScript engine does regulation, because it's about 20 times faster than the Python one
it is checked against. Python does overtime, which the app doesn't cover.
"""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import polars as pl

from nfl.coaches import endings, fits
from nfl.coaches.states import folds
from nfl.fourth.evaluate import from_decisions
from nfl.wp import engine as wp

ENGINE = Path(__file__).parents[3] / "packages/gamecall-engine/scripts/value.ts"
AT_ONCE = 7
# The options in the order the numbers come out in.
OPTIONS = {"fourth_down": ("go", "field_goal", "punt"), "try": ("extra_point", "two_point")}
NUMBERS = ["v0", "v1", "v2", "s0", "s1", "after"]


def folds_of(d: pl.DataFrame) -> pl.Series:
    """The group each row's game is in."""
    return d.select("game_id").join(
        folds(fits._tables[0].games), on="game_id", how="left", maintain_order="left"
    )["fold"]


def rows_for_engine(d: pl.DataFrame, fold: pl.Series | pl.Expr) -> dict[str, list]:
    s = from_decisions(d).with_columns(
        d["after", "after_mine", "after_quarter", "after_seconds", "after_diff", "after_spot",
          "after_timeouts", "after_opponent_timeouts"],
        is_try=d["decision_type"] == "try",
        fold=fold,
        decides=d["quarter"] <= 4,
    )  # fmt: skip
    # What follows a play in regulation can't be an overtime state, except its start.
    s = s.with_columns(pl.col(pl.Boolean).cast(pl.Int8)).with_columns(
        after=pl.when(pl.col("quarter") <= 4).then("after")
    )
    return s.to_dict(as_series=False)


def run_engine(name: str, d: pl.DataFrame, new: bool = False) -> np.ndarray:
    """The six numbers for every row, from the TypeScript engine. Overtime rows are blank."""
    fold = pl.lit(0) if new else folds_of(d)  # in the new season, any group gives the same answer
    work = [fits.OUT / f".{name}.{part}" for part in ("bin.gz", "json", "out", "late")]
    work[0].write_bytes(fits.packed(name, new=new))
    work[1].write_text(json.dumps(rows_for_engine(d, fold)))
    work[3].write_text(json.dumps(endings.for_engine(name)))
    try:
        subprocess.run(["node", str(ENGINE), *map(str, work)], check=True)
        return np.fromfile(work[2]).reshape(-1, len(NUMBERS))
    finally:
        for path in work:
            path.unlink(missing_ok=True)


# --- Python: overtime, and the check -------------------------------------------------------------


def after_state(r: dict) -> dict:
    """The next state as `nfl.wp.engine.State` fields."""
    mine = r["after_mine"]
    side = 1 if mine else -1
    home = 0.5 if r["neutral_site"] else float(r["is_home"])
    gets_it = r["receives_second_half"]
    level = r["after"] == "regulation"
    first_half = r["after_quarter"] <= 2
    kind = {"half": "kickoff", "regulation": "regulation_over"}.get(r["after"], r["after"])
    return {
        "kind": kind, "season": r["season"], "quarter": 4 if level else r["after_quarter"],
        "seconds_left": r["after_seconds"], "score_diff": int(r["after_diff"]),
        "favored_by": side * r["favored_by"], "playoff": r["season_type"] == "POST",
        "home": home if mine else 1 - home, "timeouts": int(r["after_timeouts"]),
        "opponent_timeouts": int(r["after_opponent_timeouts"]), "yards_to_goal": r["after_spot"],
        "receives_second_half": (gets_it if mine else not gets_it) if first_half else None,
        "possession": r["after_possession"],
    }  # fmt: skip


def in_python(name: str, d: pl.DataFrame, new: bool = False) -> np.ndarray:
    """The same six numbers from the Python engine, one row at a time. NaN where the rules leave
    nothing to value."""
    version, out = fits.load(name, new), np.full((d.height, len(NUMBERS)), np.nan)
    win = version.win
    for i, r in enumerate(d.to_dicts()):
        model = version.fourth[r["season"]]
        if r["decision_type"] == "fourth_down":
            state = from_decisions(d[i]).with_columns(possession=d[i]["possession"])
            if r["quarter"] > 4:
                state = state.with_columns(receives_second_half=None)
            found = model.value(state, win)
            out[i, :3] = found["value"].fill_null(np.nan)
            out[i, 3:5] = found["success"][:2].fill_null(np.nan)
        else:
            out[i, :5] = try_values(win, r)
        if r["after"] == "final":
            continue
        try:
            p = win.win_probability(wp.State(**after_state(r)))
            out[i, 5] = p if r["after_mine"] else 1 - p
        except wp.UnknownState:
            continue  # a rare overtime ending the drive counter can't place
    return out


def try_values(win: wp.Engine, r: dict) -> list[float]:
    made, two = win.tries.kick(r["season"]), win.tries.two_point
    home = 0.5 if r["neutral_site"] else float(r["is_home"])
    gets_it = r["receives_second_half"]
    extra = r["quarter"] > 4

    def then(points: int) -> float:
        diff = r["team_score"] - r["opponent_score"] + points
        kick = wp.State(
            "kickoff", r["season"], r["quarter"], r["half_seconds_left"], -diff,
            -r["favored_by"], r["season_type"] == "POST", 1 - home, r["opponent_timeouts"],
            r["team_timeouts"], None, None if gets_it is None else not gets_it,
            r["possession"] + 1 if extra else None,
        )  # fmt: skip
        return 1 - win.win_probability(kick)

    none, one, both = then(0), then(1), then(2)
    return [made * one + (1 - made) * none, two * both + (1 - two) * none, np.nan, made, two]


# --- Everything ----------------------------------------------------------------------------------


def late(d: pl.DataFrame) -> np.ndarray:
    """The decisions the last two minutes could matter to."""
    return ((d["quarter"] == 4) & (d["half_seconds_left"] <= endings.FROM)).to_numpy()


def numbers_for(name: str, some: pl.DataFrame, new: bool = False) -> np.ndarray:
    numbers = run_engine(name, some, new)
    extra = np.flatnonzero(some["quarter"].to_numpy() > 4)
    numbers[extra] = in_python(name, some[extra], new)
    # The game is over, so the result is what's left.
    over = (some["after"] == "final").to_numpy()
    numbers[over, 5] = some["won"].to_numpy()[over]
    return numbers


def value(name: str, d: pl.DataFrame, only: np.ndarray | None = None) -> str:
    """Writes one version's numbers for the games it left out, with the row each belongs to. With
    `only`, those rows are valued again and the rest are kept."""
    out = fits.OUT / f"values-{name}.npz"
    if out.exists() and only is None:
        return name
    every = np.flatnonzero(fits.left_out(name, d["game_id"].to_numpy()))
    rows = every if only is None else every[only[every]]
    numbers = numbers_for(name, d[rows])
    if only is not None:
        with np.load(out) as f:
            if not np.array_equal(f["rows"], every):
                raise ValueError(f"{out.name} is for other decisions")
            kept = f["numbers"]
        kept[only[every]] = numbers
        numbers = kept
    np.savez(out, rows=every, numbers=numbers)
    return name


def extra(d: pl.DataFrame) -> np.ndarray:
    return (d["quarter"] > 4).to_numpy()


def value_all(d: pl.DataFrame, draws: int, only: np.ndarray | None = None) -> None:
    fits._load()
    with ThreadPoolExecutor(AT_ONCE) as pool:
        for name in pool.map(lambda n: value(n, d, only), fits.names(draws)):
            print("valued", name, flush=True)


def value_new(d: pl.DataFrame, draws: int) -> None:
    """Every version's numbers for the season none of them saw, which changes each week. `rows`
    counts on from the seasons before."""
    rows = np.flatnonzero((d["season"] == fits.NEW).to_numpy())
    some = d[rows]
    endings.write_shipped()

    def one(name: str) -> None:
        np.savez(new_path(name), rows=rows, numbers=numbers_for(name, some, new=True))

    with ThreadPoolExecutor(AT_ONCE) as pool:
        list(pool.map(one, [fits.SHIPPED, *(n for n in fits.names(draws) if "draw" in n)]))


def new_path(name: str) -> Path:
    return fits.OUT / f"new-values-{name}.npz"
