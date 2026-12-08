"""The challengers: the same model families on every target, each tuned only on its own training
rows (the latest training season held out), then refitted on all of them.

Every builder takes the feature columns, the column to learn (``y``) and a ``post`` step that turns
a prediction into the unit being scored (for example, rest-of-season win% into final wins).
"""

from __future__ import annotations

import itertools
import warnings
from collections.abc import Callable, Sequence

import numpy as np
import pandas as pd
import statsmodels.api as sm
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import GammaRegressor, LinearRegression, Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from models.harness import Model, last_season_split

Post = Callable[[pd.DataFrame, np.ndarray], np.ndarray]
identity: Post = lambda _df, p: p  # noqa: E731


def _mae(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.mean(np.abs(a - b)))


def _tuned(
    make: Callable[..., object],
    grid: dict[str, Sequence],
    features: list[str],
    y: str,
    weight: str | None,
    season: str,
):
    """Pick the grid point with the lowest miss on the latest training season, then refit on all."""

    def fit_predict(train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
        combos = [dict(zip(grid, v, strict=True)) for v in itertools.product(*grid.values())]
        best = combos[0]
        if len(combos) > 1:
            fit, val = last_season_split(train, season)
            scores = []
            for params in combos:
                m = make(**params)
                m.fit(fit[features], fit[y], **_w(m, fit, weight))
                scores.append(_mae(m.predict(val[features]), val[y].to_numpy()))
            best = combos[int(np.argmin(scores))]
        m = make(**best)
        m.fit(train[features], train[y], **_w(m, train, weight))
        return m.predict(test[features])

    return fit_predict


def _w(m, df: pd.DataFrame, weight: str | None) -> dict:
    if weight is None:
        return {}
    name = m.steps[-1][0] if hasattr(m, "steps") else None
    key = f"{name}__sample_weight" if name else "sample_weight"
    return {key: df[weight].to_numpy()}


def _wrap(fp, post: Post):
    return lambda train, test: post(test, np.asarray(fp(train, test)))


def ols(name, features, y, post: Post = identity, season="season", weight=None, note=""):
    fp = _tuned(
        lambda: make_pipeline(StandardScaler(), LinearRegression()), {}, features, y, weight, season
    )
    return Model(name, "linear", _wrap(fp, post), note)


def ridge(name, features, y, post: Post = identity, season="season", weight=None, note=""):
    fp = _tuned(
        lambda alpha: make_pipeline(StandardScaler(), Ridge(alpha=alpha)),
        {"alpha": [0.3, 3, 30, 300]},
        features,
        y,
        weight,
        season,
    )
    return Model(name, "linear", _wrap(fp, post), note)


def gamma_glm(name, features, y, post: Post = identity, season="season", note=""):
    """GLM with a gamma error and log link: effects multiply, predictions stay positive."""

    class Clipped:
        def __init__(self, alpha):
            self.m = make_pipeline(StandardScaler(), GammaRegressor(alpha=alpha, max_iter=2000))

        def fit(self, X, yv, **_):
            self.m.fit(X, np.clip(yv, 0.25, None))
            return self

        def predict(self, X):
            return self.m.predict(X)

    fp = _tuned(
        lambda alpha: Clipped(alpha), {"alpha": [0.001, 0.01, 0.1]}, features, y, None, season
    )
    return Model(name, "glm", _wrap(fp, post), note)


def binomial_glm(name, features, y, trials: str, post: Post = identity, note=""):
    """Logistic GLM on a share of games won (``y``) out of ``trials`` games."""

    def fp(train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
        mu = train[features].mean()
        sd = train[features].std(ddof=0).replace(0, 1)
        X = sm.add_constant((train[features] - mu) / sd, has_constant="add")
        Xt = sm.add_constant((test[features] - mu) / sd, has_constant="add")
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            fit = sm.GLM(
                train[y].clip(0, 1),
                X,
                family=sm.families.Binomial(),
                var_weights=train[trials].to_numpy(),
            ).fit()
        return np.asarray(fit.predict(Xt))

    return Model(name, "glm", _wrap(fp, post), note)


def forest(name, features, y, post: Post = identity, season="season", weight=None, note=""):
    fp = _tuned(
        lambda leaf: RandomForestRegressor(
            n_estimators=300, min_samples_leaf=leaf, max_features=0.5, n_jobs=-1, random_state=0
        ),
        {"leaf": [3, 10, 30]},
        features,
        y,
        weight,
        season,
    )
    return Model(name, "trees", _wrap(fp, post), note)


def xgboost(name, features, y, post: Post = identity, season="season", weight=None, note=""):
    """Gradient-boosted trees. Depth and leaf size are tuned on the latest training season, and
    the number of trees is set there by early stopping, then everything is refitted."""

    def fp(train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
        fit, val = last_season_split(train, season)
        best = None
        for depth, child in itertools.product([2, 3, 4], [1, 10]):
            m = XGBRegressor(
                n_estimators=2000,
                learning_rate=0.03,
                max_depth=depth,
                min_child_weight=child,
                subsample=0.8,
                colsample_bytree=0.8,
                reg_lambda=1.0,
                early_stopping_rounds=60,
                random_state=0,
                n_jobs=4,
            )
            kw = {"sample_weight": fit[weight].to_numpy()} if weight else {}
            m.fit(fit[features], fit[y], eval_set=[(val[features], val[y])], verbose=False, **kw)
            score = _mae(m.predict(val[features]), val[y].to_numpy())
            if best is None or score < best[0]:
                best = (score, depth, child, max(20, m.best_iteration + 1))
        _, depth, child, trees = best
        # Refit on every training season with a few more trees for the extra data.
        m = XGBRegressor(
            n_estimators=int(trees * 1.1),
            learning_rate=0.03,
            max_depth=depth,
            min_child_weight=child,
            subsample=0.8,
            colsample_bytree=0.8,
            reg_lambda=1.0,
            random_state=0,
            n_jobs=4,
        )
        kw = {"sample_weight": train[weight].to_numpy()} if weight else {}
        m.fit(train[features], train[y], verbose=False, **kw)
        return m.predict(test[features])

    return Model(name, "trees", _wrap(fp, post), note)


def average(name, parts: Sequence[Model], note=""):
    """The plain average of other models' predictions."""

    def fp(train, test):
        return np.mean([m.fit_predict(train, test) for m in parts], axis=0)

    return Model(name, "ensemble", fp, note)
