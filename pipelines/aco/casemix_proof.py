"""Does any case-mix model earn the right to adjust an outcome? Rules: docs/methods/aco-case-mix.md.

Everything is scored on ACOs the model never saw. Failures are written out with the passes.
"""

import numpy as np
import polars as pl
import statsmodels.api as sm

from aco.casemix import (
    COMPOSITION,
    COUNTS,
    MODELS,
    OUTCOMES,
    USES_COST,
    Data,
    centered,
    data,
    distances,
    eligible,
    features,
    fit,
    folds,
)

TEST_YEAR = 2025
FOLDS, SPLITS, BOOT = 10, 10, 500
STABLE = 0.9  # share of splits in which the model must also pass
SIMILAR = 30
STABLE_SIZE = 0.05
MODEL_BOOT = 100

GROUPS = {
    "dual": "share_dual",
    "under_65": "share_under_65",
    "age_85_plus": "share_85_plus",
    "institutionalized": "share_lti",
}


def _r(x: float) -> float:
    return float(f"{float(x):.5g}")


def r2(y: np.ndarray, p: np.ndarray) -> float:
    return float(1 - ((y - p) ** 2).sum() / (y**2).sum())


def boot_weights(group: np.ndarray, n: int, seed: int = 11) -> list[np.ndarray]:
    """Row weights from resampling ACOs, not rows."""
    ids, at = np.unique(group, return_inverse=True)
    rng = np.random.default_rng(seed)
    return [
        np.bincount(rng.integers(0, len(ids), len(ids)), minlength=len(ids))[at] for _ in range(n)
    ]


def _interval(v: list[float]) -> tuple[float, float]:
    return _r(np.quantile(v, 0.025)), _r(np.quantile(v, 0.975))


def pairs(d: Data) -> tuple[np.ndarray, np.ndarray]:
    """Rows of the same ACO one year apart."""
    order = np.lexsort((d.year, d.group))
    a, b = order[:-1], order[1:]
    ok = (d.group[a] == d.group[b]) & (d.year[b] - d.year[a] == 1)
    return a[ok], b[ok]


def noise(y: np.ndarray, d: Data, count: bool = False) -> float:
    """Sampling variance times size, from how much more small ACOs bounce from year to year.

    (change)^2 = real change + phi (1/n_now + 1/n_before), weighted by its own variance. Changes
    over 4 standard deviations are mergers and splits, not sampling. A count can't be steadier than
    Poisson.
    """
    a, b = pairs(d)
    sq, inv = (y[b] - y[a]) ** 2, 1 / d.size[a] + 1 / d.size[b]
    real, phi = sq.mean(), 0.0
    for _ in range(25):
        v = np.maximum(real + phi * inv, 1e-12)
        keep = sq < 16 * v
        w, x, t = 1 / v[keep] ** 2, inv[keep], sq[keep]
        mx, mt = np.average(x, weights=w), np.average(t, weights=w)
        phi = (w * (x - mx) * (t - mt)).sum() / (w * (x - mx) ** 2).sum()
        phi = min(max(phi, 0.0), mt / mx)
        real = mt - phi * mx
    return float(max(phi, 1.0) if count else phi)


def held_out(model: str, d: Data, seed: int) -> tuple[np.ndarray, np.ndarray]:
    """Predictions for ACOs outside each fit; and PY2025 from fits on earlier years only."""
    pred, later = np.zeros(len(d.y)), np.full(len(d.y), np.nan)
    fold = folds(d.group, FOLDS, seed)
    for f in range(FOLDS):
        te, tr = np.flatnonzero(fold == f), np.flatnonzero(fold != f)
        pred[te] = fit(model, d.take(tr)).relative(d.take(te))
        test = te[d.year[te] == TEST_YEAR]
        early = tr[d.year[tr] < TEST_YEAR]
        later[test] = fit(model, d.take(early)).relative(d.take(test))
    return pred, later


