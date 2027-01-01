"""What the rest of the league does in a spot like this one, that season.

Boosted trees on every other coach's decisions since 1999, with the season as an input: the coach
being graded is left out. Fitting each season alone predicted worse on coaches held out: log loss
0.202 against 0.171.
"""

from concurrent.futures import ProcessPoolExecutor

import numpy as np
import polars as pl
import xgboost as xgb

from nfl.coaches.value import OPTIONS

ROUNDS = 300
SETTINGS = {
    "objective": "multi:softprob", "max_depth": 5, "eta": 0.1, "min_child_weight": 10,
    "subsample": 0.8, "colsample_bytree": 0.8, "tree_method": "hist", "seed": 1,
}  # fmt: skip
WORKERS = 3


def inputs(d: pl.DataFrame) -> np.ndarray:
    """What a coach can see: the spot, the score, the clock and the pregame line."""
    return d.select(
        pl.col(c).cast(pl.Float32)
        for c in (
            "yards_to_goal", "yards_to_go", "half_seconds_left", "favored_by", "total_line",
            "team_timeouts", "opponent_timeouts", "season",
        )
    ).with_columns(
        d.select(
            diff=(pl.col("team_score") - pl.col("opponent_score")).cast(pl.Float32),
            # Overtime sits past the end of the game.
            clock=pl.when(pl.col("quarter") > 4)
            .then(-1)
            .otherwise("game_seconds_left")
            .cast(pl.Float32),
        )
    ).to_numpy()  # fmt: skip


def choice(d: pl.DataFrame) -> np.ndarray:
    """The option chosen, as its place in `OPTIONS`."""
    places = {name: i for options in OPTIONS.values() for i, name in enumerate(options)}
    return d["choice"].replace_strict(places).to_numpy()


_data = None


def _load(x: np.ndarray, y: np.ndarray, coach: np.ndarray) -> None:
    global _data
    _data = x, y, coach


def _without(coach: str) -> np.ndarray:
    x, y, coaches = _data
    his = coaches == coach
    settings = SETTINGS | {"num_class": int(y.max()) + 1}
    fitted = xgb.train(settings, xgb.DMatrix(x[~his], label=y[~his]), ROUNDS)
    return fitted.predict(xgb.DMatrix(x[his]))


def usual(d: pl.DataFrame) -> np.ndarray:
    """How often the rest of the league takes each option: decision x option, NaN where a decision
    has fewer. A share for a kick that isn't legal is dropped later (`scoring.over_average`)."""
    out = np.full((d.height, 3), np.nan)
    for kind, options in OPTIONS.items():
        rows = np.flatnonzero((d["decision_type"] == kind).to_numpy())
        some = d[rows]
        coach = some["coach"].to_numpy()
        names = sorted(set(coach))
        args = (inputs(some), choice(some), coach)
        with ProcessPoolExecutor(WORKERS, initializer=_load, initargs=args) as pool:
            for name, share in zip(names, pool.map(_without, names), strict=True):
                out[np.ix_(rows[coach == name], range(len(options)))] = share
    return out


def usual_in(d: pl.DataFrame, season: int) -> np.ndarray:
    """The same, for one season's decisions alone, learned from that season and those before."""
    out = np.full((d.height, 3), np.nan)
    for kind, options in OPTIONS.items():
        rows = np.flatnonzero((d["decision_type"] == kind).to_numpy())
        some = d[rows]
        _load(inputs(some), choice(some), some["coach"].to_numpy())
        coach, now = some["coach"].to_numpy(), (some["season"] == season).to_numpy()
        for name in np.unique(coach[now]):
            at = rows[(coach == name) & now]
            out[np.ix_(at, range(len(options)))] = _without(name)[now[coach == name]]
    return out[(d["season"] == season).to_numpy()]
