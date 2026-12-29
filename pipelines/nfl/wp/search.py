"""Look for a better first-down model, on seasons before 2024 only.

uv run python -m nfl.wp.search recipe            # nfl4th's recipe, and what a head start is worth
uv run python -m nfl.wp.search <name> [<name>]   # candidates, against v0
                                                 # (or --against=<name>)

Each candidate is trained through a season and scored on the ones after it, four times over. It
replaces v0 only if the 90% range of its gain excludes zero and calibration doesn't
get worse. Results: docs/evals/nfl-win-probability-v0.md
"""

import hashlib
import sys
from collections.abc import Callable
from pathlib import Path

import numpy as np
import polars as pl
import xgboost as xgb
from scipy.optimize import minimize
from scipy.special import expit, log_ndtr, logit, ndtr

from nfl.download import RAW
from nfl.wp import first_down as fd
from nfl.wp.data import build_tables, load_plays
from nfl.wp.evaluate import Games, losses

LAST = 2023  # nothing here may see a later season
ORIGINS = [(2009, 2010, 2013), (2013, 2014, 2017), (2017, 2018, 2021), (2021, 2022, 2023)]
CURRENT = "v0"  # the first model shipped, which every candidate had to beat
RIDGE = 3e-5

State = dict[str, np.ndarray]
Predict = Callable[[State], np.ndarray]


def inputs(frame: pl.DataFrame) -> State:
    extra = ("total", "final_margin")
    return fd.inputs(frame) | {c: frame[c].cast(pl.Float64).to_numpy() for c in extra}


# --- nfl4th's recipe (MIT, github.com/nflverse/nfl4th, data-raw/_wp_model.R) ---------------------
# A probit on score, spread, possession and field position, then trees on top, more of them late.
# Left out: its smoothing over nearby states in the last four minutes and its rules for a team
# behind with seconds left. Our kneel-out rule is applied to every model alike.

SCHEDULE_T = np.array([0, 60, 210, 450, 750, 1350, 2250, 3600])
SCHEDULE_N = np.array([1500, 1500, 1200, 200, 125, 100, 100, 100])
SCORE_TERMS = 3


def _scale(seconds: np.ndarray, alpha: float = 0.53) -> np.ndarray:
    return 13.5 * ((seconds + 10) / 3600) ** alpha


def recipe_design(s: State) -> np.ndarray:
    g, h, spot = fd.share_left(s) * 3600, s["half_seconds"], s["yards_to_goal"]
    left = np.minimum(h / (10 + 2 * np.maximum(spot - 35, 0)), 1)
    late1 = np.exp(-h / 300) * s["first_half"]
    near = (50 - spot) / 50
    terms = [
        s["score_diff"], s["favored_by"] * g / 3600, s["home"] * g / 3600,
        left, near * left, near**2 * left, s["receives_second_half"], np.exp(-g / 300),
        (s["timeouts"] - s["opponent_timeouts"]) * late1, late1,
        (1 - left) * 3 * expit(4.26 - 0.111 * spot),
    ]  # fmt: skip
    return np.column_stack(terms) / _scale(g)[:, None]


def recipe_offset(s: State, beta: np.ndarray) -> np.ndarray:
    z, g = recipe_design(s), fd.share_left(s) * 3600
    eta = 0.85 * z[:, :SCORE_TERMS] @ beta[:SCORE_TERMS] + z[:, SCORE_TERMS:] @ beta[SCORE_TERMS:]
    fade = np.where(g >= 900, 1, 0.43 + 0.57 * g / 900)
    return fade * logit(np.clip(ndtr(eta), 1e-6, 1 - 1e-6))


def recipe_trees(s: State) -> np.ndarray:
    g = fd.share_left(s) * 3600
    spread = s["favored_by"] * g / 3600
    return np.column_stack([
        s["receives_second_half"], s["home"], s["half_seconds"], g, s["score_diff"],
        s["favored_by"], (s["score_diff"] + spread) / _scale(g), spread / _scale(g),
        s["yards_to_goal"], s["timeouts"], s["opponent_timeouts"],
    ])  # fmt: skip


