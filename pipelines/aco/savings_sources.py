"""Where an ACO's savings come from: its adjustment, the risk growth CMS credited, and spending
against its own trended past. Accounting with CMS's own columns, not a model.

Method and rules, set before running: docs/methods/aco-savings-sources.md.
The risk cap mirrors packages/mssp-rules/src/risk.ts (spec v14 section 3.2.4); the app checks the
two agree.
"""

from datetime import date

import numpy as np
import polars as pl

YEARS = [2022, 2023, 2024, 2025]
TYPES = ("esrd", "dis", "agdu", "agnd")
PIECES = ("adjustment", "risk", "own")
GROUP_MIN = 20
TREND = (0.85, 1.50)
RECONCILE_BENCHMARK = 2.0
RECONCILE_SAVINGS = 1.0
BOOTSTRAP = 1000
SEED = 0
STATE_MIN = 3
USE = ("admissions", "snf_discharges", "ed_visits")


def risk_rule(start: date | None) -> str | None:
    """Spec v14 3.2.4: the 3 percent cap from July 2019, demographic plus 3 points from 2024."""
    if start is None:
        return None
    if start >= date(2024, 1, 1):
        return "demographic"
    if start >= date(2019, 7, 1):
        return "pathways"
    return None


def _weighted(x: dict[str, float], w: dict[str, float]) -> float:
    total = sum(w.values())
    return sum(x[k] * w[k] for k in w) / total


def risk_cap(
    rule: str,
    by3: dict[str, float],
    py: dict[str, float],
    weights: dict[str, float],
    demog_by3: dict[str, float] | None = None,
    demog_py: dict[str, float] | None = None,
) -> dict:
    """The PY to BY3 risk ratio CMS applies, after the cap, over the types with weight."""
    w = {k: v for k, v in weights.items() if v > 0}
    raw = {k: py[k] / by3[k] for k in w}
    if rule == "pathways":
        limit, applies = 1.03, True
    else:
        assert demog_by3 is not None and demog_py is not None
        limit = _weighted({k: demog_py[k] / demog_by3[k] for k in w}, w) + 0.03
        # Step 6: only if aggregate HCC growth reaches the cap; then Step 7 cuts each type above it.
        applies = _weighted(raw, w) >= limit - 1e-12
    ratios = {k: (min(v, limit) if applies else v) for k, v in raw.items()}
    return {
        "ratios": ratios,
        "ratio": _weighted(ratios, w),
        "limit": limit,
        "capped": applies and any(v > limit for v in raw.values()),
        "headroom": max(0.0, *(limit / v - 1 for v in raw.values())),
    }


def adjustment(r: dict) -> float | None:
    """The adjustment in HistBnchmk, per person-year in BY3 dollars (dictionary pages 8-9)."""
    kind = r.get("adjustment_category")
    if kind == "prior_savings":
        return r.get("prior_savings_adjustment")
    if kind == "none":
        return 0.0
    if kind == "population":
        return None  # PopulationAdj isn't kept yet.
    return r.get("regional_adjustment")


def _types(r: dict) -> list[str]:
    return [t for t in TYPES if (r.get(f"person_years_{t}") or 0) > 0]


def _scores(r: dict, prefix: str, when: str, types: list[str]) -> dict[str, float] | None:
    out = {t: r.get(f"{prefix}_{t}_{when}") for t in types}
    return out if all(v is not None and v > 0 for v in out.values()) else None  # type: ignore[return-value]


def _composite(scores: dict[str, float] | None, py: dict[str, float]) -> float | None:
    return None if scores is None else _weighted(scores, py)


