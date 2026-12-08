"""Does an ACO's local market say anything its people don't? Rules: docs/methods/aco-market.md.

Nothing here adjusts a rate. Each measure passes or fails alone, and failures are written out.
"""

import numpy as np
import polars as pl

from aco import market_expected
from aco.casemix import COMPOSITION, eligible, features, folds
from aco.casemix_proof import _dummies, _interval, _r, _slope, boot_weights
from aco.market import COVERED, MEASURES, PRICES, YEARS

FOLDS, SPLITS, BOOT, SHUFFLES = 10, 10, 500, 10
TEST_YEAR = max(YEARS)
SMALL_PART = 0.10


class Rows:
    """One measure's usable rows: logs with each year's mean removed."""

    def __init__(self, d: pl.DataFrame, measure: str, market: str):
        self.d = d
        self.year = d["performance_year"].to_numpy()
        self.group = np.unique(d["aco_id"].to_numpy(), return_inverse=True)[1]
        self.x = d.select(pl.col(list(COMPOSITION)).cast(pl.Float64)).to_numpy()
        self.y = self._centered(np.log(d[f"y_{measure}"].cast(pl.Float64).to_numpy()))
        self.m = self._centered(np.log(d[market].to_numpy()))
        self.own = d["own_share"].to_numpy()
        self.hcc = d["log_hcc"].to_numpy()
        self.rate = d[f"y_{measure}"].cast(pl.Float64).to_numpy()
        self.market = d[market].to_numpy()
        self.people = d["person_years"].cast(pl.Float64).to_numpy()

    def _centered(self, v: np.ndarray) -> np.ndarray:
        out = v.copy()
        for y in np.unique(self.year):
            out[self.year == y] -= v[self.year == y].mean()
        return out

    def states(self) -> np.ndarray:
        """Share of each row's people in each state."""
        rows = [{s["state"]: s["share"] for s in r} for r in self.d["state_shares"].to_list()]
        names = sorted({s for r in rows for s in r})
        return np.array([[r.get(s, 0.0) for s in names] for r in rows])


def usable(d: pl.DataFrame, measure: str, market: str, covered: str) -> pl.DataFrame:
    rate = pl.col(f"y_{measure}").cast(pl.Float64)
    return d.filter(
        rate.is_finite()
        & (rate > 0)
        & (pl.col(market) > 0)
        & (pl.col(covered) >= COVERED)
        & pl.col("own_share").is_not_null()
    ).sort("aco_id", "performance_year")


def _predict(train: np.ndarray, y: np.ndarray, test: np.ndarray) -> np.ndarray:
    a = np.column_stack([np.ones(len(train)), train])
    beta = np.linalg.lstsq(a, y, rcond=None)[0]
    return np.column_stack([np.ones(len(test)), test]) @ beta


def errors(v: Rows, m: np.ndarray, seed: int, until: int | None = None) -> np.ndarray:
    """Squared errors on ACOs outside each fit: composition alone, then with the market.

    until: fit on years up to this one only.
    """
    designs = [v.x, np.column_stack([v.x, m])]
    out = np.zeros((2, len(v.y)))
    fold = folds(v.group, FOLDS, seed)
    for f in range(FOLDS):
        te, tr = fold == f, fold != f
        if until is not None:
            tr &= v.year <= until
        for i, a in enumerate(designs):
            out[i, te] = (v.y[te] - _predict(a[tr], v.y[tr], a[te])) ** 2
    return out


def gain(sq: np.ndarray, y: np.ndarray, w: np.ndarray | None = None) -> float:
    """Rise in out-of-sample R-squared from adding the market."""
    w = np.ones(len(y)) if w is None else w
    return float((w * (sq[0] - sq[1])).sum() / (w * y**2).sum())