def fit_probit(z: np.ndarray, y: np.ndarray) -> np.ndarray:
    def loss(b: np.ndarray) -> tuple[float, np.ndarray]:
        m = z @ b
        up, down = log_ndtr(m), log_ndtr(-m)
        density = -0.5 * m**2 - 0.5 * np.log(2 * np.pi)
        slope = -(y * np.exp(density - up) - (1 - y) * np.exp(density - down))
        return -float(np.mean(y * up + (1 - y) * down)), z.T @ slope / len(y)

    return minimize(loss, np.zeros(z.shape[1]), jac=True, method="L-BFGS-B").x


def fit_recipe(s: State, y: np.ndarray) -> Predict:
    keep = y != 0.5  # the recipe drops ties
    s, y = {k: v[keep] for k, v in s.items()}, y[keep]
    beta = fit_probit(recipe_design(s), y)
    data = xgb.DMatrix(recipe_trees(s), label=y, base_margin=recipe_offset(s, beta))
    params = {
        "objective": "binary:logistic", "base_score": 0.5, "eta": 0.03, "max_depth": 6,
        "min_child_weight": 22.5, "subsample": 0.58, "colsample_bytree": 1.0, "lambda": 2.39,
        "gamma": 3.46, "monotone_constraints": (0, 0, 0, 0, 1, 1, 1, 1, -1, 1, -1),
        "tree_method": "hist", "seed": 2013,
    }  # fmt: skip
    trees = xgb.train(params, data, num_boost_round=int(SCHEDULE_N.max()))

    def predict(s: State) -> np.ndarray:
        g = fd.share_left(s) * 3600
        x = xgb.DMatrix(recipe_trees(s))
        steps = np.unique(SCHEDULE_N)
        at = np.stack(
            [trees.predict(x, output_margin=True, iteration_range=(0, int(n))) for n in steps]
        )
        want = np.interp(g, SCHEDULE_T, np.arange(len(SCHEDULE_T)))
        low = np.minimum(want.astype(int), len(SCHEDULE_T) - 2)
        rows = np.arange(len(g))
        a, b = (at[np.searchsorted(steps, SCHEDULE_N[low + i]), rows] for i in (0, 1))
        w = want - low
        return expit(recipe_offset(s, beta) + (1 - w) * a + w * b)

    return predict


# --- Our candidates ------------------------------------------------------------------------------


def additive(s: State, y: np.ndarray, terms=fd.base_terms, ridge: float = RIDGE) -> Predict:
    """The first version, or the same with other terms."""
    model = fd.Additive.fit(s, y, np.ones(len(y)), ridge, terms)
    return model.predict


def boosted(s: State, y: np.ndarray, rounds: int = 60, depth: int = 3) -> Predict:
    """Small monotone trees that correct the current model."""
    base = additive(s, y)

    def margin(s: State) -> np.ndarray:
        return logit(np.clip(base(s), 1e-6, 1 - 1e-6))

    m = margin(s)
    params = {
        "objective": "binary:logistic", "base_score": 0.5, "eta": 0.03, "max_depth": depth,
        "min_child_weight": 200, "subsample": 0.7, "lambda": 10,
        "monotone_constraints": tuple(fd.TREE_FEATURES.values()), "tree_method": "hist", "seed": 11,
    }  # fmt: skip
    data = xgb.DMatrix(fd.tree_matrix(s, m), label=y, base_margin=m)
    trees = xgb.train(params, data, num_boost_round=rounds)

    def predict(s: State) -> np.ndarray:
        m = margin(s)
        return trees.predict(xgb.DMatrix(fd.tree_matrix(s, m), base_margin=m)).astype(float)

    return predict


def blend(*fits: Callable[[State, np.ndarray], Predict]) -> Callable[[State, np.ndarray], Predict]:
    def fit(s: State, y: np.ndarray) -> Predict:
        parts = [f(s, y) for f in fits]
        return lambda s: expit(
            np.mean([logit(np.clip(p(s), 1e-6, 1 - 1e-6)) for p in parts], axis=0)
        )

    return fit


def trees(settings: fd.TreeSettings):
    return lambda s, y: fd.Trees.fit(s, y, np.ones(len(y)), settings).predict


Terms = tuple[list[tuple], list[tuple]]


def with_total(s: State) -> Terms:
    """A game expected to be high-scoring has more points still to come, so a lead means less."""
    pace = np.sqrt(np.clip(s["total"], 30, 60) / 43)
    rising, free = fd.base_terms(s)
    (lead, x, by), (spread, y, spread_by), *rest = rising
    return [(lead, x / pace, by), (spread, y, [m / pace for m in spread_by]), *rest], free