def pieces(r: dict, by3_spend: dict[str, float] | None = None) -> dict:
    """One ACO-year's savings, per person-year in PY dollars. `by3_spend` fills suppressed BY3
    spending by type, used only for the pre-2024 stand-in weights."""
    py_total = r["person_years"]
    b = r["benchmark_total"] / py_total
    s = r["expenditure_total"] / py_total
    h = r["benchmark_historical"]
    a = adjustment(r)
    f = b / h if h else None
    types = _types(r)
    py = {t: r[f"person_years_{t}"] for t in types}
    by3 = _scores(r, "hcc", "by3", types)
    pys = _scores(r, "hcc", "py", types)
    dby3 = _scores(r, "demog", "by3", types)
    dpy = _scores(r, "demog", "py", types)
    rule = risk_rule(r.get("current_start_date"))
    if r["performance_year"] >= 2024:
        weights = {t: r.get(f"risk_weight_{t}") or 0.0 for t in types}
    else:
        fill = by3_spend or {}
        weights = {t: (r.get(f"spend_pc_{t}_by3") or fill.get(t) or 0.0) * py[t] for t in types}
    cap = None
    complete = rule == "pathways" or bool(dby3 and dpy)
    if rule and by3 and pys and sum(weights.values()) > 0 and complete:
        cap = risk_cap(rule, by3, pys, weights, dby3, dpy)
    out: dict = {
        "benchmark": b,
        "spending": s,
        "savings": b - s,
        "rate": (b - s) / b,
        "historical": h,
        "adjustment_raw": a,
        "update": f,
        "rule": rule,
        "risk_known": cap is not None,
        "ratio": cap["ratio"] if cap else None,
        "capped": cap["capped"] if cap else None,
        "headroom": cap["headroom"] if cap else None,
        "trend": f / cap["ratio"] if cap and f else None,
        "adjustment": a * f if a is not None and f else None,
        "risk": None,
        "own": None,
        "rest": None,
        "hcc_by3": _composite(by3, py) if types else None,
        "hcc_py": _composite(pys, py) if types else None,
        "demog_growth": None,
        "hcc_growth": None,
        "beyond_demog": None,
    }
    if out["hcc_by3"] and out["hcc_py"]:
        out["hcc_growth"] = out["hcc_py"] / out["hcc_by3"] - 1
    if dby3 and dpy:
        out["demog_growth"] = _composite(dpy, py) / _composite(dby3, py) - 1  # type: ignore[operator]
        if out["hcc_growth"] is not None:
            out["beyond_demog"] = out["hcc_growth"] - out["demog_growth"]
    if a is not None and f:
        base = (h - a) * f
        out["rest"] = base - s
        if cap:
            out["risk"] = base * (1 - 1 / cap["ratio"])
            out["own"] = base / cap["ratio"] - s
    for k in ("adjustment", "risk", "own", "rest"):
        out[f"share_{k}"] = None if out[k] is None else out[k] / b
    return out


def _program_costs(d: pl.DataFrame) -> dict[int, dict[str, float]]:
    """Each year's spending per unit of risk by type, over every ACO with both figures."""
    out = {}
    for (year,), g in d.group_by("performance_year"):
        costs = {}
        for t in TYPES:
            k = g.filter(
                (pl.col(f"person_years_{t}") > 0)
                & pl.col(f"spend_pc_{t}_py").is_not_null()
                & pl.col(f"hcc_{t}_py").is_not_null()
            )
            w = k[f"person_years_{t}"]
            costs[t] = float((w * k[f"spend_pc_{t}_py"]).sum() / (w * k[f"hcc_{t}_py"]).sum())
        out[int(year)] = costs
    return out


def _by3_fill(d: pl.DataFrame) -> dict[int, dict[str, float]]:
    return {
        int(y): {t: float(g[f"spend_pc_{t}_by3"].drop_nulls().median() or 0.0) for t in TYPES}
        for (y,), g in d.group_by("performance_year")
    }


def _expected(r: dict, costs: dict[str, float]) -> float | None:
    types = _types(r)
    if not types:
        return None
    hcc = _scores(r, "hcc", "py", types)
    if hcc is None:
        return None
    py = {t: r[f"person_years_{t}"] for t in types}
    return _weighted({t: costs[t] * hcc[t] for t in types}, py)