def unseen(model: str, d: Data, splits: int = SPLITS) -> np.ndarray:
    """Each ACO's prediction from fits that never saw it in any year, averaged over splits.

    In-sample predictions lean toward the ACO's own rate, which would excuse part of any outlier.
    """
    return np.mean([held_out(model, d, 100 + s)[0] for s in range(splits)], axis=0)


def _ratios(resid: np.ndarray, cut: np.ndarray, n: int) -> list[float]:
    e = np.exp(resid)
    return [float(e[cut == q].mean() / e.mean()) for q in range(n)]


def _cut(v: np.ndarray, n: int) -> np.ndarray:
    return np.searchsorted(np.quantile(v, np.arange(1, n) / n), v)


def score(d: Data, pred: np.ndarray, later: np.ndarray) -> dict:
    y = centered(d)
    resid, test = y - pred, d.year == TEST_YEAR
    out = {
        "r2": r2(y, pred),
        "r2_2025": r2(y[test], later[test] - later[test].mean()),
        "slope": None,
        "by_fifth": None,
        "typical_error": float(np.median(np.abs(np.exp(resid) - 1))),
    }
    if pred.any():
        out["slope"] = float(np.cov(pred, y)[0, 1] / pred.var(ddof=1))
        out["by_fifth"] = _ratios(resid, _cut(pred, 5), 5)
    out["by_group"] = {
        label: _ratios(resid, _cut(d.x[:, list(COMPOSITION).index(c)], 4), 4)
        for label, c in GROUPS.items()
    }
    out["by_group"]["size"] = _ratios(resid, _cut(d.size, 3), 3)
    return out


def _mean(scores: list[dict]) -> dict:
    def avg(v: list):
        if v[0] is None:
            return None
        if isinstance(v[0], dict):
            return {k: avg([x[k] for x in v]) for k in v[0]}
        return [_r(x) for x in np.mean(v, axis=0)] if isinstance(v[0], list) else _r(np.mean(v))

    return avg(scores)


def _near(v: list[float], limit: float) -> bool:
    return all(abs(x - 1) <= limit for x in v)


def split_rules(m: dict) -> dict[str, bool]:
    """The rules one split can answer by itself."""
    if m["slope"] is None:
        return {}
    return {
        "beats_mean": m["r2"] >= 0.20,
        "travels": m["r2_2025"] >= 0.15,
        "calibrated": 0.9 <= m["slope"] <= 1.1 and _near(m["by_fifth"], 0.05),
        "fair_by_group": _near([v for g in m["by_group"].values() for v in g], 0.05),
    }


def gain(sq_with: np.ndarray, sq_without: np.ndarray, weights: list[np.ndarray]) -> dict:
    """Share of held-out error the cost score removes."""
    low, high = _interval([1 - (w * sq_with).sum() / (w * sq_without).sum() for w in weights])
    return {"reduction": _r(1 - sq_with.sum() / sq_without.sum()), "low": low, "high": high}


def _slope(x: np.ndarray, y: np.ndarray, group: np.ndarray) -> dict:
    """First column's coefficient, errors clustered by ACO."""
    f = sm.OLS(y, sm.add_constant(x)).fit(cov_type="cluster", cov_kwds={"groups": group})
    low, high = f.conf_int()[1]
    return {"estimate": _r(f.params[1]), "low": _r(low), "high": _r(high), "n": len(y)}


def _dummies(year: np.ndarray) -> np.ndarray:
    return np.column_stack([year == v for v in np.unique(year)[1:]]).astype(float)


