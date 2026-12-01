import csv
import re
from pathlib import Path

TEMPLATE = Path(__file__).parents[1] / "nba" / "contracts_template.csv"
COLUMNS = ["team", "player", "season", "salary", "guarantee_status", "option_type"]
GUARANTEE = {"guaranteed", "partial", "non_guaranteed"}
OPTIONS = {"none", "player", "team", "early_termination"}


def rows() -> list[dict[str, str]]:
    with TEMPLATE.open(newline="") as f:
        return list(csv.DictReader(f))


def test_header():
    with TEMPLATE.open(newline="") as f:
        assert next(csv.reader(f)) == COLUMNS


def test_rows_are_valid():
    data = rows()
    assert data, "template should include example rows"
    for row in data:
        assert re.fullmatch(r"[A-Z]{3}", row["team"])
        assert re.fullmatch(r"\d{4}-\d{2}", row["season"])
        start, end = row["season"].split("-")
        assert int(end) == (int(start) + 1) % 100
        assert row["salary"].isdigit() and int(row["salary"]) > 0
        assert row["guarantee_status"] in GUARANTEE
        assert row["option_type"] in OPTIONS


def test_one_row_per_player_season():
    keys = [(r["player"], r["season"]) for r in rows()]
    assert len(keys) == len(set(keys))
