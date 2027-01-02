"""The roster-fit check (docs/evals/team-fit-v0.md) uses only earlier seasons."""

import json

from nba import fit_check


def season(year: int, **over) -> dict:
    keys = ["gp", "pts", "fgm", "fga", "fta", "ftm", "fg3m", "ast"]
    keys += ["oreb", "dreb", "blk", "stl", "tov", "pf"]
    return {**dict.fromkeys(keys, 100), "min": 1000, "season": year, "team": "BOS", **over}


def test_a_player_is_described_without_the_season_being_forecast():
    past = {"seasons": [season(2024), season(2025)]}
    with_target = {"seasons": [*past["seasons"], season(2026, pts=9999)]}
    assert fit_check.before(with_target, 2026) == fit_check.before(past, 2026)


def test_recent_seasons_count_more():
    p = {"seasons": [season(2024, ast=0), season(2025, ast=100)]}
    # 3-2-1 weights: last season counts 3, the one before 2.
    assert fit_check.before(p, 2026)["ast"] == 36 * 3 * 100 / (5 * 1000)


def test_committed_results_cover_every_model():
    saved = json.loads(fit_check.OUT.read_text())
    assert saved["teamSeasons"] == 420
    base, *rest = saved["models"]
    assert base["gap"] == 0
    assert all(m["low"] <= m["gap"] <= m["high"] for m in rest)
