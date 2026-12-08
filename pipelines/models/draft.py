"""Target 5: what a draft slot produces in a player's first four seasons (the rookie deal).

The app's curve (packages/player-model/src/draft.ts ``draftValueCurve``): each slot's average,
fitted as a line in log(slot) within each round and forced never to rise. It replaced a Gaussian
kernel smoother (bandwidth 1.2 + 0.12 x slot) with the same never-rise step.

Unit: Game Score-seasons, the sum over four seasons of Game Score per game times the share of 82
games played: what the app prices at market value. Rows: every pick 1-60 from 2003 to 2022, each
class predicted from the classes before it.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LinearRegression, PoissonRegressor
from xgboost import XGBRegressor

from models.data import _load
from models.harness import Model, Result, rolling_origin

ROUND = 30
TEST_CLASSES = list(range(2009, 2023))


def build_rows() -> pd.DataFrame:
    rows = []
    for p in _load("draft_history.json")["picks"]:
        if p["pick"] > 2 * ROUND:
            continue
        y = sum(gs * min(1.0, g / 82) for g, gs in p["seasons"] if g > 0)
        rows.append({"year": p["year"], "pick": p["pick"], "actual": y})
    return pd.DataFrame(rows)


def _never_rise(values: np.ndarray, weights: np.ndarray) -> np.ndarray:
    x = np.arange(len(values))
    return IsotonicRegression(increasing=False).fit(x, values, sample_weight=weights).predict(x)


def _slot_curve(fit_round):
    """Fit each round's 30 slot averages with ``fit_round(slots, means, counts)``, never rising."""

    def fp(train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
        curve = {}
        for r in range(2):
            slots = np.arange(r * ROUND + 1, (r + 1) * ROUND + 1)
            g = train.groupby("pick").actual.agg(["mean", "size"]).reindex(slots).fillna(0)
            ys, ns = g["mean"].to_numpy(), g["size"].to_numpy().astype(float)
            fitted = _never_rise(fit_round(slots, ys, ns), np.maximum(ns, 1e-9))
            curve.update(zip(slots, fitted, strict=True))
        return test.pick.map(curve).to_numpy()

    return fp


def _log_line(slots, ys, ns):
    x = np.log(slots)[:, None]
    return LinearRegression().fit(x, ys, sample_weight=ns).predict(x)


def _kernel(slots, ys, ns):
    i = np.arange(len(slots))
    out = []
    for k in i:
        w = ns * np.exp(-0.5 * ((i - k) / (1.2 + 0.12 * k)) ** 2)
        out.append((w * ys).sum() / w.sum())
    return np.array(out)


def _per_round(make):
    """Fit a per-pick model on each round's picks."""

    def fp(train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
        out = np.zeros(len(test))
        for r in range(2):
            lo, hi = r * ROUND, (r + 1) * ROUND
            tr = train[(train.pick > lo) & (train.pick <= hi)]
            mask = ((test.pick > lo) & (test.pick <= hi)).to_numpy()
            if mask.any():
                out[mask] = make(tr, test[mask])
        return out

    return fp


def _raw(train, test):
    return test.pick.map(train.groupby("pick").actual.mean()).fillna(train.actual.mean()).to_numpy()


def _isotonic(tr, te):
    return IsotonicRegression(increasing=False).fit(tr.pick, tr.actual).predict(te.pick)


def _exp_glm(tr, te):
    m = PoissonRegressor(alpha=0).fit(tr[["pick"]], tr.actual.clip(lower=0))
    return m.predict(te[["pick"]])


def _log_glm(tr, te):
    m = PoissonRegressor(alpha=0).fit(np.log(tr[["pick"]]), tr.actual.clip(lower=0))
    return m.predict(np.log(te[["pick"]]))


def _xgb(tr, te):
    m = XGBRegressor(
        n_estimators=200, max_depth=2, learning_rate=0.05, monotone_constraints="(-1)"
    ).fit(tr[["pick"]], tr.actual)
    return m.predict(te[["pick"]])


APP = "Log-slot line (the app)"


def models() -> list[Model]:
    return [
        Model("Raw slot average", "baseline", _raw, "Each slot's own past picks"),
        Model(APP, "production", _slot_curve(_log_line), "In the app today"),
        Model(
            "Kernel smoother (old app)",
            "previous",
            _slot_curve(_kernel),
            "The app's curve until the bake-off",
        ),
        Model("Isotonic regression", "linear", _per_round(_isotonic), "Never rises, no shape"),
        Model("GLM, Poisson, exponential decay", "glm", _per_round(_exp_glm)),
        Model("GLM, Poisson on log(slot)", "glm", _per_round(_log_glm)),
        Model("XGBoost, monotone", "trees", _per_round(_xgb)),
    ]


def run(rows: pd.DataFrame | None = None) -> Result:
    rows = build_rows() if rows is None else rows
    return rolling_origin(
        rows,
        models(),
        truth="actual",
        test_seasons=TEST_CLASSES,
        season="year",
        cluster="year",
        target="draft",
    )
