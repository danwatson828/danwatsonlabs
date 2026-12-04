"""How much avoided inpatient and SNF spend comes back as other care.

Rules and results: docs/methods/aco-returning-care.md. Association, not cause. The main bias,
counties getting sicker, makes the returned share look smaller, so an estimate may raise the app's
assumption and never lower it.
"""

from pathlib import Path

import polars as pl
import statsmodels.api as sm

from aco.market import PEOPLE, STATES, _numbers

YEARS = tuple(range(2014, 2025))
# No change touches 2020 or 2021: the pandemic moved every category for other reasons.
CHANGE_YEARS = (2015, 2016, 2017, 2018, 2019, 2023, 2024)
MIN_PEOPLE = 5_000
LARGE = 20_000
LEVERS = ("inpatient", "snf")
CONTROLS = ["age", "female", "dual", "advantage"]
ACO_YEARS = (2022, 2023, 2024, 2025)
# ACO files carry no average age or Medicare Advantage share.
ACO_CONTROLS = ["age_75_84", "age_85_plus", "female", "dual"]
PANEL = {
    "total": "TOT_MDCR_STDZD_PYMT_PC",
    "inpatient": "IP_MDCR_STDZD_PYMT_PC",
    "snf": "SNF_MDCR_STDZD_PYMT_PC",
    "irf": "IRF_MDCR_STDZD_PYMT_PC",
    "ltch": "LTCH_MDCR_STDZD_PYMT_PC",
    "surgery_center": "ASC_MDCR_STDZD_PYMT_PC",
    "dialysis": "OP_DLYS_MDCR_STDZD_PYMT_PC",
    "age": "BENE_AVG_AGE",
    "female": "BENE_FEML_PCT",
    "dual": "BENE_DUAL_PCT",
    "advantage": "MA_PRTCPTN_RATE",
}
# DEFAULT_OFFSET in packages/mssp-rules/src/scenario.ts. An assumption with no source.
ASSUMED = {"low": 0.1, "base": 0.25, "high": 0.5}
WIDTH, STABLE, SIZE, CONTROL, BACKWARDS, POPULATION = 0.20, 0.15, 0.10, 0.02, 0.05, 0.15


def read_panel(path: Path) -> pl.DataFrame:
    """Standardized payments per person, counties with enough people, 2014-24."""
    columns = [PEOPLE, *PANEL.values()]
    keep = ["YEAR", "BENE_GEO_LVL", "BENE_GEO_DESC", "BENE_GEO_CD", "BENE_AGE_LVL", *columns]
    d = pl.read_csv(path, infer_schema=False, columns=keep).filter(
        (pl.col("BENE_AGE_LVL") == "All")
        & (pl.col("BENE_GEO_LVL") == "County")
        & pl.col("YEAR").is_in([str(y) for y in YEARS])
    )
    d = _numbers(d, columns, path).select(
        pl.col("BENE_GEO_CD").alias("code"),
        pl.col("BENE_GEO_DESC").str.slice(0, 2).alias("state"),
        pl.col("YEAR").cast(pl.Int64).alias("year"),
        pl.col(PEOPLE).alias("people"),
        *[pl.col(c).alias(n) for n, c in PANEL.items()],
    )
    if unknown := sorted(set(d["state"]) - set(STATES.values())):
        raise ValueError(f"{path.name}: unknown states {unknown}")
    if d.height != d.unique(["code", "year"]).height:
        raise ValueError(f"{path.name}: two rows share a county and year")
    return d.filter(pl.col("people") >= MIN_PEOPLE).sort("code", "year")


def load(raw: Path, sources: list) -> pl.DataFrame:
    return read_panel(next(raw / s.filename for s in sources if s.kind == "county_rates"))