def table(df: pl.DataFrame) -> pl.DataFrame:
    """Every ACO-year's pieces, with the method's checks applied."""
    d = df.filter(
        pl.col("performance_year").is_in(YEARS)
        & ~pl.col("mid_year_termination").fill_null(False)
        & (pl.col("person_years") > 0)
        & pl.col("benchmark_historical").is_not_null()
    )
    costs = _program_costs(d)
    fill = _by3_fill(d)
    rows = []
    for r in d.iter_rows(named=True):
        p = pieces(r, fill[r["performance_year"]])
        e = _expected(r, costs[r["performance_year"]])
        rows.append(
            {
                "aco_id": r["aco_id"],
                "performance_year": r["performance_year"],
                "current_start_date": r["current_start_date"],
                "service_area_states": r.get("service_area_states"),
                "adjustment_category": r.get("adjustment_category"),
                **{k: r.get(k) for k in USE},
                "updated_column": r["benchmark_updated"],
                "bme_per_py": r["benchmark_minus_expenditure"] / r["person_years"],
                **p,
                "expected_cost": e,
                "target_per_expected": p["benchmark"] / e if e else None,
                "spend_per_expected": p["spending"] / e if e else None,
            }
        )
    t = pl.DataFrame(rows, infer_schema_length=None)
    lo, hi = TREND
    t = t.with_columns(
        # P1: the totals reconcile with CMS's own per-capita columns.
        (
            ((pl.col("benchmark") - pl.col("updated_column")).abs() <= RECONCILE_BENCHMARK)
            & ((pl.col("savings") - pl.col("bme_per_py")).abs() <= RECONCILE_SAVINGS)
        )
        .fill_null(False)
        .alias("reconciles"),
        # P3 and P4.
        (pl.col("risk_known") & pl.col("trend").is_between(lo, hi))
        .fill_null(False)
        .alias("risk_ok"),
    )
    # P2: within each performance year and agreement start, taking out the risk ratio must
    # tighten the update factor.
    known = t.filter(pl.col("risk_ok"))
    groups = (
        known.group_by("performance_year", "current_start_date")
        .agg(
            pl.len().alias("n"),
            pl.col("update").log().std().alias("sd_update"),
            (pl.col("update") / pl.col("ratio")).log().std().alias("sd_trend"),
        )
        .with_columns(
            ((pl.col("n") >= GROUP_MIN) & (pl.col("sd_trend") < pl.col("sd_update"))).alias(
                "group_passes"
            ),
            (pl.col("n") >= GROUP_MIN).alias("group_checked"),
        )
    )
    t = t.join(
        groups.select("performance_year", "current_start_date", "group_passes", "group_checked"),
        on=["performance_year", "current_start_date"],
        how="left",
    ).with_columns(
        pl.col("group_passes").fill_null(False), pl.col("group_checked").fill_null(False)
    )
    split = pl.col("reconciles") & pl.col("risk_ok") & pl.col("group_passes")
    return t.with_columns(split.alias("split")).with_columns(
        *[
            pl.when(pl.col("split")).then(pl.col(c)).otherwise(None).alias(c)
            for c in ("risk", "own", "share_risk", "share_own")
        ],
        *[
            pl.when(pl.col("split")).then(None).otherwise(pl.col(c)).alias(c)
            for c in ("rest", "share_rest")
        ],
    )


def groups(t: pl.DataFrame) -> list[dict]:
    """P2 by group, for the write-up."""
    known = t.filter(pl.col("risk_ok"))
    g = (
        known.group_by("performance_year", "current_start_date")
        .agg(
            pl.len().alias("n"),
            pl.col("update").log().std().alias("sd_update"),
            (pl.col("update") / pl.col("ratio")).log().std().alias("sd_trend"),
            pl.col("trend").median().alias("trend"),
        )
        .sort("performance_year", "current_start_date")
    )
    return [
        {
            "year": int(r["performance_year"]),
            "start": r["current_start_date"].isoformat(),
            "n": int(r["n"]),
            "sd_update": _r(r["sd_update"]),
            "sd_trend": _r(r["sd_trend"]),
            "trend": _r(r["trend"]),
            "checked": r["n"] >= GROUP_MIN,
            "passes": bool(r["n"] >= GROUP_MIN and r["sd_trend"] < r["sd_update"]),
        }
        for r in g.iter_rows(named=True)
    ]


def _r(x: float | None, digits: int = 4) -> float | None:
    if x is None or not np.isfinite(x):
        return None
    return float(f"{x:.{digits}g}")


def _shares(x: np.ndarray) -> np.ndarray:
    total = x.sum(axis=1)
    v = total.var()
    return np.array([np.cov(x[:, j], total, bias=True)[0, 1] / v for j in range(x.shape[1])])


