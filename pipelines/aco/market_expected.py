"""The rate typical of ACOs with patients and a market like this one's.

Rules: docs/methods/aco-market.md, part 2 (E1-E7), set before any fit here was run.

An expected rate is a yardstick, never an adjustment: the published rate, its percentile and its
peers don't change.
"""

import numpy as np
import polars as pl

from aco.casemix import COMPOSITION, COUNTS, Data, centered, fit, folds
from aco.casemix_proof import (
    BOOT,
    FOLDS,
    GROUPS,
    SPLITS,
    STABLE,
    _cut,
    _interval,
    _mean,
    _near,
    _r,
    _ratios,
    boot_weights,
    noise,
    r2,
    similar,
)
from aco.market import COVERED, YEARS

MODEL = "composition"  # linear; the market is one more input, and no other model is tried
TRAVEL = max(YEARS)  # E2: fit on the years before, scored on this one
MIDDLE = (0.01, 0.99)  # market rates outside the middle 98% get no expected rate


def usable(d: pl.DataFrame, measure: str) -> pl.DataFrame:
    rate = pl.col(f"y_{measure}").cast(pl.Float64)
    market = pl.col(f"market_{measure}").cast(pl.Float64)
    return d.filter(
        rate.is_finite()
        & (rate > 0)
        & market.is_finite()
        & (market > 0)
        & (pl.col(f"covered_{measure}") >= COVERED)
    ).sort("aco_id", "performance_year")


def _by_year(v: np.ndarray, year: np.ndarray) -> np.ndarray:
    out = v.copy()
    for y in np.unique(year):
        out[year == y] -= v[year == y].mean()
    return out


def frame(d: pl.DataFrame, measure: str) -> Data:
    """Composition, then the log market with each year's mean removed, as the last input."""
    year = d["performance_year"].to_numpy()
    m = _by_year(np.log(d[f"market_{measure}"].cast(pl.Float64).to_numpy()), year)
    comp = d.select(pl.col(list(COMPOSITION)).cast(pl.Float64)).to_numpy()
    people = d["person_years"].cast(pl.Float64).to_numpy()
    size = d[f"n_{measure}"].cast(pl.Float64).to_numpy() if f"n_{measure}" in d.columns else people
    return Data(
        np.column_stack([comp, m]),
        d["log_hcc"].cast(pl.Float64).to_numpy(),
        np.log(d[f"y_{measure}"].cast(pl.Float64).to_numpy()),
        year,
        np.unique(d["aco_id"].to_numpy(), return_inverse=True)[1],
        size,
        people,
    )


def held_out(v: Data, seed: int) -> tuple[np.ndarray, np.ndarray]:
    """Predictions for ACOs outside each fit; the last year's from fits on earlier years (E2)."""
    pred, later = np.zeros(len(v.y)), np.full(len(v.y), np.nan)
    fold = folds(v.group, FOLDS, seed)
    for f in range(FOLDS):
        te, tr = np.flatnonzero(fold == f), np.flatnonzero(fold != f)
        pred[te] = fit(MODEL, v.take(tr)).relative(v.take(te))
        test = te[v.year[te] == TRAVEL]
        if len(test):
            later[test] = fit(MODEL, v.take(tr[v.year[tr] < TRAVEL])).relative(v.take(test))
    return pred, later


def score(v: Data, pred: np.ndarray, later: np.ndarray) -> dict:
    y = centered(v)
    resid, test = y - pred, v.year == TRAVEL
    by_group = {
        label: _ratios(resid, _cut(v.x[:, list(COMPOSITION).index(c)], 4), 4)
        for label, c in GROUPS.items()
    }
    by_group["size"] = _ratios(resid, _cut(v.people, 3), 3)
    by_group["market"] = _ratios(resid, _cut(v.x[:, -1], 4), 4)
    return {
        "r2": r2(y, pred),
        "r2_travel": r2(y[test], later[test] - later[test].mean()) if test.any() else None,
        "slope": float(np.cov(pred, y)[0, 1] / pred.var(ddof=1)),
        "by_fifth": _ratios(resid, _cut(pred, 5), 5),
        "by_group": by_group,
        "typical_error": float(np.median(np.abs(np.exp(resid) - 1))),
    }


def split_rules(m: dict) -> dict[str, bool]:
    """E1 (R² only) to E4: what one split can answer by itself."""
    return {
        "beats_mean": m["r2"] >= 0.20,
        "travels": m["r2_travel"] is not None and m["r2_travel"] >= 0.15,
        "calibrated": 0.9 <= m["slope"] <= 1.1 and _near(m["by_fifth"], 0.05),
        "fair_by_group": _near([x for g in m["by_group"].values() for x in g], 0.05),
    }


def _ids(d: pl.DataFrame) -> np.ndarray:
    return d["aco_id"].to_numpy()


def _fold_of(ids: list[np.ndarray], seed: int) -> list[np.ndarray]:
    """One fold per ACO across several frames, so an ACO is never on both sides."""
    acos = np.unique(np.concatenate(ids))
    at = dict(zip(acos, np.random.default_rng(seed).permutation(len(acos)) % FOLDS, strict=True))
    return [np.array([at[a] for a in i]) for i in ids]


