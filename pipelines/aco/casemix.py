"""Candidate case-mix models: what an ACO's rate would be given who it serves.

Nothing here decides whether a model is good enough; casemix_proof.py does, by rules written first
in docs/methods/aco-case-mix.md.
"""

from dataclasses import dataclass, fields

import numpy as np
import polars as pl

YEARS = (2022, 2023, 2024, 2025)
MIN_PERSON_YEARS = 5_000
NURSING_HOME_SHARE = 0.10
SUPPRESSED = 5.5  # CMS hides counts of 1-10; the midpoint is a model input only, never published
NEIGHBORS = (10, 20, 30, 45, 60)
PENALTIES = (10.0, 100.0, 1000.0)
TUNE_FOLDS = 5

COMPOSITION = {
    "share_under_65": "Under 65",
    "share_75_84": "Age 75 to 84",
    "share_85_plus": "Age 85 or older",
    "share_female": "Female",
    "share_esrd": "End-stage renal disease",
    "share_dis": "Disabled",
    "share_dual": "Dual eligible",
    "share_lti": "Long-term institutionalized",
}

_py = pl.col("person_years")
# Output name -> (rate, size that sets its sampling noise).
OUTCOMES: dict[str, tuple[pl.Expr, pl.Expr]] = {
    name: (rate, rate * _py / 1000)
    for name, rate in {
        "admissions": pl.col("admissions"),
        "snf_discharges": pl.col("snf_discharges"),
        "ed_not_admitted": pl.col("ed_visits") - pl.col("ed_visits_admitted"),
        "primary_care_visits": pl.col("primary_care_visits"),
    }.items()
}
COUNTS = tuple(OUTCOMES)
OUTCOMES["snf_length_of_stay"] = (
    pl.col("snf_length_of_stay"),
    pl.col("snf_discharges") * _py / 1000,
)
OUTCOMES["spend_total"] = (pl.col("expenditure_total") / _py, _py)
for _name in ("spend_inpatient", "spend_snf", "spend_outpatient", "spend_part_b"):
    OUTCOMES[_name] = (pl.col(_name), _py)

# Simplest first: ties go to the earlier one.
MODELS = ["mean", "composition", "cost_score", "composition_cost", "flexible", "similar_peers"]
USES_COST = {"cost_score", "composition_cost"}


def features(df: pl.DataFrame) -> pl.DataFrame:
    small = ("esrd", "dis", "agdu")
    n = pl.col("assigned_beneficiaries")
    df = df.with_columns(
        *[pl.col(f"person_years_{t}").fill_null(SUPPRESSED) for t in small],
        pl.col("percent_lti").fill_null(SUPPRESSED / n),
    )
    top = pl.col("hcc_agnd_py") * pl.col("person_years_agnd")
    bottom = pl.col("person_years_agnd")
    for t in small:
        # A type whose score is suppressed drops out of the composite.
        years = pl.when(pl.col(f"hcc_{t}_py").is_not_null())
        years = years.then(pl.col(f"person_years_{t}")).otherwise(0)
        top = top + pl.col(f"hcc_{t}_py").fill_null(0) * years
        bottom = bottom + years
    return df.with_columns(
        (top / bottom).log().alias("log_hcc"),
        (pl.col("beneficiaries_under_65") / n).alias("share_under_65"),
        (pl.col("beneficiaries_75_84") / n).alias("share_75_84"),
        (pl.col("beneficiaries_85_plus") / n).alias("share_85_plus"),
        (pl.col("beneficiaries_female") / n).alias("share_female"),
        (pl.col("person_years_esrd") / _py).alias("share_esrd"),
        (pl.col("person_years_dis") / _py).alias("share_dis"),
        pl.col("percent_dual").alias("share_dual"),
        pl.col("percent_lti").alias("share_lti"),
        *[r.alias(f"y_{k}") for k, (r, _) in OUTCOMES.items()],
        *[s.alias(f"n_{k}") for k, (_, s) in OUTCOMES.items()],
    )


def eligible(d: pl.DataFrame) -> pl.DataFrame:
    whole = pl.all_horizontal(pl.col(c).is_not_null() for c in [*COMPOSITION, "log_hcc"])
    return d.filter(
        ~pl.col("mid_year_termination")
        & (_py >= MIN_PERSON_YEARS)
        & (pl.col("share_lti") < NURSING_HOME_SHARE)
        & whole
    ).sort("aco_id", "performance_year")