def adds_something(v: Rows, years: tuple[int, ...]) -> tuple[dict, bool, float]:
    """(by year, rule 2, share of splits that pass)."""
    runs = [errors(v, v.m, 100 + s) for s in range(SPLITS)]
    sq = np.mean(runs, axis=0)
    weights = boot_weights(v.group, BOOT)
    out = {}
    for year in years:
        i = v.year == year
        draws = [gain(sq[:, i], v.y[i], w[i]) for w in weights]
        low, high = _interval(draws)
        total = (v.y[i] ** 2).sum()
        out[str(year)] = {
            "composition": _r(1 - sq[0, i].sum() / total),
            "with_market": _r(1 - sq[1, i].sum() / total),
            "gain": _r(gain(sq[:, i], v.y[i])),
            "low": low,
            "high": high,
        }

    def split(sq: np.ndarray) -> bool:
        return all(gain(sq[:, v.year == y], v.y[v.year == y]) >= 0.10 for y in years)

    stable = float(np.mean([split(sq) for sq in runs]))
    enough = all(g["gain"] >= 0.10 and g["low"] > 0.05 for g in out.values())
    return out, bool(enough and stable >= 0.9), stable


def slope(
    v: Rows,
    keep: np.ndarray | None = None,
    states: bool = False,
    m: np.ndarray | None = None,
) -> dict:
    """What a 1% higher market goes with, composition held equal. Errors grouped by ACO."""
    m = v.m if m is None else m
    keep = np.isfinite(m) if keep is None else keep
    parts = [m, v.x, _dummies(v.year)]
    if states:
        s = v.states()
        parts.append(s[:, s[keep].any(0)][:, 1:])
    return _slope(np.column_stack(parts)[keep], v.y[keep], v.group[keep])


def not_its_own_shadow(v: Rows) -> tuple[dict, dict, bool]:
    every, small = slope(v), slope(v, v.own < SMALL_PART)
    return every, small, small["low"] > 0 and small["estimate"] >= 0.75 * every["estimate"]


def travels(v: Rows) -> float:
    i = v.year == TEST_YEAR
    sq = np.mean([errors(v, v.m, 100 + s, TEST_YEAR - 1) for s in range(SPLITS)], axis=0)
    return gain(sq[:, i], v.y[i])


def placebo(v: Rows) -> list[float]:
    """Markets dealt out at random among ACOs of the same size third and year."""
    third = np.searchsorted(np.quantile(v.people, [1 / 3, 2 / 3]), v.people)
    out = []
    for s in range(SHUFFLES):
        rng, m = np.random.default_rng(500 + s), v.m.copy()
        for year in np.unique(v.year):
            for t in range(3):
                i = np.flatnonzero((v.year == year) & (third == t))
                m[i] = m[rng.permutation(i)]
        out.append(_r(gain(errors(v, m, 100 + s), v.y)))
    return out


def without_itself(v: Rows) -> np.ndarray:
    """Log market with the ACO's own people taken out, centered by year. NaN where nothing is left.

    Approximate: its own rate is assumed the same in every county, and the two files' levels are
    lined up by each year's means.
    """
    rest = np.full(len(v.y), np.nan)
    for year in np.unique(v.year):
        i = v.year == year
        scale = v.market[i].mean() / v.rate[i].mean()
        left = (v.market[i] - v.own[i] * scale * v.rate[i]) / (1 - v.own[i])
        rest[i] = np.log(np.where(left > 0, left, np.nan))
        rest[i] -= np.nanmean(rest[i])
    return rest


def beyond_cost_score(v: Rows) -> float:
    """Rise in R-squared over composition and the HCC cost score together."""
    had = v.x
    v.x = np.column_stack([had, v.hcc])
    try:
        sq = np.mean([errors(v, v.m, 100 + s) for s in range(SPLITS)], axis=0)
    finally:
        v.x = had
    return gain(sq, v.y)


def lagged(d: pl.DataFrame, measure: str) -> dict:
    """Rule 8: last year's market in place of this year's."""
    cols = [f"market_{measure}", f"covered_{measure}", "own_share"]
    before = d.select(
        "aco_id",
        pl.col("performance_year") + 1,
        *[pl.col(c).alias(f"last_{c}") for c in cols],
    )
    both = d.join(before, on=["aco_id", "performance_year"], how="inner").with_columns(
        pl.col("last_own_share").alias("own_share")
    )
    both = usable(both, measure, f"last_{cols[0]}", f"last_{cols[1]}")
    v = Rows(both, measure, f"last_{cols[0]}")
    years = tuple(sorted(int(y) for y in np.unique(v.year)))
    by_year, adds, stable = adds_something(v, years)
    every, small, shadow = not_its_own_shadow(v)
    now = np.log(both[cols[0]].to_numpy())
    then = np.log(both[f"last_{cols[0]}"].to_numpy())
    corr = {str(y): _r(np.corrcoef(now[v.year == y], then[v.year == y])[0, 1]) for y in years}
    return {
        "by_year": by_year,
        "splits_passed": _r(stable),
        "slope": every,
        "slope_small_part": small,
        "correlation": corr,
        "passes": bool(adds and shadow and min(corr.values()) >= 0.95),
    }