def variance_shares(d: pl.DataFrame, cols: list[str], total: str) -> dict:
    """Q1: each piece's share of the spread in their sum, cov(piece, sum) / var(sum), with a
    bootstrap 95% interval. A main source only if its interval clears every other one."""
    x = d.select(cols).to_numpy().astype(float)
    point = _shares(x)
    rng = np.random.default_rng(SEED)
    draws = np.array([_shares(x[rng.integers(0, len(x), len(x))]) for _ in range(BOOTSTRAP)])
    low, high = np.quantile(draws, [0.025, 0.975], axis=0)
    main = None
    for j, c in enumerate(cols):
        if all(low[j] > high[k] for k in range(len(cols)) if k != j):
            main = c
    return {
        "of": total,
        "n": len(x),
        "shares": {
            c: {"share": _r(point[j]), "low": _r(low[j]), "high": _r(high[j])}
            for j, c in enumerate(cols)
        },
        "main": main,
    }


def within_state(d: pl.DataFrame, cols: list[str]) -> pl.DataFrame:
    """Single-state ACOs in states with at least STATE_MIN of them, each column less its state
    mean."""
    one = d.filter(pl.col("service_area_states").list.len() == 1).with_columns(
        pl.col("service_area_states").list.first().alias("_state")
    )
    one = one.filter(pl.len().over("_state") >= STATE_MIN)
    return one.with_columns(*[(pl.col(c) - pl.col(c).mean().over("_state")) for c in cols]).drop(
        "_state"
    )


def _top_quarter(d: pl.DataFrame) -> dict:
    """Q2: the median of each piece in the top quarter of savings rates and in the rest."""
    cut = d["rate"].quantile(0.75)
    top = d.filter(pl.col("rate") >= cut)
    rest = d.filter(pl.col("rate") < cut)
    rng = np.random.default_rng(SEED)
    out = {"cut": _r(cut), "n_top": top.height, "n_rest": rest.height, "pieces": {}}
    for c in ("rate", "share_adjustment", "share_risk", "share_own"):
        a, b = top[c].to_numpy(), rest[c].to_numpy()
        diffs = [
            np.median(a[rng.integers(0, len(a), len(a))])
            - np.median(b[rng.integers(0, len(b), len(b))])
            for _ in range(BOOTSTRAP)
        ]
        low, high = np.quantile(diffs, [0.025, 0.975])
        out["pieces"][c] = {
            "top": _r(float(np.median(a))),
            "rest": _r(float(np.median(b))),
            "low": _r(float(low)),
            "high": _r(float(high)),
            "differs": bool(low > 0 or high < 0),
        }
    return out


def _ranks(a: np.ndarray) -> np.ndarray:
    """Ranks from 0, with tied values at their mean rank, so the order of ties can't matter."""
    _, inverse, counts = np.unique(a, return_inverse=True, return_counts=True)
    start = np.cumsum(counts) - counts
    return (start + (counts - 1) / 2)[inverse]


def _spearman(a: np.ndarray, b: np.ndarray) -> float:
    ra, rb = _ranks(a), _ranks(b)
    if ra.std() == 0 or rb.std() == 0:
        return float("nan")  # Nothing to order.
    return float(np.corrcoef(ra, rb)[0, 1])


def _spearman_ci(x: np.ndarray, y: np.ndarray) -> dict:
    """Spearman with a bootstrap 95% interval over the rows, seeded."""
    rho = _spearman(x, y)
    if not np.isfinite(rho):
        return {"rho": None, "low": None, "high": None, "n": len(x)}
    rng = np.random.default_rng(SEED)
    draws = []
    for _ in range(BOOTSTRAP):
        i = rng.integers(0, len(x), len(x))
        draws.append(_spearman(x[i], y[i]))
    low, high = np.nanquantile(draws, [0.025, 0.975])
    return {"rho": _r(rho), "low": _r(low), "high": _r(high), "n": len(x)}


def _use(d: pl.DataFrame) -> dict:
    """Q4: how the savings rate moves with use of care, and with money and spending per expected
    dollar. Spearman, bootstrap 95% intervals, no thresholds."""
    rng = np.random.default_rng(SEED)
    out = {}
    for c in (*USE, "target_per_expected", "spend_per_expected"):
        k = d.filter(pl.col(c).is_not_null())
        x, y = k[c].to_numpy().astype(float), k["rate"].to_numpy()
        draws = []
        for _ in range(BOOTSTRAP):
            i = rng.integers(0, len(x), len(x))
            draws.append(_spearman(x[i], y[i]))
        low, high = np.quantile(draws, [0.025, 0.975])
        out[c] = {"rho": _r(_spearman(x, y)), "low": _r(low), "high": _r(high), "n": len(x)}
    return out