def _with_rest(d: pl.DataFrame, wide_inpatient: bool) -> pl.DataFrame:
    if wide_inpatient:  # as ACO files define it
        d = d.with_columns(
            (pl.col("inpatient") + pl.col("irf") + pl.col("ltch")).alias("inpatient")
        )
    return d.with_columns(
        (pl.col("total") - pl.col("inpatient") - pl.col("snf")).alias("rest"),
        (pl.col("surgery_center") + pl.col("dialysis")).alias("control"),
    )


def changes(
    panel: pl.DataFrame,
    gap: int = 1,
    years: tuple[int, ...] = CHANGE_YEARS,
    wide_inpatient: bool = False,
    min_people: int = MIN_PEOPLE,
) -> pl.DataFrame:
    """Change per county over `gap` years. A county needs both ends, and CMS hiding neither."""
    values = ["rest", "control", *LEVERS, *CONTROLS]
    d = _with_rest(panel.filter(pl.col("people") >= min_people), wide_inpatient)
    d = d.select("code", "state", "year", *values)
    before = d.drop("state").with_columns(pl.col("year") + gap)
    out = d.join(before, on=["code", "year"], suffix="_before").select(
        "code",
        "year",
        pl.concat_str("state", "year", separator=" ").alias("cell"),
        pl.col("state").alias("cluster"),
        *[(pl.col(v) - pl.col(f"{v}_before")).alias(v) for v in values],
    )
    return out.filter(pl.col("year").is_in(years)).sort("code", "year")


def aco_changes(results: pl.DataFrame) -> pl.DataFrame:
    """The same for ACOs. Actual dollars, inpatient with rehabilitation and long-term hospitals.

    ACOs cross states, so the cell is the year and the cluster is the ACO.
    """
    people = pl.col("assigned_beneficiaries")
    d = results.filter(
        pl.col("performance_year").is_in(ACO_YEARS) & ~pl.col("mid_year_termination")
    ).select(
        pl.col("aco_id").alias("code"),
        pl.col("performance_year").alias("year"),
        (
            pl.col("expenditure_total") / pl.col("person_years")
            - pl.col("spend_inpatient")
            - pl.col("spend_snf")
        ).alias("rest"),
        pl.col("spend_inpatient").alias("inpatient"),
        pl.col("spend_snf").alias("snf"),
        (pl.col("beneficiaries_75_84") / people).alias("age_75_84"),
        (pl.col("beneficiaries_85_plus") / people).alias("age_85_plus"),
        (pl.col("beneficiaries_female") / people).alias("female"),
        pl.col("percent_dual").alias("dual"),
    )
    before = d.with_columns(pl.col("year") + 1)
    values = ["rest", *LEVERS, *ACO_CONTROLS]
    return (
        d.join(before, on=["code", "year"], suffix="_before")
        .select(
            "code",
            "year",
            pl.col("year").cast(pl.String).alias("cell"),
            pl.col("code").alias("cluster"),
            *[(pl.col(v) - pl.col(f"{v}_before")).alias(v) for v in values],
        )
        .sort("code", "year")
    )


def _slopes(
    d: pl.DataFrame, outcome: str, names: list[str], controls: list[str]
) -> dict[str, dict]:
    """Within cells, errors clustered, t intervals on the number of clusters."""
    columns = [outcome, *names, *controls]
    d = d.drop_nulls(columns).select("cell", "cluster", *columns)
    flat = d.select([(pl.col(c) - pl.col(c).mean().over("cell")).alias(c) for c in columns])
    fit = sm.OLS(flat[outcome].to_numpy(), flat.select([*names, *controls]).to_numpy()).fit(
        cov_type="cluster",
        cov_kwds={"groups": d["cluster"].rank("dense").to_numpy().astype(int)},
        use_t=True,
    )
    ci = fit.conf_int()
    return {
        n: {
            "estimate": float(fit.params[i]),
            "low": float(ci[i, 0]),
            "high": float(ci[i, 1]),
            "n": d.height,
        }
        for i, n in enumerate(names)
    }