def forward(train: pl.DataFrame, target: pl.DataFrame, measure: str, seed: int) -> np.ndarray:
    """target's prediction relative to its year's mean, from fits on train ACOs never in target's
    fold. Each frame's market is centered within itself.
    """
    v, t = frame(train, measure), frame(target, measure)
    fv, ft = _fold_of([_ids(train), _ids(target)], seed)
    pred = np.zeros(len(t.y))
    for f in range(FOLDS):
        te = np.flatnonzero(ft == f)
        if len(te):
            pred[te] = fit(MODEL, v.take(np.flatnonzero(fv != f))).relative(t.take(te))
    return pred


def year_old(d: pl.DataFrame, measure: str, lagged: pl.DataFrame) -> dict:
    """E7: fit on the years before TRAVEL, score TRAVEL's ACOs with last year's market."""
    early = d.filter(pl.col("performance_year") < TRAVEL)
    target = usable(lagged, measure)
    preds = [forward(early, target, measure, 100 + s) for s in range(SPLITS)]
    y = centered(frame(target, measure))
    pred = np.mean(preds, axis=0)
    resid = y - pred
    out = {
        "n": len(y),
        "r2": _r(r2(y, pred - pred.mean())),
        "slope": _r(np.cov(pred, y)[0, 1] / pred.var(ddof=1)),
        "by_fifth": [_r(v) for v in _ratios(resid, _cut(pred, 5), 5)],
    }
    out["passes"] = bool(
        out["r2"] >= 0.15 and 0.9 <= out["slope"] <= 1.1 and _near(out["by_fifth"], 0.05)
    )
    return out


def study(d: pl.DataFrame, measure: str, lagged: pl.DataFrame | None = None) -> dict:
    """Every rule for one measure. lagged: TRAVEL's rows with the previous year's market (E7)."""
    rows = usable(d, measure)
    v = frame(rows, measure)
    y, weights = centered(v), boot_weights(v.group, BOOT)
    runs = [held_out(v, 100 + s) for s in range(SPLITS)]
    scores = [score(v, *run) for run in runs]
    m = _mean(scores)
    sq = np.mean([(y - p) ** 2 for p, _ in runs], axis=0)
    m["r2_low"], m["r2_high"] = _interval([1 - (w * sq).sum() / (w * y**2).sum() for w in weights])
    resid = y - np.mean([p for p, _ in runs], axis=0)
    phi = noise(resid, v, measure in COUNTS)
    m["reliability"] = _r(1 - (phi / v.size).mean() / resid.var())
    m["splits_passed"] = _r(np.mean([all(split_rules(s).values()) for s in scores]))
    rules = split_rules(m)
    rules["beats_mean"] = bool(rules["beats_mean"] and m["r2_low"] > 0.10)
    rules["signal"] = bool(m["reliability"] >= 0.70)
    rules["every_split"] = bool(m["splits_passed"] >= STABLE)
    whole = fit(MODEL, v)
    shown = all(rules.values())
    lag = year_old(rows, measure, lagged) if lagged is not None else None
    return {
        "n": len(v.y),
        "acos": len(np.unique(v.group)),
        **m,
        "market_slope": _r(whole.beta[-1] / whole.sd[-1]),
        "rules": rules,
        "shown": shown,
        "year_old": lag,
        "may_lag": bool(shown and lag is not None and lag["passes"]),
    }


def _ok(rows: pl.DataFrame, measure: str, bounds: pl.DataFrame | None = None) -> np.ndarray:
    """Rows close enough to the rest on composition, with a market inside the middle 98%."""
    keep = np.zeros(rows.height, bool)
    at = {k: i for i, k in enumerate(rows.select("aco_id", "performance_year").iter_rows())}
    for (year,), here in rows.group_by(["performance_year"]):
        _, close, _ = similar(here.sort("aco_id"))
        here = here.sort("aco_id")
        m = here[f"market_{measure}"].cast(pl.Float64).to_numpy()
        lo, hi = np.quantile(m if bounds is None else bounds[f"market_{measure}"], MIDDLE)
        inside = (m >= lo) & (m <= hi)
        for a, good in zip(here["aco_id"], close & inside, strict=True):
            keep[at[(a, year)]] = good
    return keep


def expected(
    d: pl.DataFrame, measure: str, later: pl.DataFrame | None = None
) -> dict[tuple[str, int], float]:
    """Expected rates in the measure's own units, from fits that never saw the ACO, averaged over
    splits. later: a further year's rows with last year's market, fit on all of d's years.
    """
    rows = usable(d, measure)
    v = frame(rows, measure)
    pred = np.mean([held_out(v, 100 + s)[0] for s in range(SPLITS)], axis=0)
    level = v.y - centered(v)
    keep = _ok(rows, measure)
    out = {
        (a, int(yr)): _r(np.exp(level[i] + pred[i]))
        for i, (a, yr) in enumerate(rows.select("aco_id", "performance_year").iter_rows())
        if keep[i]
    }
    if later is not None:
        target = usable(later, measure)
        t = frame(target, measure)
        lp = np.mean([forward(rows, target, measure, 100 + s) for s in range(SPLITS)], axis=0)
        level = t.y - centered(t)
        last = rows.filter(pl.col("performance_year") == rows["performance_year"].max())
        keep = _ok(target, measure, bounds=last)
        for i, (a, yr) in enumerate(target.select("aco_id", "performance_year").iter_rows()):
            if keep[i]:
                out[(a, int(yr))] = _r(np.exp(level[i] + lp[i]))
    return out
