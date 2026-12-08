"""Rolling-origin evaluation: every model is fitted only on what was known before the season it
predicts, scored on the same rows, and compared with a paired, clustered bootstrap.

A model is a function ``(train, test) -> predictions``. The harness hands it the training rows
(target outcome known at forecast time) and the test rows (one season), and nothing else.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

FitPredict = Callable[[pd.DataFrame, pd.DataFrame], np.ndarray]


@dataclass
class Model:
    name: str
    #: baseline | production | linear | glm | trees | ensemble
    family: str
    fit_predict: FitPredict
    note: str = ""


@dataclass
class Result:
    target: str
    models: list[Model]
    #: Test rows with every model's prediction in a column named after it.
    rows: pd.DataFrame
    truth: str
    season: str
    cluster: str
    scale: float = 1.0
    extra: dict = field(default_factory=dict)


def rolling_origin(
    df: pd.DataFrame,
    models: Sequence[Model],
    *,
    truth: str,
    test_seasons: Sequence[int],
    season: str = "season",
    known_by: Callable[[int], int] | None = None,
    cluster: str = "season",
    target: str = "",
    scale: float = 1.0,
) -> Result:
    """For each test season T, fit on rows whose outcome season is at most ``known_by(T)``
    (default T - 1) and predict season T.

    ``season`` names the column holding the outcome season of each row. ``known_by`` lets a
    k-seasons-ahead target train only on outcomes known when the forecast is made (T - k).
    """
    known = known_by or (lambda t: t - 1)
    out = []
    for t in test_seasons:
        test = df[df[season] == t]
        train = df[df[season] <= known(t)]
        # Tuned learners hold the latest training season out, so a season is scored once there
        # are two to train on.
        if test.empty or train[season].nunique() < 2:
            continue
        assert train[season].max() < t, "training rows must come before the test season"
        part = test.copy()
        for m in models:
            pred = np.asarray(
                m.fit_predict(train.reset_index(drop=True), test.reset_index(drop=True))
            )
            assert pred.shape == (len(test),), m.name
            part[m.name] = pred
        out.append(part)
    rows = pd.concat(out, ignore_index=True)
    return Result(target, list(models), rows, truth, season, cluster, scale)


def errors(r: Result, name: str) -> np.ndarray:
    return (r.rows[name].to_numpy() - r.rows[r.truth].to_numpy()) * r.scale


def summary(r: Result) -> pd.DataFrame:
    """MAE and RMSE per model (in the target's display unit), best first."""
    recs = []
    for m in r.models:
        e = errors(r, m.name)
        by = r.rows.assign(_e=np.abs(e)).groupby(r.season)["_e"].mean()
        recs.append(
            {
                "model": m.name,
                "family": m.family,
                "mae": float(np.mean(np.abs(e))),
                "rmse": float(np.sqrt(np.mean(e**2))),
                "bias": float(np.mean(e)),
                "by_season": {int(k): float(v) for k, v in by.items()},
            }
        )
    return pd.DataFrame(recs).sort_values("mae").reset_index(drop=True)


def paired(r: Result, a: str, b: str, *, draws: int = 4000, seed: int = 7) -> dict:
    """MAE of model ``a`` minus model ``b`` on the same rows, with a 95% interval from a bootstrap
    that resamples whole clusters (a player's seasons, or a season's teams) so correlated rows
    move together. ``p`` is the two-sided share of draws on the other side of zero."""
    ea = np.abs(errors(r, a))
    eb = np.abs(errors(r, b))
    d = ea - eb
    groups = r.rows[r.cluster].to_numpy()
    keys, inv = np.unique(groups, return_inverse=True)
    sums = np.bincount(inv, weights=d, minlength=len(keys))
    counts = np.bincount(inv, minlength=len(keys)).astype(float)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(keys), size=(draws, len(keys)))
    boot = sums[idx].sum(axis=1) / counts[idx].sum(axis=1)
    diff = float(d.mean())
    lo, hi = np.percentile(boot, [2.5, 97.5])
    p = 2 * min(float(np.mean(boot >= 0)), float(np.mean(boot <= 0)))
    by = r.rows.assign(_d=d).groupby(r.season)["_d"].mean()
    return {
        "a": a,
        "b": b,
        "diff": diff,
        "lo": float(lo),
        "hi": float(hi),
        "p": min(1.0, p),
        "seasons_won": int((by < 0).sum()),
        "seasons": int(len(by)),
        "clusters": int(len(keys)),
    }


def last_season_split(train: pd.DataFrame, season: str = "season"):
    """Inner validation for tuning: the latest training season held out, the rest to fit."""
    last = train[season].max()
    return train[train[season] < last], train[train[season] == last]
