"""Target 1: a player's Game Score per game next season.

Production (packages/player-model/src/model.ts ``project``): per-minute production over the last
three seasons weighted 3-2-1, pulled toward the league with 500 minutes of league-average play,
times last season's minutes per game. Rebuilt here line for line; tests check it reproduces the
app's backtest on every season.

Rows: every player with 500+ minutes in the target season and a season just before it, the same
players the app's backtest scores.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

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


def build_rows(first: int = 2014, last: int = 2025, min_minutes: int = MIN_MINUTES) -> pd.DataFrame:
    lines = player_lines()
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
                "actual": float(game_score({k: getattr(r, k) / r.gp for k in RATE_STATS})),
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
            row["years"] = years_in(t, d[0] if d else None, first_seen.get(r.id))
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


def models() -> list[Model]:
    def col(c):
        return Model(c, "", lambda _tr, te: te[c].to_numpy())

    naive = col("gs1")
    naive.name, naive.family, naive.note = (
        "Repeat last season",
        "baseline",
        "Game Score per game last season",
    )
    prod = col("production")
    prod.name, prod.family, prod.note = (
        "Production (3-2-1 + prior)",
        "production",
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
    return [naive, prod, recal, ols_small, ridge, glm, rf, xgb, ens]


def run(rows: pd.DataFrame | None = None) -> Result:
    rows = build_rows() if rows is None else rows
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