def half_end(s: State) -> Terms:
    """The end of the first half: field goal range, timeouts and who gets the ball next."""
    h, first = s["half_seconds"], s["first_half"]
    now, soon = np.exp(-h / 40) * first, np.exp(-h / 300) * first
    rising, free = fd.base_terms(s)
    one = np.ones_like(h)
    return [
        *rising,
        (fd.FIELD, -s["yards_to_goal"], [now, soon]),
        (fd.Line(), s["timeouts"], [soon]),
        (fd.Line(), 3 - s["opponent_timeouts"], [soon]),
    ], [*free, (fd.Line(), one, [now, soon])]


def lead_by_time(s: State) -> Terms:
    """Let the shape of the lead curve change more freely over the game."""
    left = fd.share_left(s)
    slow = 13.5 * ((left * 3600 + 10) / 3600) ** 0.38
    rising, free = fd.base_terms(s)
    lead = (s["score_diff"] + s["favored_by"] * left) / slow
    curve = fd.Curve(-4, -2.5, -1.5, -0.8, -0.3, 0, 0.3, 0.8, 1.5, 2.5, 4)
    return [*rising, (curve, lead, [np.ones_like(left), 1 - left, left * (1 - left)])], free


def from_margin(s: State, y: np.ndarray) -> Predict:
    """Learn the final margin first, which says more than who won, then turn it into a chance."""

    def design(s: State) -> np.ndarray:
        z = recipe_design(s)
        return z[:, 1:]  # everything but the score, already over the points still to come

    scale = _scale(fd.share_left(s) * 3600)
    beta = np.linalg.lstsq(design(s), (s["final_margin"] - s["score_diff"]) / scale)[0]
    curve = fd.Curve(-4, -2.5, -1.5, -0.8, -0.3, 0, 0.3, 0.8, 1.5, 2.5, 4)

    def terms(s: State) -> Terms:
        left = fd.share_left(s)
        expected = s["score_diff"] / _scale(left * 3600) + design(s) @ beta
        rising, free = fd.base_terms(s)
        return [*rising, (curve, expected, [np.ones_like(left), 1 - left])], free

    return additive(s, y, terms)


EVERY_LEAD = fd.Steps(-16, *range(-14, 13), 14, 17)
CLOSE = (-8, -6, -5, -3, -2, -1, 1, 2, 3, 4, 7)  # leads where field position starts to matter more
LEAD_FADES = 600  # seconds


def lead_terms(s: State) -> Terms:
    """Late in a close game a point can be worth nothing (down 6 or down 4, it takes a touchdown) or
    a lot (down 7 or down 6). Here the smooth lead curve fades out as time runs down and a step at
    every lead takes over. The shipped model keeps the curve and has steps at 14 leads."""
    left = fd.share_left(s)
    seconds, one = left * 3600, np.ones_like(left)
    swing = np.sqrt(left + 0.01)
    instant, now, last, soon, late, early = (
        np.exp(-seconds / t) for t in (20, 40, 120, 300, 600, 1500)
    )
    half_late = np.exp(-s["half_seconds"] / 120) * s["first_half"]
    fades = 1 - np.exp(-seconds / LEAD_FADES)
    diff, saved = s["score_diff"], 3 - s["opponent_timeouts"]
    spot = [(diff >= k) * w for k in CLOSE for w in (now, last, late)]
    behind = [(diff >= k) * w for k in (-8, -3) for w in (now, last, late)]
    ahead = [(diff >= k) * w for k in (1, 4) for w in (now, last, late)]
    rising = [
        (fd.LEAD, diff / swing, [fades, (1 - left) * fades]),
        (fd.SPREAD, s["favored_by"], [left / swing, left**2 / swing, soon]),
        (fd.FIELD, -s["yards_to_goal"], [one, late, last, half_late, *spot]),
        (EVERY_LEAD, diff, [late, last, now, early, instant, soon]),
        (fd.Line(), s["timeouts"], [late, last, *behind]),
        (fd.Line(), saved, [late, last, *ahead]),
    ]
    free = [
        (fd.Line(), one, [one, left, 1 / swing, late, last, half_late, now, early, instant, soon]),
        (fd.Line(), s["home"], [one, left]),
        (fd.Line(), s["receives_second_half"], [one, left - 0.5]),
    ]
    return rising, free