def study(t: pl.DataFrame) -> dict:
    out = {}
    for year in YEARS:
        # A fixed row order: bootstrap draws index rows, and upstream group_bys don't keep order.
        y = t.filter(pl.col("performance_year") == year).sort("aco_id")
        s = y.filter(pl.col("split"))
        m = y.filter(pl.col("expected_cost").is_not_null()).with_columns(
            (pl.col("benchmark") / pl.col("spending")).log().alias("log_saving"),
            pl.col("target_per_expected").log().alias("money"),
            (-pl.col("spend_per_expected").log()).alias("thrift"),
        )
        out[str(year)] = {
            "acos": y.height,
            "split": s.height,
            "not_split": {
                "reconcile": int((~y["reconciles"]).sum()),
                "risk": int((y["reconciles"] & ~y["risk_ok"]).sum()),
                "group": int((y["reconciles"] & y["risk_ok"] & ~y["group_passes"]).sum()),
            },
            "pieces": variance_shares(s, ["share_adjustment", "share_risk", "share_own"], "rate"),
            "top_quarter": _top_quarter(s),
            "money_or_spending": {
                "all": variance_shares(m, ["money", "thrift"], "log_saving"),
                "within_state": variance_shares(
                    within_state(m, ["money", "thrift"]), ["money", "thrift"], "log_saving"
                ),
            },
            "use": _use(y),
        }
    return out


RENEW_MIN = 20
PAIR = ("rate", "adjustment", "past")


def pairs(t: pl.DataFrame, year: int) -> pl.DataFrame:
    """Part 4: ACOs in the table in both `year` - 1 and `year`, pieces as points of the target.
    The past piece is own + risk with the split, and the rest without it."""
    cols = [
        pl.col("aco_id"),
        pl.col("current_start_date"),
        pl.col("rate"),
        pl.col("share_adjustment").alias("adjustment"),
        pl.when(pl.col("split"))
        .then(pl.col("share_own") + pl.col("share_risk"))
        .otherwise(pl.col("share_rest"))
        .alias("past"),
        pl.col("adjustment_category"),
    ]
    now = t.filter(pl.col("performance_year") == year).select(cols)
    before = t.filter(pl.col("performance_year") == year - 1).select(cols)
    p = now.join(before, on="aco_id", how="inner", suffix="_before")
    return p.with_columns(
        (pl.col("current_start_date") != pl.col("current_start_date_before")).alias("renews"),
        # Files before 2024 carry no category: the only adjustment then was regional.
        pl.col("adjustment_category").fill_null("regional"),
    ).sort("aco_id")


def persists(low: float | None) -> str:
    """Q5's verdict from the interval's lower bound."""
    if low is None or not low > 0:
        return "no"
    return "strongly" if low >= 0.5 else "weakly"


def persistence(p: pl.DataFrame) -> dict:
    """Q5: does last year's order hold this year?"""
    out = {}
    for c in PAIR:
        k = p.filter(pl.col(c).is_not_null() & pl.col(f"{c}_before").is_not_null())
        s = _spearman_ci(k[f"{c}_before"].to_numpy(), k[c].to_numpy())
        out[c] = {**s, "verdict": persists(s["low"])}
    return out


def _stayed(before: np.ndarray, now: np.ndarray) -> tuple[int, int]:
    top = before >= np.quantile(before, 0.75)
    return int(top.sum()), int((top & (now >= np.quantile(now, 0.75))).sum())


def stay_on_top(p: pl.DataFrame) -> dict:
    """Q6: of last year's top quarter of savings rates, the share in this year's. Chance is 25%."""
    before, now = p["rate_before"].to_numpy(), p["rate"].to_numpy()
    n_top, stayed = _stayed(before, now)
    rng = np.random.default_rng(SEED)
    draws = []
    for _ in range(BOOTSTRAP):
        i = rng.integers(0, len(before), len(before))
        n, s = _stayed(before[i], now[i])
        draws.append(s / n)
    low, high = np.quantile(draws, [0.025, 0.975])
    return {
        "n_top": n_top,
        "stayed": stayed,
        "share": _r(stayed / n_top),
        "low": _r(low),
        "high": _r(high),
        "beats_chance": bool(low > 0.25),
    }


