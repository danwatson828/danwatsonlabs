"""Build the clean ACO dataset from pinned CMS files.

uv run python -m aco.build   # after aco.download; writes <repo>/data/aco
"""

import hashlib
import json
import sys
from datetime import date
from itertools import groupby
from pathlib import Path

import polars as pl

from aco import market, normalize, quality, returning, schemas
from aco.download import LOCK, RAW, PinError
from aco.results import read_results
from aco.sources import Source, load_sources

OUT = Path(__file__).parents[2] / "data" / "aco"
ANALYZE_OUTPUTS = (
    "model_results.json",
    "case_mix.json",
    "market.json",
    "savings_sources.json",
    "renewal.json",
)
SERVICE_AREA_YEARS = ("2022", "2023", "2024", "2025")  # results files carry no state from 2022
Missing = dict[tuple[str, str, str], str]  # (period, aco_id, field) -> reason


def _dtypes() -> dict[str, pl.DataType]:
    kinds = {n: k for p in schemas.PERIODS for n, (_, k) in schemas.columns(p).items()}
    by_kind = {"text": pl.String, "flag": pl.Boolean, "date": pl.Date}
    out = {n: by_kind.get(kinds.get(n, "number"), pl.Float64) for n in normalize.OUTPUT_FIELDS}
    out |= {n: pl.String for n in ("aco_id", "period", "quality_regime", "track", "source_file")}
    out |= {n: pl.Int64 for n in ("performance_year", "months")}
    return out | {n: pl.List(pl.String) for n in ("beneficiary_states", "service_area_states")}


def verify_inputs(raw: Path) -> dict[str, str]:
    """The build reads only files that match their pins."""
    lock = json.loads(LOCK.read_text())
    used: dict[str, str] = {}
    for source in load_sources():
        if source.kind == "roster" and source.period not in SERVICE_AREA_YEARS:
            continue
        path = raw / source.filename
        if not path.exists():
            raise PinError(f"{path.name} is missing; run aco.download")
        sha = hashlib.sha256(path.read_bytes()).hexdigest()
        if sha != lock[source.id]["sha256"]:
            raise PinError(f"{path.name} does not match its pin; run aco.download")
        used[source.id] = sha
    return used


def load(raw: Path) -> tuple[list[dict], Missing]:
    sources = load_sources()
    crosswalk = normalize.read_crosswalk(
        raw / next(s.filename for s in sources if s.kind == "crosswalk")
    )
    areas = {
        (s.period, aco_id): area
        for s in sources
        if s.kind == "roster" and s.period in SERVICE_AREA_YEARS
        for aco_id, area in normalize.read_roster(raw / s.filename).items()
    }
    rows: list[dict] = []
    missing: Missing = {}
    for s in sources:
        if s.kind != "results":
            continue
        result = read_results(raw / s.filename, s.period)
        if result.new_columns:
            print(f"warning: {s.filename} has new columns {result.new_columns}", file=sys.stderr)
        ids = {}
        for r in result.rows:
            clean = normalize.normalize_row(r, crosswalk, areas)
            ids[clean["raw_aco_id"]] = clean["aco_id"]
            rows.append(clean)
        for (raw_id, name), reason in result.missing.items():
            if name in normalize.OUTPUT_FIELDS:
                missing[(s.period, ids[raw_id], name)] = reason
    return rows, missing


def check_unique(rows: list[dict]) -> None:
    seen = set()
    for r in rows:
        key = (r["aco_id"], r["period"])
        if key in seen:
            raise ValueError(f"duplicate ACO and period: {key}")
        seen.add(key)


def aco_table(rows: list[dict]) -> list[dict]:
    """One row per ACO_ID. An ACO that returns under a new ID is a separate row."""
    out = []
    ordered = sorted(rows, key=lambda r: (r["aco_id"], r["period"]))
    for aco_id, group in groupby(ordered, key=lambda r: r["aco_id"]):
        group = list(group)
        names = []
        for name, run in groupby(group, key=lambda r: r["aco_name"]):
            names.append({"name": name, "from_period": next(run)["period"]})
        legacy = next((r["raw_aco_id"] for r in group if r["raw_aco_id"] != aco_id), None)
        out.append(
            {
                "aco_id": aco_id,
                "legacy_id": legacy,
                "aco_name": group[-1]["aco_name"],
                "first_year": group[0]["performance_year"],
                "last_year": group[-1]["performance_year"],
                "names": names,
            }
        )
    return out


def _json(path: Path, value: object) -> None:
    def default(v):
        if isinstance(v, date):
            return v.isoformat()
        raise TypeError(type(v))

    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(value, default=default, separators=(",", ":"), ensure_ascii=False)
    path.write_text(text + "\n")


