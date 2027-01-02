"""ESPN's WNBA totals turned into the season shape Game to 11's ratings expect."""

from nba.gameto11_export import season_rates
from nba.one_on_one import season_sums, size

NAMES = [
    "points", "offensiveRebounds", "defensiveRebounds", "totalRebounds", "assists", "steals",
    "blocks", "turnovers", "fieldGoalsMade-fieldGoalsAttempted",
    "threePointFieldGoalsMade-threePointFieldGoalsAttempted",
    "freeThrowsMade-freeThrowsAttempted", "fouls",
]  # fmt: skip


def _stats(*rows):
    season = {"year": 2025}
    return {"categories": [
        {"name": "averages", "names": ["gamesPlayed", "avgMinutes"],
         "statistics": [{"season": season, "stats": [g, m]} for g, m, _ in rows]},
        {"name": "totals", "names": NAMES,
         "statistics": [{"season": season, "stats": t} for _, _, t in rows]},
    ]}  # fmt: skip


TOTALS = [
    "1,000",
    "40",
    "160",
    "200",
    "100",
    "36",
    "20",
    "80",
    "360-800",
    "80-200",
    "200-250",
    "72",
]


def test_rates_match_the_totals():
    s = season_sums(_stats(("40", "30.0", TOTALS)), 2025)
    r = season_rates(s)
    assert s["min"] == 1200 and s["pts"] == 1000
    assert r["two_pct"] == ((360 - 80) / 600, 600)
    assert r["ft_pct"][0] == 0.8 and r["three"] == (80, 200)
    assert r["stl"] == (36 * 36 / 1200, 40)
    assert r["tov_ratio"][0] == 80 / (800 + 0.44 * 250 + 100 + 80)


def test_a_traded_player_uses_the_whole_season():
    half = ["400", *TOTALS[1:]]
    s = season_sums(_stats(("15", "28.0", half), ("40", "30.0", TOTALS)), 2025)
    assert s["g"] == 40 and s["pts"] == 1000


def test_a_season_she_missed_is_none():
    assert season_sums(_stats(("40", "30.0", TOTALS)), 2024) is None


def test_size():
    assert size({"displayHeight": "6' 4\"", "displayWeight": "195 lbs"}) == (76, 195)
    assert size({}) == (None, None)