def sickness_or_coding(d: Data) -> dict:
    """The cost score as a measure of sickness.

    between: ACOs with a 1% higher score use x% more, composition held equal.
    within: when one ACO's score rises 1%, its use rises x%. Coding alone would leave this near 0.
    within_stable: the same where person-years moved under 5%, so who is assigned barely changed.
    use_feeds_score: last year's rise in use against this year's rise in score.
    """
    between = _slope(np.column_stack([d.hcc, d.x, _dummies(d.year)]), d.y, d.group)
    a, b = pairs(d)
    change = np.column_stack([d.hcc[b] - d.hcc[a], d.x[b] - d.x[a], _dummies(d.year[b])])
    dy = d.y[b] - d.y[a]
    within = _slope(change, dy, d.group[b])
    same = np.abs(d.people[b] / d.people[a] - 1) < STABLE_SIZE
    stable = _slope(change[same], dy[same], d.group[b][same])
    after = dict(zip(a, b, strict=True))
    p, q, r = np.array([(i, j, after[j]) for i, j in after.items() if j in after]).T
    lagged = [d.y[q] - d.y[p], d.x[r] - d.x[q], _dummies(d.year[r])]
    feeds = _slope(np.column_stack(lagged), d.hcc[r] - d.hcc[q], d.group[r])
    return {
        "between": between,
        "within": within,
        "within_stable": stable,
        "use_feeds_score": feeds,
    }


def earned(test: dict, g: dict) -> bool:
    w, b = test["within"], test["between"]
    return (
        g["reduction"] >= 0.05
        and g["low"] > 0
        and w["low"] > 0
        and w["estimate"] >= 0.5 * b["estimate"]
    )


def holds_when_stable(test: dict) -> bool:
    w, b = test["within_stable"], test["between"]
    return w["low"] > 0 and w["estimate"] >= 0.5 * b["estimate"]


def study(d: pl.DataFrame, outcome: str, measure: tuple[str, pl.DataFrame] | None = None) -> dict:
    v, _ = data(d, outcome)
    y, weights = centered(v), boot_weights(v.group, BOOT)
    models, errors = {}, {}
    for model in MODELS:
        runs = [held_out(model, v, 100 + s) for s in range(1 if model == "mean" else SPLITS)]
        scores = [score(v, *run) for run in runs]
        sq = errors[model] = np.mean([(y - p) ** 2 for p, _ in runs], axis=0)
        resid = y - np.mean([p for p, _ in runs], axis=0)
        m = models[model] = _mean(scores)
        m["r2_low"], m["r2_high"] = _interval(
            [1 - (w * sq).sum() / (w * y**2).sum() for w in weights]
        )
        m["mse"] = _r(sq.mean())
        m["mse_se"] = _r(np.std([(w * sq).sum() / w.sum() for w in weights]))
        phi = noise(resid, v, outcome in COUNTS)
        m["phi"] = _r(phi)
        m["reliability"] = _r(1 - (phi / v.size).mean() / resid.var())
        a, b = pairs(v)
        m["persistence"] = _r(np.corrcoef(resid[a], resid[b])[0, 1])
        if model != "mean":
            m["rules"] = split_rules(m)
            m["rules"]["beats_mean"] &= m["r2_low"] > 0.10
            m["rules"]["signal"] = m["reliability"] >= 0.70
            passed = [all(split_rules(s).values()) for s in scores]
            m["splits_passed"] = _r(np.mean(passed))
            # Added after the first run. They can only take an adjustment away.
            m["added_rules"] = {"every_split": m["splits_passed"] >= STABLE}
    test = sickness_or_coding(v)
    g = gain(errors["composition_cost"], errors["composition"], weights)
    stable = holds_when_stable(test)
    for model in USES_COST:
        models[model]["rules"]["cost_score_earned"] = earned(test, g)
        models[model]["added_rules"]["holds_when_stable"] = stable
    check = None
    if measure:
        check = {"measure": measure[0], **outside(d, outcome, measure[1])}
        for model in MODELS[1:]:
            better = check["gain_over_published"][model]["low"] > 0
            models[model]["added_rules"]["outside"] = better
    return {
        "n": len(v.y),
        "acos": len(np.unique(v.group)),
        "models": models,
        "cost_score": {"gain": g, "test": test, "earned": earned(test, g) and stable},
        "outside": check,
        "chosen_before_added_rules": choose(models, ("rules",)),
        "chosen": choose(models),
    }


