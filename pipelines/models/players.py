"""Target 1: a player's Game Score per game next season.

The app's model (packages/player-model/src/ridge.ts): ridge, alpha 10, on the 47 inputs in
``APP_FEATURES``, fitted on every 500+ minute season before the one it predicts. Its first input,
``production``, is the 3-2-1 projection it replaced (model.ts ``project``): per-minute production
over the last three seasons weighted 3-2-1, pulled toward the league with 500 minutes of
league-average play, times last season's minutes per game. Both are rebuilt here line for line;
tests check they reproduce the app's backtests season by season.

Rows: every player with 500+ minutes in the target season and a season just before it, the same
players the app's backtest scores.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from models import learners as L
from models.data import RATE_STATS, drafted, game_score, player_lines, years_in
from models.harness import Model, Result, rolling_origin

WEIGHTS = [3, 2, 1]
PRIOR_MINUTES = 500
MIN_MINUTES = 500
TEST_SEASONS = list(range(2016, 2026))


def league_rates(lines: pd.DataFrame, seasons: list[int]) -> pd.Series:
    sub = lines[lines.season.isin(seasons)]
    return sub[RATE_STATS].sum() / sub["min"].sum()


def build_rows(
    first: int | None = None, last: int = 2025, min_minutes: int = MIN_MINUTES
) -> pd.DataFrame:
    """One row per player-season with a season before it, from the data's second season on (as
    the app's ridgeRows), unless `first` says otherwise."""
    lines = player_lines()
    data_from = int(lines.season.min())
    if first is None:
        first = data_from + 1
    by = {(r.id, r.season): r for r in lines.itertuples(index=False)}
    first_seen = lines.groupby("id").season.min().to_dict()
    picks = drafted()
    out = []
    for t in range(first, last + 1):
        league = league_rates(lines, [t - 1, t - 2, t - 3])
        for r in lines[(lines.season == t) & (lines["min"] >= min_minutes)].itertuples(index=False):
            hist = [(w, by.get((r.id, t - 1 - i))) for i, w in enumerate(WEIGHTS)]
            hist = [(w, h) for w, h in hist if h is not None and h.gp > 0]
            if not hist or hist[0][1].season != t - 1:
                continue
            w_min = sum(w * h.min for w, h in hist)
            if w_min <= 0:
                continue
            last1 = hist[0][1]
            mpg = last1.min / last1.gp
            blend = {
                k: (sum(w * getattr(h, k) for w, h in hist) + PRIOR_MINUTES * league[k])
                / (w_min + PRIOR_MINUTES)
                for k in RATE_STATS
            }
            prod = float(game_score({k: v * mpg for k, v in blend.items()}))
            row = {
                "id": r.id,
                "name": r.name,
                "season": t,
                "actual": float(game_score({k: getattr(r, k) / r.gp for k in RATE_STATS}))
                if r.gp > 0
                else np.nan,
                "production": prod,
                "prod36": prod / mpg * 36 if mpg > 0 else 0.0,
            }
            # Lags 1-3: Game Score per game and per 36, minutes, games; zero with a flag if missing.
            for k in (1, 2, 3):
                h = by.get((r.id, t - k))
                ok = h is not None and h.gp > 0 and h.min > 0
                row[f"has{k}"] = float(ok)
                row[f"gs{k}"] = (
                    float(game_score({s: getattr(h, s) / h.gp for s in RATE_STATS})) if ok else 0.0
                )
                row[f"gs36_{k}"] = (
                    float(game_score({s: getattr(h, s) for s in RATE_STATS}) / h.min * 36)
                    if ok
                    else 0.0
                )
                row[f"mpg{k}"] = h.min / h.gp if ok else 0.0
                row[f"gp{k}"] = float(h.gp) if ok else 0.0
            row["traded1"] = float(last1.teams > 1)
            # Skill mix: 3-2-1 per-36 rates, no prior.
            w_sum = sum(w * h.min for w, h in hist)
            for s in ("pts", "ast", "reb", "tov", "fga", "fta", "fg3m", "stl", "blk", "pf"):
                row[f"{s}36"] = sum(w * getattr(h, s) for w, h in hist) / w_sum * 36
            fga = sum(w * h.fga for w, h in hist)
            fta = sum(w * h.fta for w, h in hist)
            pts = sum(w * h.pts for w, h in hist)
            row["ts"] = pts / (2 * (fga + 0.44 * fta)) if fga + fta > 0 else 0.5
            d = picks.get(r.id)
            row["years"] = years_in(t, d[0] if d else None, first_seen.get(r.id), data_from)
            row["pick"] = float(d[1]) if d else 61.0
            row["guard"] = float("G" in (r.position or ""))
            row["center"] = float("C" in (r.position or ""))
            out.append(row)
    return pd.DataFrame(out)


FEATURES = [
    "production",
    "prod36",
    *[f"{p}{k}" for k in (1, 2, 3) for p in ("gs", "mpg", "gp", "has")],
    *[f"gs36_{k}" for k in (1, 2, 3)],
    "traded1",
    *[f"{s}36" for s in ("pts", "ast", "reb", "tov", "fga", "fta", "fg3m", "stl", "blk", "pf")],
    "ts",
    "years",
    "pick",
    "guard",
    "center",
]
SIMPLE = ["production", "gs1", "gs2", "gs3", "mpg1", "has2", "has3", "years"]

