"""The committed dataset in data/aco. No raw files needed, so this runs in CI.

Golden totals: CMS PY2024 (July 2026 revision) and PY2025 results files; net program savings
reproduce CMS's published $2.5 billion for PY2025 (PY2025 fact sheet, docs/data/aco-sources.md).
"""

import json
import re

import polars as pl
import pytest

from aco.download import RAW

OUT = RAW.parents[3] / "data" / "aco"
CONTACT = re.compile(r"@|\(?\b\d{3}\)?[-. ]+\d{3}[-. ]\d{4}\b")
YEARS = pl.read_parquet(OUT / "aco_year.parquet")


@pytest.mark.parametrize(
    ("period", "rows"),
    [
        ("2013", 220),
        ("2014", 333),
        ("2015", 392),
        ("2016", 432),
        ("2017", 472),
        ("2018", 548),
        ("2019", 475),
        ("2019A", 205),
        ("2020", 513),
        ("2021", 475),
        ("2022", 482),
        ("2023", 453),
        ("2024", 476),
        ("2025", 472),
    ],
)
def test_row_counts(period, rows):
    assert YEARS.filter(pl.col("period") == period).height == rows


@pytest.mark.parametrize(
    ("period", "earned", "owing", "owed", "net_to_medicare"),
    [("2024", 360, 16, -19_966_437, 2_491_835_204), ("2025", 379, 13, -22_696_987, 2_514_662_522)],
)
def test_golden_totals(period, earned, owing, owed, net_to_medicare):
    df = YEARS.filter(pl.col("period") == period)
    pay = df["earned_savings_loss"]
    assert ((pay > 0).sum(), (pay < 0).sum()) == (earned, owing)
    assert pay.filter(pay < 0).sum() == owed
    assert df["benchmark_minus_expenditure"].sum() - pay.sum() == net_to_medicare


def test_no_contact_details_in_any_output():
    """Roster files carry named contacts, emails and phones; none may be published."""
    for path in OUT.rglob("*.json"):
        if path.name != "manifest.json":
            assert not CONTACT.search(path.read_text()), path
    for path in OUT.glob("*.parquet"):
        for row in pl.read_parquet(path).iter_rows():
            for value in row:
                parts = value if isinstance(value, list) else [value]
                assert not any(isinstance(v, str) and CONTACT.search(v) for v in parts), path


def test_json_matches_parquet():
    assert {p.stem for p in (OUT / "json").glob("20*.json")} == set(YEARS["period"])
    for path in (OUT / "json").glob("20*.json"):
        data = json.loads(path.read_text())
        df = YEARS.filter(pl.col("period") == path.stem)
        for name in ("aco_id", "benchmark_minus_expenditure", "earned_savings_loss"):
            assert data[name] == df[name].to_list(), (path.stem, name)
