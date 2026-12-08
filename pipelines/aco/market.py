"""Each ACO's local market: Medicare use in the counties its people live in, weighted by its people.

Context, not an adjustment. Whether any of it may be shown: market_proof.py, by rules written first
in docs/methods/aco-market.md.
"""

import re
from pathlib import Path

import polars as pl

YEARS = (2022, 2023, 2024)  # neither file has 2025
HIDDEN = "*"  # CMS hides counts of 1-10
COVERED = 0.90  # share of an ACO's person-years in counties with a rate, for a figure

# fmt: off
STATES = {
    "ALABAMA": "AL", "ALASKA": "AK", "AMERICAN SAMOA": "AS", "ARIZONA": "AZ", "ARKANSAS": "AR",
    "CALIFORNIA": "CA", "COLORADO": "CO", "CONNECTICUT": "CT", "DELAWARE": "DE",
    "DISTRICT OF COLUMBIA": "DC", "FLORIDA": "FL", "GEORGIA": "GA", "GUAM": "GU", "HAWAII": "HI",
    "IDAHO": "ID", "ILLINOIS": "IL", "INDIANA": "IN", "IOWA": "IA", "KANSAS": "KS",
    "KENTUCKY": "KY", "LOUISIANA": "LA", "MAINE": "ME", "MARYLAND": "MD", "MASSACHUSETTS": "MA",
    "MICHIGAN": "MI", "MINNESOTA": "MN", "MISSISSIPPI": "MS", "MISSOURI": "MO", "MONTANA": "MT",
    "NEBRASKA": "NE", "NEVADA": "NV", "NEW HAMPSHIRE": "NH", "NEW JERSEY": "NJ",
    "NEW MEXICO": "NM", "NEW YORK": "NY", "NORTH CAROLINA": "NC", "NORTH DAKOTA": "ND",
    "OHIO": "OH", "OKLAHOMA": "OK", "OREGON": "OR", "PENNSYLVANIA": "PA", "PUERTO RICO": "PR",
    "RHODE ISLAND": "RI", "SOUTH CAROLINA": "SC", "SOUTH DAKOTA": "SD", "TENNESSEE": "TN",
    "TEXAS": "TX", "U.S. POSSESSIONS": "UP", "UTAH": "UT", "VERMONT": "VT",
    "VIRGIN ISLANDS": "VI", "VIRGINIA": "VA", "WASHINGTON": "WA", "WEST VIRGINIA": "WV",
    "WISCONSIN": "WI", "WYOMING": "WY",
}
# fmt: on

# The rates file has Connecticut's planning regions, not its counties, and only a total for these.
STATEWIDE = {"CT", "DC", "PR"}
RENAMED = {"LA LASALLELASALLE": "LA LASALLE", "SD SHANNONOGLALALAKO": "SD OGLALALAKOTA"}
NO_RATE_STATES = {"AS", "GU", "UP"}
NO_RATE = {"AK VALDEZCORDOVA", "VI STJOHNSTTHOMAS"}  # split or joined differently in the rates

# Our measure -> the rates file's columns. Two columns: the first over the second.
MEASURES = {
    "admissions": ("IP_CVRD_STAYS_PER_1000_BENES",),
    "snf_discharges": ("SNF_CVRD_STAYS_PER_1000_BENES",),
    "snf_length_of_stay": ("SNF_CVRD_DAYS_PER_1000_BENES", "SNF_CVRD_STAYS_PER_1000_BENES"),
    # Counts visits that end in admission too (methods paper, footnote 9).
    "ed_visits": ("ER_VISITS_PER_1000_BENES",),
    "spend_total": ("TOT_MDCR_PYMT_PC",),
    # Part 2: spending by setting, actual payments per person.
    "spend_inpatient_short_term": ("IP_MDCR_PYMT_PC",),
    "spend_snf": ("SNF_MDCR_PYMT_PC",),
    "spend_outpatient": ("OP_MDCR_PYMT_PC",),
    "spend_home_health": ("HH_MDCR_PYMT_PC",),
    "spend_hospice": ("HOSPC_MDCR_PYMT_PC",),
}
# How much more Medicare pays for the same care there: as paid over standardized (part 2). Context,
# never an adjustment. Named price_<setting>.
PRICES = {
    name: (f"{code}_MDCR_PYMT_PC", f"{code}_MDCR_STDZD_PYMT_PC")
    for name, code in {
        "total": "TOT",
        "inpatient": "IP",
        "snf": "SNF",
        "outpatient": "OP",
        "home_health": "HH",
        "hospice": "HOSPC",
    }.items()
}
_RATIOS = {**MEASURES, **{f"price_{k}": v for k, v in PRICES.items()}}
COLUMNS = sorted({c for v in _RATIOS.values() for c in v})
PEOPLE = "BENES_OM_CNT"


def _unit(state: str, county: str) -> str:
    """The county file cuts names to 20 characters, so both sides are cut there."""
    if state in STATEWIDE:
        return state
    key = f"{state} {re.sub('[^A-Z]', '', county.upper()[:20])}"
    return RENAMED.get(key, key)


def _numbers(d: pl.DataFrame, columns: list[str], path: Path) -> pl.DataFrame:
    """Hidden becomes null. Anything else that isn't a number fails."""
    for c in columns:
        known = d[c].str.replace_all(",", "").cast(pl.Float64, strict=False)
        odd = d.filter(known.is_null() & (pl.col(c) != HIDDEN).fill_null(True))[c].unique()
        if len(odd):
            raise ValueError(f"{path.name}: {c} has unknown values {odd.to_list()[:5]}")
        d = d.with_columns(known.alias(c))
    return d