#: Curvature and career-stage terms the app's ridge adds to FEATURES (ridge.ts RIDGE_FEATURES).
EXTRA = [
    "gs1_sq",
    "production_sq",
    "mpg1_sq",
    "years_sq",
    "prod36_sq",
    "prod_x_years",
    "gs1_x_years",
    "mpg1_x_years",
    "lgp1",
    "prod_x_has2",
    "dmpg",
    "dgs",
    "young",
    "old",
]
APP_FEATURES = FEATURES + EXTRA
APP_ALPHA = 10


def with_extra(rows: pd.DataFrame) -> pd.DataFrame:
    df = rows.copy()
    for c in ("gs1", "production", "mpg1", "years", "prod36"):
        df[f"{c}_sq"] = df[c] ** 2
    df["prod_x_years"] = df.production * df.years
    df["gs1_x_years"] = df.gs1 * df.years
    df["mpg1_x_years"] = df.mpg1 * df.years
    df["lgp1"] = np.log1p(df.gp1)
    df["prod_x_has2"] = df.production * df.has2
    df["dmpg"] = df.mpg1 - df.mpg2 * df.has2
    df["dgs"] = df.gs1 - df.gs2 * df.has2
    df["young"] = (df.years <= 2).astype(float)
    df["old"] = np.maximum(0, df.years - 7.0)
    return df


def app_fit(train: pd.DataFrame):
    return make_pipeline(StandardScaler(), Ridge(alpha=APP_ALPHA)).fit(
        train[APP_FEATURES], train.actual
    )


def first_backtest() -> int:
    """First season with three seasons of history before it (the app's FIRST_BACKTEST)."""
    return int(player_lines().season.min()) + 3


def app_predictions(first: int | None = None, last: int = 2025) -> dict[tuple[int, int], float]:
    """The app's projection of every player with games the season before, for each season, from
    a fit on the 500+ minute seasons before it: what roster strength sums."""
    if first is None:
        first = first_backtest()
    rows = with_extra(build_rows(last=last, min_minutes=0))
    minutes = player_lines().set_index(["id", "season"])["min"]
    rows["target_min"] = [
        minutes.get((i, s), 0.0) for i, s in zip(rows.id, rows.season, strict=True)
    ]
    out: dict[tuple[int, int], float] = {}
    for t in range(first, last + 1):
        train = rows[(rows.season < t) & (rows.target_min >= MIN_MINUTES)]
        test = rows[rows.season == t]
        for i, p in zip(test.id, app_fit(train).predict(test[APP_FEATURES]), strict=True):
            out[(int(i), t)] = float(p)
    return out


def models() -> list[Model]:
    def col(c):
        return Model(c, "", lambda _tr, te: te[c].to_numpy())

    naive = col("gs1")
    naive.name, naive.family, naive.note = (
        "Repeat last season",
        "baseline",
        "Game Score per game last season",
    )
    old = col("production")
    old.name, old.family, old.note = (
        "3-2-1 + prior (old app)",
        "previous",
        "The app's projection until the bake-off",
    )
    app = Model(
        APP,
        "production",
        lambda train, test: app_fit(train).predict(test[APP_FEATURES]),
        "In the app today",
    )
    recal = L.ols(
        "Production, recalibrated",
        ["production"],
        "actual",
        note="OLS on the production number alone: fixes its level, adds nothing new",
    )
    recal.family = "linear"
    ols_small = L.ols(
        "OLS, 8 features", SIMPLE, "actual", note="Production, lags, minutes, years in league"
    )
    ridge = L.ridge("Ridge, 33 features", FEATURES, "actual", note="Every feature, penalty tuned")
    glm = L.gamma_glm(
        "GLM, gamma log link", FEATURES, "actual", note="Every feature, multiplicative"
    )
    rf = L.forest("Random forest", FEATURES, "actual")
    xgb = L.xgboost("XGBoost", FEATURES, "actual")
    ens = L.average("Average of ridge and XGBoost", [ridge, xgb])
    ens47 = L.average("Average of the app and XGBoost", [app, xgb])
    return [naive, old, app, recal, ols_small, ridge, glm, rf, xgb, ens, ens47]


APP = "Ridge, 47 inputs (the app)"


def run(rows: pd.DataFrame | None = None) -> Result:
    rows = with_extra(build_rows() if rows is None else rows)
    return rolling_origin(
        rows,
        models(),
        truth="actual",
        test_seasons=TEST_SEASONS,
        cluster="id",
        target="players",
    )


def reference(rows: pd.DataFrame) -> pd.DataFrame:
    """Per-season n and MAE of production and repeat-last-season: for the match with the app."""
    g = rows.assign(
        p=np.abs(rows.actual - rows.production), n=np.abs(rows.actual - rows.gs1)
    ).groupby("season")
    return pd.DataFrame({"n": g.size(), "mae": g.p.mean(), "naive": g.n.mean()})
