"""Team strength read back out of point spreads, and the committed team file."""

import json

import polars as pl
import pytest

from nfl.export_web import OUT
from nfl.teams import strengths


def test_recovers_the_strengths_behind_the_lines():
    true, edge = {"A": 6.0, "B": 0.0, "C": -6.0}, 2.0
    rows = [
        {
            "week": week, "home_team": h, "away_team": a,
            "location": "Neutral" if week % 5 == 0 else "Home",
            "spread_line": true[h] - true[a] + (0 if week % 5 == 0 else edge),
            "total_line": 44.0 + (3 if "A" in (h, a) else 0),
        }
        for week in range(1, 31) for h in true for a in true if h != a
    ]  # fmt: skip
    got = strengths(pl.DataFrame(rows))
    teams = got["teams"]
    assert got["home_edge"] == pytest.approx(edge, abs=0.1)
    assert teams["A"]["strength"] - teams["C"]["strength"] == pytest.approx(12, abs=0.3)
    assert teams["A"]["scoring"] > teams["B"]["scoring"]


def test_committed_teams_are_complete_and_plausible():
    body = json.loads((OUT / "teams.json").read_text())
    teams = body["teams"]
    assert len({t["code"] for t in teams}) == 32
    assert abs(sum(t["strength"] for t in teams)) < 5
    for t in teams:
        assert abs(t["strength"]) < 15 and abs(t["scoring"]) < 12
        assert t["fourth"][0] <= t["fourth"][1] and t["kicks"][0] <= t["kicks"][1]
        assert sum(t["record"]) <= 17


def test_white_text_reads_on_every_team_color():
    def light(color: str) -> float:
        parts = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
        r, g, b = (c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b

    teams = json.loads((OUT / "teams.json").read_text())["teams"]
    dim = [t["code"] for t in teams if 1.05 / (light(t["color"]) + 0.05) < 4.5]
    assert dim == []