def choose(models: dict, kinds: tuple[str, ...] = ("rules", "added_rules")) -> str | None:
    """Simplest passing model within one standard error of the best passing one."""
    passing = [m for m in MODELS[1:] if all(v for k in kinds for v in models[m][k].values())]
    if not passing:
        return None
    best = models[min(passing, key=lambda m: models[m]["mse"])]
    return next(m for m in passing if models[m]["mse"] <= best["mse"] + best["mse_se"])


def similar(d: pl.DataFrame) -> tuple[list[list[int]], np.ndarray, np.ndarray]:
    """Each ACO's nearest ACOs on composition that year, whether they're close, and the z-scores.

    Not close: further from its 30 than 97.5% of ACOs are from theirs.
    """
    x = d.select(pl.col(list(COMPOSITION)).cast(pl.Float64)).to_numpy()
    z = (x - x.mean(0)) / x.std(0)
    dist = distances(z, z)
    np.fill_diagonal(dist, np.inf)
    order = np.argsort(dist, axis=1)[:, :SIMILAR]
    far = np.sqrt(np.take_along_axis(dist, order, 1)).mean(1)
    return order.tolist(), far <= np.quantile(far, 0.975), z


def balance(d: pl.DataFrame) -> dict:
    """How far apart an ACO and its comparison group are on each input, in standard deviations."""
    alike, all_acos = [], []
    for year in d["performance_year"].unique():
        order, ok, z = similar(d.filter(pl.col("performance_year") == year))
        alike.append(np.abs(z - z[np.array(order)].mean(1))[ok])
        all_acos.append(np.abs(z)[ok])
    a, b = np.vstack(alike).mean(0), np.vstack(all_acos).mean(0)
    return {c: {"similar": _r(a[i]), "all": _r(b[i])} for i, c in enumerate(COMPOSITION)}


def apply(
    d: pl.DataFrame,
    every: pl.DataFrame,
    chosen: dict[str, str | None],
    phi: dict[str, dict[str, float]],
) -> dict:
    """By year, for every ACO in the file: its similar ACOs, composition, expected rates and noise.

    noise: standard error of the published log rate. se: of the adjusted one, model error included.
    """
    out: dict[str, dict] = {}
    row: dict[tuple[str, int], int] = {}
    close = set()
    for year in sorted(every["performance_year"].unique()):
        rows = every.filter(pl.col("performance_year") == year).sort("aco_id")
        ids = rows["aco_id"].to_list()
        row |= {(a, year): i for i, a in enumerate(ids)}
        here = d.filter(pl.col("performance_year") == year).sort("aco_id")
        order, ok, _ = similar(here)
        at = [row[(a, year)] for a in here["aco_id"]]
        near = [None] * len(ids)
        for i, js, good in zip(at, order, ok, strict=True):
            if good:
                near[i] = [at[j] for j in js]
                close.add((ids[i], year))
        out[str(year)] = {
            "aco_id": ids,
            "similar": near,
            "composition": {
                c: [None if v is None else _r(v) for v in rows[c].to_list()] for c in COMPOSITION
            },
            "noise": {o: [None] * len(ids) for o in OUTCOMES},
            "expected": {o: [None] * len(ids) for o, m in chosen.items() if m},
            "se": {o: [None] * len(ids) for o, m in chosen.items() if m},
        }
    for o, model in chosen.items():
        v, keep = data(d, o)
        keys = list(d[keep].select("aco_id", "performance_year").iter_rows())
        for (aco, year), n in zip(keys, v.size, strict=True):
            out[str(year)]["noise"][o][row[(aco, year)]] = _r(np.sqrt(phi[o]["mean"] / n))
        if not model:
            continue
        pred = unseen(model, v)
        ids, rng = np.unique(v.group), np.random.default_rng(23)
        members = {g: np.flatnonzero(v.group == g) for g in ids}
        draws = [
            fit(
                model, v.take(np.concatenate([members[g] for g in rng.choice(ids, len(ids))]))
            ).relative(v)
            for _ in range(MODEL_BOOT)
        ]
        se = np.sqrt(phi[o][model] / v.size + np.var(draws, axis=0))
        level = v.y - centered(v)  # that year's mean
        for i, (aco, year) in enumerate(keys):
            if (aco, year) in close:
                table, j = out[str(year)], row[(aco, year)]
                table["expected"][o][j] = _r(np.exp(level[i] + pred[i]))
                table["se"][o][j] = _r(se[i])
    return out


