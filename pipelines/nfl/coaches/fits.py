"""Versions of the models that didn't see the game being graded.

Five groups of games give the main values: each is valued by models fitted on the other four. The
resampled refits (`nfl.draws`) give the ranges: each game is valued only by the refits that happened
to leave it out, about 37% of them.

Every version describes each season with its own rules, and with the kicks and punts of the seasons
around it. Settings are the shipped models' own; nothing is chosen here.

No version saw the season being played. Its main values come from the shipped models, and its ranges
from every refit, all with the latest kicks and punts they know.
"""

import json
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from functools import cache
from pathlib import Path

import numpy as np

from nfl.coaches.states import FITTED_THROUGH, FOLDS, folds
from nfl.download import RAW
from nfl.draws import WORKERS, resample
from nfl.draws import folder as drawn
from nfl.fourth import engine as fourth
from nfl.fourth.field_goal import FieldGoal
from nfl.fourth.punt import Punt
from nfl.wp import engine as wp
from nfl.wp.engine import FIRST_SEASON
from nfl.wp.kickoff import ONSIDE_RULES, kickoff_era
from nfl.wp.overtime import overtime_rule, overtime_seconds

SEASONS = range(FIRST_SEASON, FITTED_THROUGH + 1)
FAVORED = [0, 2, 4, 6, 8, 11, 14, 18, 24]  # spreads the overtime table holds; smooth between
OUT = RAW / ".coaches"
SHIPPED = "shipped"  # the app's own models
NEW = FITTED_THROUGH + 1  # the season no version saw


def names(draws: int) -> list[str]:
    return [f"fold-{k}" for k in range(FOLDS)] + [f"draw-{i:03}" for i in range(draws)]


def paths(name: str) -> tuple[Path, Path]:
    """The fitted win probability and fourth-down files behind a version."""
    if name == SHIPPED:
        return wp.MODEL, fourth.MODEL
    if name.startswith("draw"):
        number = name.removeprefix("draw-")
        return drawn() / f"wp-{number}.json", drawn() / f"fourth-{number}.json"
    return OUT / f"wp-{name}.json", OUT / f"fourth-{name}.json"


_tables = None


def _load() -> None:
    global _tables
    from nfl.fourth import data as fourth_data
    from nfl.wp import data as wp_data

    plays = fourth_data.load_plays(RAW)
    first = wp_data.build_tables(plays).seasons(FIRST_SEASON, FITTED_THROUGH)
    _tables = (first, fourth_data.build_tables(plays).seasons(FIRST_SEASON, FITTED_THROUGH))


def games_used(name: str) -> dict[str, int]:
    """The games a version was fitted on, and how many times each counted."""
    games = _tables[0].games
    if name.startswith("draw"):
        return resample(games["game_id"].to_list(), int(name.removeprefix("draw-")))
    held = int(name.removeprefix("fold-"))
    return {g: 1 for g, k in folds(games).iter_rows() if k != held}


def overtime_table(engine: wp.Engine, season: int, playoff: bool) -> dict[str, list[float]]:
    rule, seconds = overtime_rule(season, playoff), overtime_seconds(season, playoff)
    chance = [
        engine.overtime.start(engine.overtime.solve(rule, playoff, season, s), seconds)
        for s in FAVORED
    ]
    return {"favored": FAVORED, "chance": [round(c, 7) for c in chance]}


def fit(name: str) -> str:
    """Fits what's missing and writes one file with the parts that differ by season."""
    out = OUT / f"seasons-{name}.json"
    if out.exists():
        return name
    used, (wp_path, fourth_path) = games_used(name), paths(name)
    if not fourth_path.exists():
        wp.fit(_tables[0], used).save(wp_path)
        fourth.fit(_tables[1], used).save(fourth_path)
    engine, (_, kicks, punts) = wp.load(wp_path), _tables[1].all()
    body = {
        season: {
            "field_goal": FieldGoal.fit(kicks, used, around=season).to_dict(),
            "punt": Punt.fit(punts, used, around=season).to_dict(),
            "overtime": [overtime_table(engine, season, p) for p in (False, True)],
        }
        for season in SEASONS
    }
    out.write_text(json.dumps(body, separators=(",", ":")) + "\n")
    return name


def by_season(name: str, new: bool) -> dict[str, dict]:
    """The parts of a version that differ by season: for every season it was fitted on, or for the
    `new` one it wasn't, which uses the version's latest."""
    if not new:
        return json.loads((OUT / f"seasons-{name}.json").read_text())
    wp_path, fourth_path = paths(name)
    latest, engine = json.loads(fourth_path.read_text()), wp.load(wp_path)
    return {
        str(NEW): {
            "field_goal": latest["field_goal"],
            "punt": latest["punt"],
            "overtime": [overtime_table(engine, NEW, p) for p in (False, True)],
        }
    }


def fit_all(draws: int) -> None:
    OUT.mkdir(exist_ok=True)
    with ProcessPoolExecutor(WORKERS, initializer=_load) as pool:
        for name in pool.map(fit, names(draws)):
            print("fitted", name, flush=True)


@dataclass
class Version:
    """One fitted version, as Python uses it."""

    win: wp.Engine
    fourth: dict[int, fourth.FourthDown]  # by season


@cache
def load(name: str, new: bool = False) -> Version:
    wp_path, fourth_path = paths(name)
    base = fourth.load(fourth_path)
    seasons = by_season(name, new)
    return Version(
        wp.load(wp_path),
        {
            int(y): fourth.FourthDown(
                base.go, FieldGoal.from_dict(s["field_goal"]), Punt.from_dict(s["punt"]), int(y)
            )
            for y, s in seasons.items()
        },
    )


def packed(name: str, early: dict[str, dict] | None = None, new: bool = False) -> bytes:
    """The same version for the TypeScript engine, in the format of `nfl.export_web`. `early` has
    each season's tables for first to third down, if it's to value those."""
    from nfl.export_web import one_fit, pack

    wp_path, fourth_path = paths(name)
    raw = json.loads(wp_path.read_text())
    kick, points = raw["kickoffs"], raw["tries"]["extra_point"]
    body, trees = one_fit(wp_path, fourth_path, {})
    seasons = by_season(name, new)
    body["seasons"] = {
        y: {
            "kickoffs": {
                "normal": kick["normal"][str(kickoff_era(int(y)))],
                "onside": kick["onside"][str(ONSIDE_RULES if int(y) >= ONSIDE_RULES else 1999)],
                "free_kick": kick["free_kick"],
                "onside_rate": kick["onside_rate"],
            },
            "extra_point": points["15" if int(y) >= 2015 else "2"],
            "field_goal": s["field_goal"],
            "punt": s["punt"],
            "overtime": s["overtime"],
            **({"early": early[y]} if early else {}),
        }
        for y, s in seasons.items()
    }
    return pack([(body, trees)])


def left_out(name: str, game_ids: np.ndarray) -> np.ndarray:
    """Which of these rows' games a version never saw."""
    used = games_used(name)
    return np.array([g not in used for g in game_ids])