@dataclass
class Data:
    x: np.ndarray  # composition
    hcc: np.ndarray  # log composite HCC
    y: np.ndarray  # log rate
    year: np.ndarray
    group: np.ndarray  # integer ACO
    size: np.ndarray  # what sampling noise shrinks with
    people: np.ndarray  # person-years

    def take(self, i: np.ndarray) -> "Data":
        return Data(*(getattr(self, f.name)[i] for f in fields(self)))


def data(d: pl.DataFrame, outcome: str) -> tuple[Data, np.ndarray]:
    """Rows with a usable rate, and their positions in d."""
    y = d[f"y_{outcome}"].cast(pl.Float64).fill_null(np.nan).to_numpy()
    keep = np.flatnonzero(np.isfinite(y) & (np.nan_to_num(y) > 0))
    s = d[keep]
    return Data(
        s.select(pl.col(list(COMPOSITION)).cast(pl.Float64)).to_numpy(),
        s["log_hcc"].to_numpy(),
        np.log(y[keep]),
        s["performance_year"].to_numpy(),
        np.unique(s["aco_id"].to_numpy(), return_inverse=True)[1],
        s[f"n_{outcome}"].cast(pl.Float64).to_numpy(),
        s["person_years"].cast(pl.Float64).to_numpy(),
    ), keep


def centered(d: Data) -> np.ndarray:
    """Each year's mean removed, so no model is credited with the national trend."""
    out = d.y.copy()
    for y in np.unique(d.year):
        out[d.year == y] -= d.y[d.year == y].mean()
    return out


def _expand(z: np.ndarray) -> np.ndarray:
    z = np.clip(z, -3, 3)  # squares of extreme compositions would dominate the fit
    pairs = [z[:, i] * z[:, j] for i in range(z.shape[1]) for j in range(i, z.shape[1])]
    return np.column_stack([z, *pairs])


def distances(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return np.maximum((a**2).sum(1)[:, None] + (b**2).sum(1)[None, :] - 2 * a @ b.T, 0)


class Fit:
    """Predicts log rate relative to its year's mean."""

    def __init__(self, model: str, t: Data, k: int = 30, lam: float = 100.0):
        self.model, self.k, self.t = model, k, t
        self.mu, self.sd = t.x.mean(0), t.x.std(0)
        self.hm, self.hs = t.hcc.mean(), t.hcc.std()
        self.r = centered(t)
        if model not in ("mean", "similar_peers"):
            a = self._design(t)
            self.center = a.mean(0)
            a = a - self.center
            pen = lam if model == "flexible" else 1e-6
            self.beta = np.linalg.solve(a.T @ a + pen * np.eye(a.shape[1]), a.T @ self.r)

    def _design(self, d: Data) -> np.ndarray:
        z = (d.x - self.mu) / self.sd
        h = ((d.hcc - self.hm) / self.hs)[:, None]
        if self.model == "composition":
            return z
        if self.model == "cost_score":
            return h
        if self.model == "composition_cost":
            return np.column_stack([z, h])
        return _expand(z)

    def relative(self, d: Data) -> np.ndarray:
        if self.model == "mean":
            return np.zeros(len(d.y))
        if self.model == "similar_peers":
            dist = distances((d.x - self.mu) / self.sd, (self.t.x - self.mu) / self.sd)
            dist[d.group[:, None] == self.t.group[None, :]] = np.inf  # never its own neighbor
            near = np.argpartition(dist, self.k, axis=1)[:, : self.k]
            return self.r[near].mean(1)
        return (self._design(d) - self.center) @ self.beta


def folds(group: np.ndarray, k: int, seed: int) -> np.ndarray:
    """Every row of an ACO lands in one fold."""
    ids, at = np.unique(group, return_inverse=True)
    return (np.random.default_rng(seed).permutation(len(ids)) % k)[at]


def tune(model: str, t: Data) -> dict:
    """Settings chosen inside the data given, folds split by ACO."""
    grid = {
        "similar_peers": [{"k": k} for k in NEIGHBORS],
        "flexible": [{"lam": lam} for lam in PENALTIES],
    }.get(model)
    if not grid:
        return {}
    fold = folds(t.group, TUNE_FOLDS, 7)
    y = centered(t)
    scores = np.zeros(len(grid))
    for f in range(TUNE_FOLDS):
        tr, te = np.flatnonzero(fold != f), np.flatnonzero(fold == f)
        train, test = t.take(tr), t.take(te)
        for i, g in enumerate(grid):
            scores[i] += ((y[te] - Fit(model, train, **g).relative(test)) ** 2).sum()
    return grid[int(scores.argmin())]


def fit(model: str, t: Data) -> Fit:
    return Fit(model, t, **tune(model, t))