def start_terms(s: State) -> Terms:
    """Where the trees start late: score, spread and time only. They add the rest themselves."""
    left = fd.share_left(s)
    seconds, one = left * 3600, np.ones_like(left)
    swing = np.sqrt(left + 0.01)
    now, last, late = (np.exp(-seconds / t) for t in (40, 120, 600))
    diff = s["score_diff"]
    return [
        (fd.LEAD, diff / swing, [1 - np.exp(-seconds / LEAD_FADES)]),
        (fd.SPREAD, s["favored_by"], [left / swing, left**2 / swing]),
        (EVERY_LEAD, diff, [now, last, late]),
    ], [(fd.Line(), one, [one, now, last, late])]


def started_trees(s: State, y: np.ndarray) -> Predict:
    """The shipped trees, but late they start from `start_terms` instead of the baseline. Trees may
    only push up with the score, so they can't undo the baseline's slope, which is too steep late in
    close games."""
    settings, one = fd.TreeSettings(), np.ones(len(y))
    baseline = fd.Baseline.fit(s, y, one)
    start = fd.Additive.fit(s, y, one, 1e-5, start_terms)

    def begin(s: State) -> np.ndarray:
        late = np.exp(-fd.share_left(s) * 3600 / LEAD_FADES)
        p = np.clip(start.predict(s), 1e-6, 1 - 1e-6)
        return (1 - late) * baseline.margin(s) + late * logit(p)

    def matrix(s: State) -> np.ndarray:
        return fd.tree_matrix(s, baseline.margin(s))

    booster = fd.boost(xgb.DMatrix(matrix(s), label=y, base_margin=begin(s)), settings)

    def predict(s: State) -> np.ndarray:
        data = xgb.DMatrix(matrix(s), base_margin=begin(s))
        few, every = (
            booster.predict(data, output_margin=True, iteration_range=(0, n))
            for n in (settings.early, settings.rounds)
        )
        late = np.interp(fd.share_left(s) * 3600, [fd.ALL_TREES, fd.FEW_TREES], [1, 0])
        return expit((1 - late) * few + late * every)

    return predict


def shaped(terms: Callable[[State], Terms], ridge: float = RIDGE):
    return lambda s, y: additive(s, y, terms, ridge)


shipped = blend(shaped(fd.late_terms, fd.RIDGE), trees(fd.TreeSettings()))
every_lead = blend(shaped(lead_terms, 3e-6), started_trees)


def run_out(first_down: float, fitted: Callable[[State, np.ndarray], Predict] = shipped):
    """A model with a floor for a leader who can run out the clock."""

    def fit(s: State, y: np.ndarray) -> Predict:
        model = fitted(s, y)
        return lambda s: np.maximum(model(s), fd.run_out_the_clock(model, s, first_down))

    return fit


CANDIDATES: dict[str, Callable[[State, np.ndarray], Predict]] = {
    CURRENT: additive,
    "recipe": fit_recipe,
    "blend-trees": blend(additive, trees(fd.TreeSettings(100, 100, 3, leaf=200))),
    "blend-recipe": blend(additive, fit_recipe),
    "boosted": boosted,
    "total": shaped(with_total),
    "late-score": shaped(fd.late_terms),
    "half-end": shaped(half_end),
    "lead-by-time": shaped(lead_by_time),
    "margin": from_margin,
    "shipped": shipped,
    "late-low": shaped(fd.late_terms, 1e-5),
    "late-lower": shaped(fd.late_terms, 3e-6),
    "late-trees": trees(fd.TreeSettings(600)),
    "late-low+trees": blend(shaped(fd.late_terms, 1e-5), trees(fd.TreeSettings(600))),
    "late-low+trees300": blend(shaped(fd.late_terms, 1e-5), trees(fd.TreeSettings())),
    "late-low+trees6": blend(
        shaped(fd.late_terms, 1e-5), trees(fd.TreeSettings(1000, 100, 6, leaf=25))
    ),
    "late-low+recipe": blend(shaped(fd.late_terms, 1e-5), fit_recipe),
    "ridge-1e-05": shaped(fd.base_terms, 1e-5),
    "run-out": run_out(0.0),
    "run-out+first-down": run_out(0.45),  # how often leaders got one, 1999-2023
    "every-lead": run_out(0.0, blend(shaped(lead_terms, 3e-6), trees(fd.TreeSettings()))),
    "every-lead+trees": run_out(0.0, every_lead),
}