def study(d: pl.DataFrame, measure: str) -> dict:
    market, covered = f"market_{measure}", f"covered_{measure}"
    rows = usable(d, measure, market, covered)
    v = Rows(rows, measure, market)
    by_year, adds, stable = adds_something(v, YEARS)
    every, small, shadow = not_its_own_shadow(v)
    later, local, shuffled = travels(v), slope(v, states=True), placebo(v)
    lag = lagged(d, measure)
    rules = {
        "adds_something": adds,
        "not_its_own_shadow": bool(shadow),
        "travels": bool(later >= 0.07),
        "local_not_just_state": bool(local["low"] > 0),
        "placebo": bool(max(shuffled) < 0.02),
    }
    # Added after the first run, thresholds set before either was computed. They can only take away.
    others, sick = without_itself(v), beyond_cost_score(v)
    rest, rest_local = slope(v, m=others), slope(v, states=True, m=others)
    added = {
        "without_itself": bool(rest["low"] > 0 and rest["estimate"] >= 0.75 * every["estimate"]),
        "local_without_itself": bool(rest_local["low"] > 0),
        "beyond_cost_score": bool(sick >= 0.05),
    }
    shown = all(rules.values()) and all(added.values())
    return {
        "n": rows.height,
        "acos": rows["aco_id"].n_unique(),
        "not_covered": int((d[covered].fill_null(0) < COVERED).sum()),
        "by_year": by_year,
        "splits_passed": _r(stable),
        "slope": every,
        "slope_small_part": small,
        "slope_within_state": local,
        "gain_2024_from_earlier_years": _r(later),
        "placebo": {"gains": shuffled, "worst": max(shuffled)},
        "lagged": lag,
        "slope_without_itself": rest,
        "slope_without_itself_within_state": rest_local,
        "gain_beyond_cost_score": _r(sick),
        "rules": rules,
        "added_rules": added,
        "shown": shown,
        "may_split": bool(shown and every["low"] >= 0.75 and every["high"] <= 1.25),
        "may_lag": bool(shown and lag["passes"]),
    }


# Part 2's spending not already a case-mix outcome: per person, so noise shrinks with person-years.
_SPEND = ("spend_inpatient_short_term", "spend_home_health", "spend_hospice")


def tested(df: pl.DataFrame, years: tuple[int, ...]) -> pl.DataFrame:
    """The ACO-years the case-mix rules use."""
    d = features(df.filter(pl.col("performance_year").is_in(years)))
    # The county file counts every ED visit, so the ACO's total is the match.
    return eligible(
        d.with_columns(
            pl.col("ed_visits").alias("y_ed_visits"),
            *[pl.col(c).alias(f"y_{c}") for c in _SPEND],
            *[pl.col("person_years").alias(f"n_{c}") for c in _SPEND],
        )
    )


def with_market(d: pl.DataFrame, market: pl.DataFrame, year: int, market_year: int) -> pl.DataFrame:
    """One year's ACO rows with the market from market_year, in place of any they had."""
    had = [c for c in market.columns if c in d.columns and c not in ("aco_id", "performance_year")]
    return (
        d.filter(pl.col("performance_year") == year)
        .drop(had)
        .join(
            market.filter(pl.col("performance_year") == market_year).drop("performance_year"),
            on="aco_id",
            how="inner",
        )
    )


def _ratios_of(v: pl.Series, ok: np.ndarray) -> list[float | None]:
    """Each value over the geometric mean of the covered ones; None where not covered."""
    x = np.log(v.cast(pl.Float64).fill_null(np.nan).to_numpy())
    mean = x[ok].mean() if ok.any() else np.nan
    return [_r(np.exp(a - mean)) if k else None for a, k in zip(x, ok, strict=True)]