def load_quality(raw: Path) -> list[dict]:
    return [
        row
        for s in load_sources()
        if s.kind == "results" and s.period in quality.PERIODS
        for row in quality.read_quality(raw / s.filename, s.period)
    ]


def write_quality(measures: list[dict], out: Path) -> pl.DataFrame:
    strings = ("period", "aco_id", "column", "measure", "collection_type", "reason")
    table = pl.DataFrame(
        measures, schema_overrides={n: pl.String for n in strings} | {"value": pl.Float64}
    ).sort("period", "column", "aco_id")
    table.write_parquet(out / "quality_measure.parquet")
    for period in quality.PERIODS:
        d = table.filter(pl.col("period") == period)
        ids = sorted(d["aco_id"].unique())
        data: dict[str, list] = {"aco_id": ids}
        for column in quality.columns(period):
            values = d.filter(pl.col("column") == column)
            by_id = dict(zip(values["aco_id"], values["value"], strict=True))
            data[column] = [by_id[i] for i in ids]
        _json(out / "json" / "quality" / f"{period}.json", data)
    names = {
        m: {
            "name": d.name,
            "lower_is_better": d.lower_is_better,
            "unit": "rate" if d.kind == "number" else "percent_or_score",
        }
        for m, d in quality.MEASURES.items()
    }
    _json(out / "json" / "quality" / "measures.json", names)
    return table


def citations(period: str) -> dict[str, str]:
    """The CMS column or columns behind each clean field in one results file."""
    found = {f: column for f, (column, _) in schemas.columns(period).items()}
    if period == "2013":
        parts = [found["earned_savings_2013"], found["owed_losses_2013"]]
        found["earned_savings_loss"] = ", ".join(parts)
    return {f: c for f, c in found.items() if f in normalize.OUTPUT_FIELDS}


def write(
    rows: list[dict],
    missing: Missing,
    out: Path,
    inputs: dict[str, str],
    measures: list[dict] | None = None,
    areas: list[Source] | None = None,
    raw: Path = RAW,
) -> None:
    check_unique(rows)
    rows = sorted(rows, key=lambda r: (r["period"], r["aco_id"]))
    acos = aco_table(rows)
    status = [
        {"period": p, "aco_id": a, "field": f, "reason": why}
        for (p, a, f), why in sorted(missing.items())
    ]
    out.mkdir(parents=True, exist_ok=True)
    names = pl.List(pl.Struct({"name": pl.String, "from_period": pl.String}))
    tables = {
        "aco_year": pl.DataFrame(rows, schema=_dtypes()),
        "aco": pl.DataFrame(acos, schema_overrides={"legacy_id": pl.String, "names": names}),
        "value_status": pl.DataFrame(status),
    }
    for name, table in tables.items():
        table.write_parquet(out / f"{name}.parquet")

    if measures:
        tables["quality_measure"] = write_quality(measures, out)
    if areas:
        tables["aco_market"] = market.load(raw, areas, tables["aco_year"])
        tables["aco_market"].write_parquet(out / "aco_market.parquet")
        tables["county_spend"] = returning.load(raw, areas)
        tables["county_spend"].write_parquet(out / "county_spend.parquet")

    # App files: one per period, columnar, plus the ACO index.
    _json(out / "json" / "acos.json", acos)
    for period, group in groupby(rows, key=lambda r: r["period"]):
        group = list(group)
        columns = {f: [r[f] for r in group] for f in normalize.OUTPUT_FIELDS}
        columns = {f: v for f, v in columns.items() if any(x is not None for x in v)}
        _json(out / "json" / f"{period}.json", columns)

    _json(out / "json" / "fields.json", {p: citations(p) for p in schemas.PERIODS})
    reasons: dict = {}
    for r in status:
        by_reason = reasons.setdefault(r["period"], {}).setdefault(r["field"], {})
        by_reason.setdefault(r["reason"], []).append(r["aco_id"])
    _json(out / "json" / "missing.json", reasons)

    manifest = {
        "inputs": dict(sorted(inputs.items())),
        "rows": {n: t.height for n, t in tables.items()},
        "outputs": {
            str(p.relative_to(out)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(out.rglob("*"))
            # analyze.py and renewal.py own these; model_results.json records the dataset hash.
            if p.is_file() and p.name not in ("manifest.json", *ANALYZE_OUTPUTS)
        },
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


def main() -> int:
    try:
        inputs = verify_inputs(RAW)
        rows, missing = load(RAW)
        write(rows, missing, OUT, inputs, load_quality(RAW), load_sources())
    except (PinError, ValueError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(f"wrote {len(rows)} rows to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