# --- Comparing -----------------------------------------------------------------------------------


def first_downs() -> pl.DataFrame:
    rows = build_tables(load_plays(RAW)).first_downs
    return rows.filter(pl.col("season") <= LAST)


def run(name: str, rows: pl.DataFrame, train: tuple[int, int], score: tuple[int, int]):
    """Predictions for the scored seasons, kept so a rerun of the same code is instant."""
    code = Path(__file__).read_bytes() + Path(fd.__file__).read_bytes()
    key = hashlib.sha256(code + repr((name, train, score)).encode()).hexdigest()[:20]
    path = CACHE / f"{key}.npy"
    if path.exists():
        return np.load(path)
    if score[1] > LAST or train[1] > LAST:
        raise ValueError(f"the search may not see seasons after {LAST}")
    old = rows.filter(pl.col("season").is_between(*train))
    new = rows.filter(pl.col("season").is_between(*score))
    s = inputs(old)
    keep = ~fd.can_kneel_out(s)
    predict = CANDIDATES[name]({k: v[keep] for k, v in s.items()}, old["won"].to_numpy()[keep])
    held_out = inputs(new)
    p = np.where(fd.can_kneel_out(held_out), 1.0, predict(held_out))
    CACHE.mkdir(parents=True, exist_ok=True)
    np.save(path, p)
    return p


CACHE = RAW.parent / "raw" / ".search"


def compare(names: list[str], rows: pl.DataFrame, against: str = CURRENT) -> None:
    held_out = pl.concat([rows.filter(pl.col("season").is_between(a, b)) for _, a, b in ORIGINS])
    found = {
        name: np.concatenate([run(name, rows, (1999, n), (a, b)) for n, a, b in ORIGINS])
        for name in [against, *names]
    }
    won, season = held_out["won"].to_numpy(), held_out["season"].to_numpy()
    left = held_out["half_seconds"].to_numpy() + 1800 * held_out["first_half"].to_numpy()
    recent = season >= ORIGINS[-1][1]
    masks = {"all": left >= 0, "2022-23": recent, "Q4": left <= 900, "Q1-Q3": left > 900}
    lead = held_out["score_diff"].is_between(1, 8).to_numpy()
    open_ = ~fd.can_kneel_out(inputs(held_out))
    masks["late leads"] = lead & (left <= 120) & open_
    close = held_out["score_diff"].is_between(-8, 8).to_numpy()
    masks["late and close"] = close & (left <= 300) & open_
    games = {k: Games(held_out.filter(pl.Series(m))["game_id"]) for k, m in masks.items()}
    base = losses(found[against], won)
    for name in found:
        loss = losses(found[name], won)
        line = [f"{name:14}", f"loss {loss.mean():.5f}"]
        for k, m in masks.items():
            if name != against:
                d = (loss - base)[m]
                low, high = games[k].mean_range(d)
                line.append(f"{k} {1000 * d.mean():+.2f} ({1000 * low:+.2f} to {1000 * high:+.2f})")
        for k in ("all", "2022-23", "late leads", "late and close"):
            c = games[k].calibration(found[name][masks[k]], won[masks[k]])
            line.append(f"cal {c[0]:.2f}")
        print(" | ".join(line), flush=True)


def head_start(rows: pl.DataFrame) -> None:
    """The same recipe scored on 2022 and 2023, with and without having trained on them."""
    new = rows.filter(pl.col("season").is_between(2022, 2023))
    won, games = new["won"].to_numpy(), Games(new["game_id"])
    fair = losses(run("recipe", rows, (1999, 2021), (2022, 2023)), won)
    seen = losses(run("recipe", rows, (1999, 2023), (2022, 2023)), won)
    ours = losses(run(CURRENT, rows, (1999, 2021), (2022, 2023)), won)
    for name, d in [
        ("recipe: seen minus fair", seen - fair),
        ("ours minus fair recipe", ours - fair),
        ("ours minus seen recipe", ours - seen),
    ]:
        low, high = games.mean_range(d)
        print(f"{name}: {d.mean():+.5f} ({low:+.5f} to {high:+.5f})")


if __name__ == "__main__":
    table = first_downs()
    names = [a for a in sys.argv[1:] if not a.startswith("--against=")]
    against = [a.removeprefix("--against=") for a in sys.argv[1:] if a not in names]
    compare(names, table, *against)
    if "recipe" in sys.argv:
        head_start(table)