def new_agreement(p: pl.DataFrame) -> dict | None:
    """Q7: the change from last year in renewing ACOs against continuing ones, medians."""
    renew, cont = p.filter(pl.col("renews")), p.filter(~pl.col("renews"))
    if renew.height < RENEW_MIN:
        return None
    rng = np.random.default_rng(SEED)
    out: dict = {"n_renew": renew.height, "n_continue": cont.height, "pieces": {}}
    for c in PAIR:
        change = (pl.col(c) - pl.col(f"{c}_before")).alias("change")
        a = renew.select(change).drop_nulls()["change"].to_numpy()
        b = cont.select(change).drop_nulls()["change"].to_numpy()
        diffs = [
            np.median(a[rng.integers(0, len(a), len(a))])
            - np.median(b[rng.integers(0, len(b), len(b))])
            for _ in range(BOOTSTRAP)
        ]
        low, high = np.quantile(diffs, [0.025, 0.975])
        out["pieces"][c] = {
            "renew": _r(float(np.median(a))),
            "continue": _r(float(np.median(b))),
            "diff": _r(float(np.median(a) - np.median(b))),
            "low": _r(float(low)),
            "high": _r(float(high)),
            "differs": bool(low > 0 or high < 0),
        }
    out["costs_savings"] = bool(out["pieces"]["rate"]["high"] < 0)
    out["carried_by"] = [c for c in PAIR[1:] if out["pieces"][c]["differs"]]
    return out


def adjustment_after_saving(p: pl.DataFrame) -> dict | None:
    """Q8: among renewing ACOs, last year's savings rate against this year's adjustment."""
    renew = p.filter(pl.col("renews"))
    if renew.height < RENEW_MIN:
        return None
    k = renew.filter(pl.col("adjustment").is_not_null())
    types = renew.group_by("adjustment_category").agg(
        pl.len().alias("n"), pl.col("adjustment").median().alias("median")
    )
    return {
        **_spearman_ci(k["rate_before"].to_numpy(), k["adjustment"].to_numpy()),
        "types": {r["adjustment_category"]: int(r["n"]) for r in types.iter_rows(named=True)},
        "median_by_type": {
            r["adjustment_category"]: _r(r["median"]) for r in types.iter_rows(named=True)
        },
    }


def year_over_year(t: pl.DataFrame) -> dict:
    out = {}
    for year in YEARS[1:]:
        p = pairs(t, year)
        out[str(year)] = {
            "pairs": p.height,
            "renew": int(p["renews"].sum()),
            "persist": persistence(p),
            "stay_on_top": stay_on_top(p),
            "new_agreement": new_agreement(p),
            "adjustment_after_saving": adjustment_after_saving(p),
        }
    return out


def run(df: pl.DataFrame) -> dict:
    t = table(df)
    return {
        "method": "docs/methods/aco-savings-sources.md",
        "not_causal": True,
        "groups": groups(t),
        "years": study(t),
        "year_over_year": year_over_year(t),
    }


EXPORT = (
    "benchmark",
    "spending",
    "historical",
    "adjustment_raw",
    "update",
    "ratio",
    "trend",
    "headroom",
    "adjustment",
    "risk",
    "own",
    "rest",
    "hcc_by3",
    "hcc_py",
    "hcc_growth",
    "demog_growth",
    "beyond_demog",
    "expected_cost",
    "target_per_expected",
    "spend_per_expected",
)


def export(df: pl.DataFrame) -> dict:
    """Columns per year for the app, one entry per ACO, like market.json."""
    t = table(df)
    costs = _program_costs(
        df.filter(
            pl.col("performance_year").is_in(YEARS)
            & ~pl.col("mid_year_termination").fill_null(False)
        )
    )
    out: dict = {"years": {}}
    for year in YEARS:
        y = t.filter(pl.col("performance_year") == year).sort("aco_id")
        cols: dict = {"aco_id": y["aco_id"].to_list()}
        for c in EXPORT:
            cols[c] = [_r(v, 6) if v is not None else None for v in y[c].to_list()]
        cols["split"] = y["split"].to_list()
        cols["capped"] = y["capped"].to_list()
        cols["rule"] = y["rule"].to_list()
        out["years"][str(year)] = {
            "costs": {k: _r(v, 6) for k, v in costs[year].items()},
            **cols,
        }
    return out
