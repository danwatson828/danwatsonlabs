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


def committed() -> dict:
    return json.loads((OUT / "teams.json").read_text())


def test_committed_seasons_are_complete_and_plausible():
    seasons = committed()["seasons"]
    assert set(seasons) == {str(y) for y in range(1999, 2027)}
    for year, s in seasons.items():
        assert len(s["teams"]) == (31 if int(year) < 2002 else 32)
        for t in s["teams"]:
            assert abs(t["strength"]) < 18 and abs(t["scoring"]) < 14
            assert t["fourth"][0] <= t["fourth"][1] and t["kicks"][0] <= t["kicks"][1]
            assert sum(t["record"]) <= 17


def test_teams_have_the_names_records_and_roofs_they_had_then():
    seasons = committed()["seasons"]

    def find(year: int, club: str) -> dict:
        return next(t for t in seasons[str(year)]["teams"] if t["club"] == club)

    assert find(2007, "NE")["record"] == [16, 0, 0]
    assert (find(2007, "LV")["code"], find(2020, "LV")["code"]) == ("OAK", "LV")
    assert (find(2015, "LA")["code"], find(2016, "LA")["code"]) == ("STL", "LA")
    # Only a retractable roof offers a choice.
    choice = {t["code"] for t in seasons["2026"]["teams"] if len(t["roofs"]) == 2}
    assert choice == {"ARI", "ATL", "DAL", "HOU", "IND"}
    assert find(2026, "KC")["roofs"] == ["outdoors"]
    assert find(2026, "DET")["roofs"] == ["dome"]


def test_white_text_reads_on_every_team_color():
    def light(color: str) -> float:
        parts = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
        r, g, b = (c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b

    colors = committed()["colors"]
    assert [c for c, x in colors.items() if 1.05 / (light(x["color"]) + 0.05) < 4.5] == []
