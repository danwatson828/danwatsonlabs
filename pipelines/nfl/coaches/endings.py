"""The last-two-minutes model for past games: every season's rules, and never a game it saw.

Kicking and kickoffs changed a lot since 1999, and late in a close game that's worth up to 13
points. So each group of games left out (`nfl.coaches.fits`) gets a table for every season, with
that season's rules and kickers.

A resampled refit has one table, for today's rules. For an older season it's moved, in log odds, by
as much as the season moves the table of the group its game is in. Neither saw the game.

Tables are log odds for one-score leads in whole steps, in the git-ignored raw folder.
packages/gamecall-engine/scripts/late.ts reads them.
"""

import json
import pickle
from concurrent.futures import ProcessPoolExecutor
from functools import cache
from pathlib import Path

import numpy as np
import polars as pl

from nfl import endgame, endgame_draws
from nfl.coaches import fits
from nfl.coaches.states import FITTED_THROUGH, FOLDS, folds
from nfl.endgame_pack import LEVELS, SHAPE, odds, one_score, unpack
from nfl.wp import engine as wp
from nfl.wp import first_down as fd

NOW = FITTED_THROUGH + 1  # the rules the refits' tables are for
STEP = 5000  # to 1 in log odds
# A play or two can cross into the last two minutes from here (`NEEDED_FROM` in ending.ts).
FROM = 300
WORKERS = endgame_draws.WORKERS


def table_path(name: str, season: int) -> Path:
    return fits.OUT / f"ending-{name}-{season}.bin"


def weights_path(name: str) -> Path:
    return fits.OUT / f"ending-{name}.json"


def steps(table: np.ndarray) -> np.ndarray:
    return np.rint(odds(one_score(table)) * STEP).astype("<i2")


def read(name: str, season: int) -> np.ndarray:
    return np.fromfile(table_path(name, season), "<i2").reshape(SHAPE)


@cache
def _plays() -> tuple:
    """Late plays, kicks and late first downs through 2025, with the group each game is in."""
    path = endgame_draws.folder() / "endgame-plays.pkl"
    if not path.exists():
        endgame_draws.prepare()
    rows, kicks, seen, _ = pickle.loads(path.read_bytes())
    return rows, kicks, seen


def solve(job: tuple[str, int]) -> str:
    """One table: a group left out under one season's rules, or a refit under today's."""
    name, season = job
    out = table_path(name, season)
    if out.exists():
        return out.name
    if name.startswith("draw"):
        number = int(name.removeprefix("draw-"))
        endgame_draws.fit_one(number)
        found = endgame_draws.saved(number).model.first_down
    else:
        rows, kicks, seen = _plays()
        held = int(name.removeprefix("fold-"))
        every = pl.concat([d.select("game_id", "season") for d in (rows, kicks, seen)])
        used = _groups().filter(pl.col("fold") != held)["game_id"].implode()
        if every.filter(~pl.col("game_id").is_in(_groups()["game_id"].implode())).height:
            raise ValueError("a play's game isn't in any group")
        rows, kicks = (d.filter(pl.col("game_id").is_in(used)) for d in (rows, kicks))
        win = wp.load(fits.paths(name)[0])
        around = None if season == NOW else season
        found = endgame.fit(rows, kicks, win.kickoffs, win.tries, season, around=around).first_down
    part = out.with_suffix(".part")
    steps(found).tofile(part)
    part.rename(out)
    return out.name


@cache
def _groups() -> pl.DataFrame:
    fits._load()
    return folds(fits._tables[0].games)


def looked_up(table: np.ndarray, f: dict[str, np.ndarray], at: np.ndarray) -> np.ndarray:
    """Log odds at these first downs."""
    t = np.clip(np.rint(f["half_seconds"][at]), 0, endgame.SECONDS).astype(int)
    y, mine, other, lead = (
        np.rint(f[k][at]).astype(int)
        for k in ("yards_to_goal", "timeouts", "opponent_timeouts", "score_diff")
    )
    return table[t, y - 1, mine, other, lead + endgame.ONE_SCORE] / STEP


def weigh_all(names: list[str]) -> None:
    """Fits the spread's say in each version, on the first downs of the games it was fitted on."""
    _, _, seen = _plays()
    seen = seen.join(_groups(), on="game_id", how="left", maintain_order="left")
    f, won = fd.inputs(seen), seen["won"].to_numpy()
    season, fold = seen["season"].to_numpy(), seen["fold"].to_numpy()
    by_fold = np.zeros((FOLDS, seen.height))  # each group's table, under each play's season
    moved = np.zeros(seen.height)
    for k in range(FOLDS):
        now = read(f"fold-{k}", NOW)
        for y in np.unique(season):
            table, at = read(f"fold-{k}", int(y)), np.flatnonzero(season == y)
            by_fold[k, at] = looked_up(table, f, at)
            own = at[fold[at] == k]
            moved[own] = looked_up(table, f, own) - looked_up(now, f, own)
    every = np.arange(seen.height)
    games = seen["game_id"].to_list()
    most = odds(np.array(1.0))
    for name in names:
        used = fits.games_used(name)
        times = np.array([used.get(g, 0) for g in games])
        raw = (
            by_fold[int(name.removeprefix("fold-"))]
            if name.startswith("fold")
            else np.clip(looked_up(read(name, NOW), f, every) + moved, -most, most)
        )
        pick = np.repeat(every, times)
        found = endgame.weigh(raw[pick], f["favored_by"][pick], won[pick])
        weights_path(name).write_text(json.dumps([round(float(w), 6) for w in found]))


def fit_all(draws: int) -> None:
    fits.OUT.mkdir(exist_ok=True)
    jobs = [(f"fold-{k}", y) for k in range(FOLDS) for y in [NOW, *fits.SEASONS]]
    jobs += [(f"draw-{i:03}", NOW) for i in range(draws)]
    _plays()
    with ProcessPoolExecutor(WORKERS) as pool:
        for done in pool.map(solve, jobs):
            print("solved", done, flush=True)
    weigh_all(fits.names(draws))


def write_shipped() -> None:
    """The app's own table, in the form the versions' tables have."""
    ours = unpack((wp.MODEL.parent / "gamecall/endgame.bin.gz").read_bytes())[0]
    table = np.rint(odds(ours.model.shipped / LEVELS) * STEP).astype("<i2")
    table.tofile(table_path(fits.SHIPPED, NOW))
    weights_path(fits.SHIPPED).write_text(json.dumps([float(w) for w in ours.weights]))


def for_engine(name: str) -> dict:
    """What the TypeScript engine needs to use a version's endings. `{fold}` and `{season}` are
    filled in from each row. For the new season a refit's table is used as it is: what's added and
    what's taken off are the same."""
    own = fits.OUT.resolve()
    body = {
        "shape": SHAPE, "step": STEP, "weights": json.loads(weights_path(name).read_text()),
        "table": str(own / f"ending-{name}-{{season}}.bin"), "less": None,
    }  # fmt: skip
    if name.startswith("draw"):
        body["plus"] = str(own / "ending-fold-{fold}-{season}.bin")
        body["less"] = str(own / f"ending-fold-{{fold}}-{NOW}.bin")
        body["table"] = str(own / f"ending-{name}-{NOW}.bin")
    return body