def read_counties(path: Path, year: int) -> pl.DataFrame:
    """Person-years by ACO and place, counties CMS hides left out."""
    d = pl.read_csv(path, infer_schema=False)
    if (found := set(d["Year"])) != {str(year)}:
        raise ValueError(f"{path.name} covers {sorted(found)}, not {year}")
    d = _numbers(d, ["Tot_AB_Psn_Yrs"], path)
    names = {s.upper() for s in d["State_Name"].unique()}
    if unknown := sorted(s for s in d["State_Name"].unique() if s.upper() not in STATES):
        raise ValueError(f"{path.name}: unknown states {unknown}")
    states = {s: STATES[s] for s in names}
    d = d.with_columns(
        pl.col("State_Name").str.to_uppercase().replace_strict(states).alias("state")
    ).filter(pl.col("Tot_AB_Psn_Yrs").is_not_null())
    units = [_unit(s, c) for s, c in d.select("state", "County_Name").iter_rows()]
    label = pl.col("state") + " " + pl.col("County_Name")
    return (
        d.with_columns(pl.Series("unit", units, dtype=pl.String), label.alias("place"))
        .group_by(pl.col("ACO_ID").alias("aco_id"), "state", "unit")
        .agg(pl.col("Tot_AB_Psn_Yrs").sum().alias("person_years"), pl.col("place").min())
        .with_columns(pl.lit(year, pl.Int64).alias("performance_year"))
        .sort("aco_id", "unit")
    )


def read_rates(path: Path, years: list[int] | tuple[int, ...] = YEARS) -> pl.DataFrame:
    """Use per 1,000 Original Medicare people by place and year, all ages together."""
    keep = ["YEAR", "BENE_GEO_LVL", "BENE_GEO_DESC", "BENE_AGE_LVL", PEOPLE, *COLUMNS]
    d = pl.read_csv(path, infer_schema=False, columns=keep).filter(
        (pl.col("BENE_AGE_LVL") == "All")
        & pl.col("YEAR").is_in([str(y) for y in years])
        & (
            (pl.col("BENE_GEO_LVL") == "County")
            | ((pl.col("BENE_GEO_LVL") == "State") & pl.col("BENE_GEO_DESC").is_in(STATEWIDE))
        )
    )
    # A state's own counties aren't units where the state total is.
    d = d.filter(
        (pl.col("BENE_GEO_LVL") == "State")
        | ~pl.col("BENE_GEO_DESC").str.slice(0, 2).is_in(STATEWIDE)
    )
    units = [_unit(p[:2], p[3:]) for p in d["BENE_GEO_DESC"]]
    d = _numbers(
        d.with_columns(pl.Series("unit", units, dtype=pl.String)), [PEOPLE, *COLUMNS], path
    )
    d = d.with_columns(pl.col("YEAR").cast(pl.Int64).alias("performance_year"))
    if d.height != d.unique(["performance_year", "unit"]).height:
        raise ValueError(f"{path.name}: two places share a name")
    return d.select("performance_year", "unit", PEOPLE, *COLUMNS)


def build(counties: pl.DataFrame, rates: pl.DataFrame, results: pl.DataFrame) -> pl.DataFrame:
    """One row per ACO and year. Coverage is the share of the results file's person-years."""
    key = ["aco_id", "performance_year"]
    total = results.select(*key, pl.col("person_years").alias("total"))
    if stray := sorted(set(counties["aco_id"]) - set(total["aco_id"])):
        raise ValueError(f"not in the results files: {stray[:5]}")
    d = counties.join(
        rates.with_columns(pl.lit(True).alias("matched")),
        on=["performance_year", "unit"],
        how="left",
    )
    none = pl.col("state").is_in(NO_RATE_STATES) | pl.col("unit").is_in(NO_RATE)
    if lost := sorted(d.filter(pl.col("matched").is_null() & ~none)["place"].unique()):
        raise ValueError(f"no county rate for {lost[:5]}")
    d = d.join(total, on=key, how="left", maintain_order="left").sort(*key, "unit")

    py = pl.col("person_years")
    columns: list[pl.Expr] = []
    for name, parts in _RATIOS.items():
        seen = pl.all_horizontal(pl.col(c).is_not_null() for c in parts)
        top = (pl.col(parts[0]) * py).filter(seen).sum()
        bottom = (pl.col(parts[1]) * py if len(parts) > 1 else py).filter(seen).sum()
        label = name if name.startswith("price_") else f"market_{name}"
        columns += [
            pl.when(bottom > 0).then(top / bottom).alias(label),
            (py.filter(seen).sum() / pl.col("total").first()).alias(f"covered_{name}"),
        ]
    known = pl.col(PEOPLE).is_not_null()
    own = (py * (py / pl.col(PEOPLE)).clip(0, 1)).filter(known).sum() / py.filter(known).sum()
    out = d.group_by(key, maintain_order=True).agg(*columns, own.alias("own_share"))
    shares = (
        d.group_by(*key, "state")
        .agg(py.sum())
        .sort(*key, "state")
        .with_columns((py / py.sum().over(key)).alias("share"))
        .group_by(key, maintain_order=True)
        .agg(pl.struct("state", "share").alias("state_shares"))
    )
    return out.join(shares, on=key, how="left", maintain_order="left").sort(key)


def load(raw: Path, sources: list, results: pl.DataFrame) -> pl.DataFrame:
    counties = [
        read_counties(raw / s.filename, int(s.period)) for s in sources if s.kind == "aco_county"
    ]
    rates = next(raw / s.filename for s in sources if s.kind == "county_rates")
    return build(pl.concat(counties), read_rates(rates), results)