def movement(d: pl.DataFrame, outcome: str, chosen: str | None) -> dict:
    """How far ACOs' national percentiles move between one basis and another, PY2025."""
    v, _ = data(d, outcome)
    last = v.year == TEST_YEAR
    n = last.sum() - 1

    def percentiles(model: str) -> np.ndarray:
        resid = centered(v) - unseen(model, v)
        return resid[last].argsort().argsort() / n * 100

    def moved(a: str, b: str) -> dict:
        gap = np.abs(percentiles(a) - percentiles(b))
        return {"median": _r(np.median(gap)), "over_20": _r((gap > 20).mean())}

    return {
        "published_to_chosen": moved("mean", chosen) if chosen else None,
        "composition_to_cost": moved("composition", "composition_cost"),
    }


def outside(d: pl.DataFrame, outcome: str, measure: pl.DataFrame) -> dict:
    """Agreement with a rate CMS risk-adjusted itself, from patient-level data.

    If adjustment removes case mix, the adjusted rate should agree better than the published one.
    """
    v, keep = data(d, outcome)
    rows = (
        d[keep]
        .select("aco_id", "performance_year")
        .join(measure, on=["aco_id", "performance_year"], how="left", maintain_order="left")
    )
    cms = rows["value"].cast(pl.Float64).fill_null(np.nan).to_numpy().copy()
    ok = np.isfinite(cms)
    for year in np.unique(v.year[ok]):
        i = ok & (v.year == year)
        cms[i] -= cms[i].mean()
    weights = [np.ones(ok.sum())] + [w[ok] for w in boot_weights(v.group, BOOT, 31)]
    y, b = centered(v), cms[ok]

    def corr(a: np.ndarray, w: np.ndarray) -> float:
        a, c = a - np.average(a, weights=w), b - np.average(b, weights=w)
        return float((w * a * c).sum() / np.sqrt((w * a * a).sum() * (w * c * c).sum()))

    draws = {
        m: np.array([corr(resid, w) for w in weights])
        for m in MODELS
        for resid in [(y - held_out(m, v, 100)[0])[ok]]
    }

    def summary(v: np.ndarray) -> dict:
        low, high = _interval(v[1:])
        return {"estimate": _r(v[0]), "low": low, "high": high}

    return {
        "n": int(ok.sum()),
        "agreement": {m: summary(v) for m, v in draws.items()},
        "gain_over_published": {
            m: summary(v - draws["mean"]) for m, v in draws.items() if m != "mean"
        },
    }


def run(df: pl.DataFrame, measures: dict[str, tuple[str, pl.DataFrame]]) -> tuple[dict, dict]:
    """(proof, tables). measures: outcome -> (CMS measure id, its rates)."""
    every = features(df)
    d = eligible(every)
    proof = {o: study(d, o, measures.get(o)) for o in OUTCOMES}
    chosen = {o: proof[o]["chosen"] for o in OUTCOMES}
    phi = {o: {m: v["phi"] for m, v in proof[o]["models"].items()} for o in OUTCOMES}
    for o in OUTCOMES:
        proof[o]["movement"] = movement(d, o, chosen[o])
    return {
        "outcomes": proof,
        "balance": balance(d),
        "rows": d.height,
        "acos": d["aco_id"].n_unique(),
        "left_out": every.height - d.height,
    }, apply(d, every, chosen, phi)