def tables(
    d: pl.DataFrame,
    market: pl.DataFrame,
    verdicts: dict,
    every: dict[int, list[str]],
    expected: dict[str, dict[tuple[str, int], float]] | None = None,
) -> dict:
    """What the app may show, by year: each ACO's ratio to the typical ACO, and its counties' to the
    typical ACO's counties. Geometric means, as in the test, over the ACOs covered for that measure.
    expected: part 2's expected rates, by measure, for the measures that passed. Prices go out for
    every ACO shown: they are CMS's arithmetic, not a model. every: all ACO ids in each year.
    """
    expected = expected or {}
    out = {}
    for year, ids in every.items():
        at = min(year, max(YEARS))
        rule = "may_lag" if at < year else "shown"
        names = [m for m in MEASURES if verdicts.get(m, {}).get(rule)]
        here = d.filter(pl.col("performance_year") == year)
        both = with_market(d, market, year, at)
        covered = [pl.col(f"covered_{m}").fill_null(0) >= COVERED for m in names]
        rows = both.filter(pl.any_horizontal(covered) if covered else pl.lit(True)).sort("aco_id")
        rated, in_market = set(here["aco_id"]), set(both["aco_id"])
        shown = set(rows["aco_id"])
        why = {
            i: "not_tested"
            if i not in rated
            else "no_market_year"
            if i not in in_market
            else "hidden_counties"
            for i in sorted(set(ids) - shown)
        }

        def ok(name: str, rows: pl.DataFrame = rows) -> np.ndarray:
            return (rows[f"covered_{name}"].fill_null(0) >= COVERED).to_numpy()

        out[str(year)] = {
            "market_year": at,
            "aco_id": rows["aco_id"].to_list(),
            "own_share": [_r(v) for v in rows["own_share"]],
            "measures": {
                m: {
                    "aco": _ratios_of(rows[f"y_{m}"], ok(m)),
                    "market": _ratios_of(rows[f"market_{m}"], ok(m)),
                }
                for m in names
            },
            "expected": {
                m: [rates.get((a, year)) for a in rows["aco_id"]]
                for m, rates in expected.items()
                if m in names and any((a, year) in rates for a in rows["aco_id"])
            },
            "prices": {
                k: [
                    _r(p) if good else None
                    for p, good in zip(rows[f"price_{k}"], ok(f"price_{k}"), strict=True)
                ]
                for k in PRICES
                if f"price_{k}" in rows.columns
            },
            "missing": why,
        }
    return out


def expected_rates(df: pl.DataFrame, market: pl.DataFrame, proof: dict) -> dict:
    """Part 2's expected rates for each measure whose model passed, PY2025 where it may lag."""
    last = max(YEARS)
    d = tested(df, YEARS).join(market, on=["aco_id", "performance_year"], how="inner")
    later = with_market(tested(df, (last + 1,)), market, last + 1, last)
    out = {}
    for m, verdict in proof.get("expected", {}).items():
        if verdict["shown"]:
            out[m] = market_expected.expected(d, m, later if verdict["may_lag"] else None)
    return out


def export(df: pl.DataFrame, market: pl.DataFrame, proof: dict) -> dict:
    years = (*YEARS, max(YEARS) + 1)
    every = {
        y: df.filter(pl.col("performance_year") == y)["aco_id"].sort().to_list() for y in years
    }
    rates = expected_rates(df, market, proof)
    return tables(tested(df, years), market, proof["measures"], every, rates)


def run(df: pl.DataFrame, market: pl.DataFrame) -> dict:
    d = tested(df, YEARS).join(market, on=["aco_id", "performance_year"], how="inner")
    return {
        "rows": d.height,
        "acos": d["aco_id"].n_unique(),
        "own_share": {
            q: _r(d["own_share"].quantile(p))
            for q, p in (("p5", 0.05), ("median", 0.5), ("p95", 0.95))
        },
        "measures": (measures := {m: study(d, m) for m in MEASURES}),
        # Part 2: only for measures that passed part 1, and a year old only where those may lag.
        "expected": {
            m: market_expected.study(
                d, m, with_market(d, market, max(YEARS), max(YEARS) - 1) if v["may_lag"] else None
            )
            for m, v in measures.items()
            if v["shown"]
        },
    }