def returned(d: pl.DataFrame, outcome: str = "rest", controls: list[str] = CONTROLS) -> dict:
    """Minus the slope: cents of other care for each dollar avoided."""
    return {
        n: {"estimate": -s["estimate"], "low": -s["high"], "high": -s["low"], "n": s["n"]}
        for n, s in _slopes(d, outcome, list(LEVERS), controls).items()
    }


def _next_year(panel: pl.DataFrame) -> pl.DataFrame:
    d = changes(panel)
    after = d.select("code", pl.col("year") - 1, *[pl.col(n).alias(f"next_{n}") for n in LEVERS])
    return d.join(after, on=["code", "year"])


def _clear_of_zero(s: dict, room: float) -> bool:
    return abs(s["estimate"]) <= room or s["low"] <= 0 <= s["high"]


def study(panel: pl.DataFrame, acos: pl.DataFrame, aco_controls: list[str] = CONTROLS) -> dict:
    """Each lever against rules 2 to 7. Rule 1 is in the tests."""
    d = changes(panel)
    main = returned(d)
    end = (2017, 2018, 2019)
    checks = {
        "early": returned(changes(panel, years=(2015, 2016, 2017, 2018, 2019))),
        "late": returned(changes(panel, years=(2023, 2024))),
        "one_year_2017_2019": returned(changes(panel, years=end)),
        "three_year_2017_2019": returned(changes(panel, gap=3, years=end)),
        "large": returned(changes(panel, min_people=LARGE)),
        "as_aco_files_define_it": returned(changes(panel, wide_inpatient=True)),
        "acos": returned(acos, controls=aco_controls),
    }
    control = _slopes(d, "control", list(LEVERS), CONTROLS)
    ahead = [f"next_{n}" for n in LEVERS]
    backwards = _slopes(_next_year(panel), "rest", [*ahead, *LEVERS], CONTROLS)
    out = {}
    for n in LEVERS:
        at = {k: v[n]["estimate"] for k, v in checks.items()} | {"all": main[n]["estimate"]}

        def within(a: str, b: str, room: float, at: dict = at) -> bool:
            return abs(at[a] - at[b]) <= room

        out[n] = {
            **main[n],
            **{k: v[n] for k, v in checks.items()},
            "control": control[n],
            "backwards": backwards[f"next_{n}"],
            "rules": {
                "precise": main[n]["high"] - main[n]["low"] <= WIDTH,
                "stable": within("early", "late", STABLE)
                and within("three_year_2017_2019", "one_year_2017_2019", STABLE)
                and within("three_year_2017_2019", "all", STABLE),
                "not_noise": within("large", "all", SIZE),
                "negative_control": _clear_of_zero(control[n], CONTROL),
                "not_backwards": _clear_of_zero(backwards[f"next_{n}"], BACKWARDS),
                "another_population": within("acos", "as_aco_files_define_it", POPULATION),
            },
        }
    return out


def decide(verdict: dict, assumed: dict) -> dict:
    """What the app's range becomes. An estimate may raise it, never lower it."""
    if not all(verdict["rules"].values()) or verdict["estimate"] <= assumed["base"]:
        return assumed
    return {
        "low": max(verdict["low"], assumed["low"]),
        "base": verdict["estimate"],
        "high": max(verdict["high"], assumed["high"]),
    }


def _rounded(x):
    if isinstance(x, dict):
        return {k: _rounded(v) for k, v in x.items()}
    return round(x, 4) if isinstance(x, float) else x


def run(results: pl.DataFrame, panel: pl.DataFrame) -> dict:
    verdicts = study(panel, aco_changes(results), ACO_CONTROLS)
    return {
        "assumed": ASSUMED,
        "units": "Dollars of other Medicare spend per dollar avoided",
        "levers": _rounded({n: {**v, "range": decide(v, ASSUMED)} for n, v in verdicts.items()}),
    }
