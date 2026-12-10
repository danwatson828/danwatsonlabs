import json
import math
import random

import duckdb
import pytest

from nba.gameto11_export import (
    MENTAL_SOURCES,
    MOVES,
    Imputer,
    ResidualModel,
    assign_slugs,
    award_prior,
    blend_weight,
    confidence,
    era_for,
    estimated_athletic,
    estimated_reach,
    export,
    features,
    infer_position,
    league_bodies,
    peak_window,
    pin_three,
    read_curated,
    read_mental,
    read_teams,
    season_rates,
    shrink_three,
    team_for,
    usual_opponents,
    weighted_mean_sd,
)


def season(**kw):
    """One player-season's sums, every stat recorded in every game, with minutes."""
    s = {
        "player_id": 1,
        "season": 2000,
        "g": 80,
        "min": 2400.0,
        "g_min": 80,
        "pts": 1600.0,
        "fgm_fga": 600.0,
        "ftm_fta": 300.0,
        "fta_fga": 400.0,
        "fg3a_fga": 100.0,
        "fg3m_fga": 35.0,
        "tov_den": 2000.0,
        "fga": 1300.0,
        "g_fga": 80,
        "fta": 400.0,
        "g_fta": 80,
        "fg3a": 100.0,
        "g_fg3a": 80,
        "fg3m": 35.0,
        "tov": 200.0,
        "g_tov": 80,
        "usage": 1476.0,
    }
    for stat, total in (
        ("oreb", 100),
        ("dreb", 300),
        ("stl", 90),
        ("blk", 40),
        ("pf", 200),
        ("ast", 250),
    ):
        s.update(
            {
                stat: float(total),
                f"g_{stat}": 80,
                f"{stat}_m": float(total),
                f"min_{stat}": 2400.0,
                f"g_m_{stat}": 80,
            }
        )
    s.update({"g_usage": 80, "usage_m": 1476.0, "min_usage": 2400.0, "g_m_usage": 80})
    s.update(kw)
    return s


def test_rates_use_only_recorded_games():
    r = season_rates(season())
    assert r["two_pct"] == pytest.approx(((600 - 35) / (1300 - 100), 1200))
    assert r["ft_pct"] == pytest.approx((300 / 400, 400))
    assert r["stl"] == pytest.approx((36 * 90 / 2400, 80))
    # Steals not recorded: no rate at all, never a zero.
    assert (
        season_rates(season(stl=0.0, g_stl=0, stl_m=None, min_stl=None, g_m_stl=0))["stl"] is None
    )


def test_rates_fall_back_to_per_game_without_minutes():
    r = season_rates(season(g_m_blk=10, min_blk=300.0, blk_m=5.0))
    assert r["blk"] == pytest.approx((40 / 80, 80))


def test_no_three_point_rate_before_the_line():
    assert season_rates(season(season=1975, fg3a=None, fg3m=None))["three"] is None


def test_weighted_mean_and_sd():
    mean, sd = weighted_mean_sd([(1.0, 1), (3.0, 1), (1.0, 1), (3.0, 1), (2.0, 2)])
    assert mean == pytest.approx(2.0)
    assert sd == pytest.approx(math.sqrt(4 / 6))
    assert weighted_mean_sd([(1.0, 1)] * 4) is None  # too few peers


def test_blend_and_shrink():
    assert blend_weight(0, 25) == 0
    assert blend_weight(25, 25) == 0.5
    assert shrink_three(0, 0, 0.35) == pytest.approx(0.35)
    assert shrink_three(450, 1000, 0.35, k=300) == pytest.approx((450 + 105) / 1300)


def test_peak_is_the_best_three_consecutive_seasons():
    ss = [
        {"season": 1990 + i, "z": {"gmsc": z}, "min": 2000, "g_min": 80, "g": 80}
        for i, z in enumerate([0, 1, 2, 2.5, 2, 0])
    ]
    assert [s["season"] for s in peak_window(ss)] == [1992, 1993, 1994]
    assert peak_window(ss[:2]) == ss[:2]


def test_confidence_rules():
    body = {"heightIn": {"src": "db"}, "weightLb": {"src": "db"}}
    good = {k: {"w": 0.9} for k in ("finishing", "midrange", "three", "hands")}
    assert confidence(good, body) == "solid"
    assert confidence({**good, "three": {"w": 0.6}}, body) == "some-gaps"
    assert confidence(good, {**body, "heightIn": {"src": "imputed"}}) == "some-gaps"
    assert confidence({**good, "midrange": {"w": 0.4}}, body) == "thin"
    three_low = {**good, "three": {"w": 0.1}, "hands": {"w": 0.1}, "x": {"w": 0.2}}
    assert confidence(three_low, body) == "thin"


def test_slugs_add_the_debut_season_on_a_clash():
    players = [
        {"player_id": 1, "name": "Bobby Jones", "debut": 1974},
        {"player_id": 2, "name": "Bobby Jones", "debut": 2006},
        {"player_id": 3, "name": "Nikola Jokić", "debut": 2015},
        {"player_id": 4, "name": "Michael Jordan", "debut": 1984},
    ]
    slugs = assign_slugs(players, {"Michael Jordan": {"slug": "jordan"}})
    assert slugs == {1: "bobby-jones-1974", 2: "bobby-jones-2006", 3: "nikola-jokic", 4: "jordan"}


def test_small_helpers():
    assert infer_position(None, 74) == "G" and infer_position(None, 84) == "C"
    assert infer_position("F-C", 74) == "F-C"
    # The database lists some big men as guards: height wins when it contradicts the label.
    assert infer_position("G", 86) == "C"  # Dikembe Mutombo
    assert infer_position("G", 81) == "F"
    assert infer_position("G-F", 80) == "G-F"
    assert infer_position("C", 75) == "G"
    assert era_for(1950) == "before-the-shot-clock" and era_for(1990) == "three-point-line"
    assert 100 < estimated_reach(78, 82) < 108
    mix = pin_three({"rim": 0.3, "post": 0.1, "floater": 0.1, "mid": 0.3, "three": 0.2}, 0.4)
    assert mix["three"] == pytest.approx(0.4, abs=0.02)
    assert sum(mix.values()) == pytest.approx(1, abs=0.005)


def test_estimated_athleticism_lifts_better_players():
    # Hand-rated stars sat 19-26 points above the formula until it counted Game Score (0.4.0).
    z = {"usage": 1.0, "stl": 0.5, "blk": 0.0, "oreb": 0.0, "dreb": 0.0, "ast": 0.5}
    plain = estimated_athletic(80, 215, z)
    star = estimated_athletic(80, 215, {**z, "gmsc": 2.0})
    for k in plain:
        assert star[k] == pytest.approx(plain[k] + 18, abs=0.11)


def test_estimated_handle_favors_small_playmakers():
    guard = estimated_athletic(74, 190, {"ast": 1.5, "usage": 1.0})["handle"]
    center = estimated_athletic(84, 260, {"ast": -1.0, "usage": 0.0})["handle"]
    assert guard > 70 > 50 > 30 > center


def test_usual_opponents_average_each_era_and_position_without_featured():
    def prof(pos, height, featured=False, era="a"):
        body = {"heightIn": {"v": height}, "handle": {"v": 50.0}}
        w = {"era": era}
        return {"position": pos, "featured": featured, "body": body, "peak": w, "career": w}

    out = usual_opponents(
        [prof("G", 74), prof("G-F", 76), prof("C", 84), prof("C", 90, featured=True)]
    )
    assert out[("a", "G")]["heightIn"] == 75.0  # G and G-F share the first letter
    assert out[("a", "C")]["heightIn"] == 84.0  # the featured center is left out
    # A featured player alone in his era still gets an opponent: that era's average.
    out = usual_opponents([prof("G", 74), prof("F", 80, featured=True, era="b")])
    assert out[("b", "F")]["heightIn"] == 74.0


def test_league_bodies_average_every_position_in_each_era_without_featured():
    def prof(pos, height, featured=False, era="a"):
        body = {"heightIn": {"v": height}}
        w = {"era": era}
        return {"position": pos, "featured": featured, "body": body, "peak": w, "career": w}

    out = league_bodies([prof("G", 74), prof("C", 84), prof("C", 90, featured=True)])
    assert out["a"]["heightIn"] == 79.0  # every position counts; the featured center doesn't
    # A featured player alone in his era still gets one: the average of everyone.
    out = league_bodies([prof("G", 74), prof("C", 84), prof("F", 80, featured=True, era="b")])
    assert out["b"]["heightIn"] == 79.0


def test_curated_file_is_valid():
    curated = read_curated()
    assert len({c["slug"] for c in curated.values()}) == len(curated)
    for name, c in curated.items():
        assert c["source"], name
        assert sum(c["shotMix"].values()) == pytest.approx(1, abs=0.011), name
        assert len(c["signatureMoves"]) <= 3
        for m in c["signatureMoves"]:
            assert m["move"] in MOVES and m["label"], name
        for v in c["athletic"].values():
            assert 0 <= v <= 100
    # One player has a skill boost (PRD, "Scalabrine").
    assert [n for n, c in curated.items() if c["skillBoost"]] == ["Brian Scalabrine"]


def test_teams_file_is_valid():
    teams = read_teams()
    by_franchise = {}
    for t in teams:
        assert t["primary"].startswith("#") and len(t["primary"]) == 7
        by_franchise.setdefault(t["franchise"], []).append((t["from_season"], t["to_season"]))
    for spans in by_franchise.values():
        spans.sort()
        for (_, end), (start, _) in zip(spans, spans[1:], strict=False):
            assert start == end + 1  # no gaps or overlaps between names
    assert team_for(teams, "GSW", 1962)["name"] == "San Francisco Warriors"
    assert team_for(teams, "OKC", 1990)["name"] == "Seattle SuperSonics"


def test_mental_file_is_valid():
    import csv

    from nba.gameto11_export import DATA

    mental = read_mental()
    index = {p["slug"]: p for p in json.loads((DATA / "index.json").read_text())["index"]}
    for slug, m in mental.items():
        assert slug in index and index[slug]["name"] == m["_name"], slug
        for k in ("competitiveness", "clutch", "aura"):
            assert 0 <= m[k] <= 100, slug
        assert 0 < len(m["note"]) <= 110, slug
        assert m["_sources"] and set(m["_sources"]) <= MENTAL_SOURCES, slug
    # Every legend and every featured player is rated (ADR-013).
    with (DATA / "legends.csv").open() as f:
        legends = {row["slug"] for row in csv.DictReader(f)}
    featured = {c["slug"] for c in read_curated().values()}
    assert legends | featured <= set(mental)


@pytest.fixture
def tiny_db():
    """A made-up league: 40 players over six seasons, every stat recorded from 1980 on."""
    rnd = random.Random(7)
    con = duckdb.connect(":memory:")
    con.execute("CREATE TABLE v_teams (team_id INT, abbreviation TEXT)")
    con.execute("INSERT INTO v_teams VALUES (1, 'BOS'), (2, 'LAL')")
    con.execute(
        "CREATE TABLE v_players (player_id INT, full_name TEXT, position TEXT,"
        " height_inches INT, weight_lbs INT, jersey_number TEXT)"
    )
    con.execute(
        "CREATE TABLE v_player_games (player_id INT, season INT, game_type TEXT, is_dnp BOOL,"
        " team_id INT, minutes_recorded BOOL, minutes_played DOUBLE, pts INT, fgm INT, fga INT,"
        " ftm INT, fta INT, fg3m INT, fg3a INT, reb INT, ast INT, pf INT, oreb INT, dreb INT,"
        " stl INT, blk INT, turnover INT)"
    )
    rows = []
    for pid in range(1, 41):
        h = 72 + pid % 14
        con.execute(
            "INSERT INTO v_players VALUES (?, ?, ?, ?, ?, ?)",
            [
                pid,
                f"Player {pid}",
                "G" if h < 77 else "F" if h < 82 else "C",
                h,
                180 + 4 * (h - 72),
                str(pid),
            ],
        )
        skill = rnd.gauss(0, 1)
        for season in range(1976, 1982):
            for _ in range(60):
                fga = max(1, int(rnd.gauss(12 + 2 * skill, 3)))
                fgm = sum(rnd.random() < 0.45 + 0.03 * skill for _ in range(fga))
                fta = rnd.randint(0, 8)
                ftm = sum(rnd.random() < 0.75 for _ in range(fta))
                fg3a = rnd.randint(0, 3) if season >= 1979 else None
                fg3m = sum(rnd.random() < 0.33 for _ in range(fg3a)) if fg3a is not None else None
                oreb, dreb = rnd.randint(0, 4), rnd.randint(0, 8)
                split = season >= 1980
                rows.append(
                    (
                        pid,
                        season,
                        "regular",
                        False,
                        1 + pid % 2,
                        True,
                        30.0,
                        2 * fgm + ftm + (fg3m or 0),
                        fgm,
                        fga,
                        ftm,
                        fta,
                        fg3m,
                        fg3a,
                        oreb + dreb,
                        rnd.randint(0, 8),
                        rnd.randint(0, 5),
                        oreb if split else None,
                        dreb if split else None,
                        rnd.randint(0, 3) if split else None,
                        rnd.randint(0, 2) if split else None,
                        rnd.randint(0, 4) if split else None,
                    )
                )
    con.executemany(f"INSERT INTO v_player_games VALUES ({', '.join('?' * 22)})", rows)
    return con


def test_export_end_to_end(tiny_db, tmp_path, monkeypatch):
    import nba.gameto11_export as ex

    monkeypatch.setattr(ex, "POOL_GAMES", 200)
    curated = {
        "Player 3": {
            **next(iter(read_curated().values())),
            "slug": "three",
            "aliases": ["p3"],
            "skillBoost": 0,
        }
    }
    mental = {"three": {"competitiveness": 90, "clutch": 40, "aura": 70, "src": "x", "_n": 1}}
    meta = export(
        tiny_db,
        tmp_path / "a",
        "f" * 64,
        "2026-12-08",
        curated=curated,
        teams=read_teams(),
        mental=mental,
    )
    assert meta["players"] == 40
    index = json.loads((tmp_path / "a" / "index.json").read_text())
    assert index["dataVersion"] == f"2026-12-08.{index['dataSha256'][:6]}"
    assert {e["slug"] for e in index["index"]} >= {"three", "player-1"}
    p = json.loads((tmp_path / "a" / "players" / "player-1.json").read_text())
    for window in ("peak", "career"):
        r = p[window]["ratings"]
        assert set(r) == {
            "finishing",
            "midrange",
            "three",
            "creation",
            "ballSecurity",
            "offReb",
            "defReb",
            "hands",
            "rimProtection",
            "onBallDefense",
            "foulDraw",
            "foulProne",
        }
        assert all(set(v) == {"z", "sd", "w", "src"} for v in r.values())
    assert len(p["peak"]["seasons"]) == 2 and p["peak"]["seasons"][1] - p["peak"]["seasons"][0] == 2
    # Steals weren't recorded before 1980, so a 1976-81 career leans on the imputation.
    assert p["career"]["coverage"]["stl"] == pytest.approx(2 / 6, abs=0.01)
    assert p["career"]["ratings"]["hands"]["w"] < 0.9
    three = json.loads((tmp_path / "a" / "players" / "three.json").read_text())
    assert three["featured"] is True
    # Mental ratings ride along without their bookkeeping; an unrated player has none.
    assert three["mental"] == {"competitiveness": 90, "clutch": 40, "aura": 70, "src": "x"}
    assert "mental" not in p

    # Same database, same output, byte for byte.
    same = export(
        tiny_db,
        tmp_path / "b",
        "f" * 64,
        "2026-12-08",
        curated=curated,
        teams=read_teams(),
        mental=mental,
    )
    for f in (tmp_path / "a" / "players").iterdir():
        assert f.read_bytes() == (tmp_path / "b" / "players" / f.name).read_bytes()
    assert same["dataSha256"] == meta["dataSha256"]
    # A hand-kept rating changes the data version, even on the same snapshot (ADR-012).
    mental["three"]["clutch"] = 41
    again = export(
        tiny_db,
        tmp_path / "c",
        "f" * 64,
        "2026-12-08",
        curated=curated,
        teams=read_teams(),
        mental=mental,
    )
    assert again["dataSha256"] != meta["dataSha256"]


def test_index_stars_legends_but_not_a_player_featured_for_fun():
    from nba.gameto11_export import index_entry

    def prof(featured, boost=None):
        w = {"confidence": "solid"}
        p = {"slug": "x", "aliases": [], "name": "X", "years": [2001, 2011], "position": "F"}
        p |= {"teams": [], "featured": featured, "peak": w}
        return p | ({"skillBoost": boost} if boost else {})

    assert index_entry(prof(True))["legend"] is True
    assert index_entry(prof(True, 4.5))["legend"] is False
    assert index_entry(prof(False))["legend"] is False
    # A Hall of Famer is a legend without being featured; a boost still isn't.
    assert index_entry(prof(False), frozenset({"x"}))["legend"] is True
    assert index_entry(prof(True, 4.5), frozenset({"x"}))["legend"] is False


def test_every_legend_is_in_the_index_with_a_reason():
    import csv

    from nba.gameto11_export import DATA

    index = {p["slug"]: p for p in json.loads((DATA / "index.json").read_text())["index"]}
    with (DATA / "legends.csv").open() as f:
        rows = list(csv.DictReader(f))
    assert len(rows) > 200
    for row in rows:
        assert row["slug"] in index, row["slug"]
        assert index[row["slug"]]["name"] == row["name"]
        assert row["why"].startswith(("Naismith Hall of Fame, ", "All-time top 200"))
        assert index[row["slug"]]["legend"] is True, row["slug"]


def test_a_boosted_player_card_shows_estimated_athleticism():
    from nba.gameto11_export import estimated_athletic

    # Every estimate is on the 0-100 scale and well short of the curated 99s.
    est = estimated_athletic(81, 235, {"usage": -0.5, "gmsc": -0.3})
    assert set(est) == {"firstStep", "lateralQuickness", "vertical", "strength", "handle"}
    assert all(5 <= v < 70 for v in est.values())


def test_awards_that_did_not_exist_yet_are_not_evidence():
    # Bill Russell: one All-Defensive team in his only season with the award (1968-69).
    russell = list(range(1956, 1969))
    assert award_prior(1, 0, russell) == pytest.approx(min(2.5, 0.35 * 13))
    # Kareem, every season eligible: 11 All-Defensive teams count as 11.
    kareem = list(range(1969, 1989))
    assert award_prior(11, 0, kareem) == pytest.approx(min(2.5, 0.35 * 11))
    # No eligible season, no evidence either way.
    assert award_prior(0, 0, [1950, 1951]) == 0
    # Without seasons, counts are taken as they are.
    assert award_prior(2, 1) == pytest.approx(0.35 * 2 + 0.8)


def test_residual_model_corrects_the_line_where_there_is_data_and_keeps_it_past_the_edge():
    """ADR-016: neighbors and trees fix ridge's misses inside the data. Far outside it (a
    Russell or a Wilt) they'd only copy the edge of the data, so the line stands alone."""
    import numpy as np

    rng = np.random.default_rng(0)
    x = rng.normal(size=(2000, 2))
    y = x[:, 0] + np.sin(3 * x[:, 1]) + rng.normal(scale=0.1, size=2000)
    m = ResidualModel().fit(x, y)
    inside = np.array([[0.0, 0.5]])
    assert m.trust(inside)[0] == 1.0
    assert abs(m.predict(inside)[0] - np.sin(1.5)) < 0.15  # ridge alone says about 0
    outside = np.array([[9.0, 0.5]])
    assert m.trust(outside)[0] == 0.0
    assert m.predict(outside)[0] == pytest.approx(m.linear.predict(outside)[0])


def test_imputer_never_shrinks_a_season_toward_a_prior_that_saw_it():
    """A season the imputer trained on gets its out-of-fold prediction, not its own value."""
    import numpy as np

    rng = np.random.default_rng(1)
    seasons = []
    for i in range(300):
        z = {"pts": float(rng.normal()), "ft_pct": float(rng.normal())}
        z["blk"] = 0.5 * z["pts"] + float(rng.normal())
        seasons.append(
            {
                "player_id": i,
                "season": 1990,
                "position": "F",
                "height": 79.0,
                "weight": 220.0,
                "z": z,
                "min": 2000,
                "g_min": 70,
                "g": 70,
            }
        )
    imp = Imputer().fit(seasons)
    imp.impute_all(seasons)
    s = seasons[0]
    full = imp.models[("blk", False)].predict(np.array([features(s, False, "blk")]))[0]
    oof, sd = imp.predict(s, "blk")
    assert oof != pytest.approx(full)
    assert 0.8 < sd < 1.3  # the noise is 1.0


def test_validation_types_and_comps_find_obvious_groups():
    """ADR-016: three well-separated groups come back as three types, and a player's comps are
    his own group, never himself."""
    import numpy as np

    from nba.gameto11_validate import comps, player_types

    rng = np.random.default_rng(0)
    x = np.vstack([rng.normal(loc=c, scale=0.3, size=(40, 4)) for c in (-3, 0, 3)])
    slugs = [f"p{i}" for i in range(len(x))]
    types = player_types(x, ["a", "b", "c", "d"], ks=range(2, 6))
    assert types["k"] == 3
    assert types["byK"][3]["stability"] > 0.95
    near = comps(x, slugs)
    assert "p0" not in near["p0"] and len(near["p0"]) == 5
    assert all(int(s[1:]) < 40 for s in near["p0"])


def test_sensitivity_summary_finds_the_weight_that_moves_a_target():
    """ADR-017: a target that depends on one weight is found to depend on it and on no other,
    and settings that keep every target inside its band all pass."""
    import random as rnd

    from nba import gameto11_sensitivity as sens

    targets = list(sens.TARGETS)
    base = {t: (lo + hi) / 2 for t, (lo, hi, _) in sens.TARGETS.items()}

    def y(mult):
        out = dict(base)
        out["C13 SGA vs Towns"] = 0.585 + 0.2 * (mult["a"] - 1)  # moves with "a" only
        out[sens.EXTERNAL] = 0.88
        return out

    r = rnd.Random(0)
    trajectories = []
    for t in range(4):
        x = {"a": 0.5 + r.choice([0, 1 / 3]), "b": 0.5 + r.choice([0, 1 / 3])}
        steps = [{"mult": dict(x), "moved": None, "y": y(x)}]
        for w in ("a", "b"):
            x[w] += 2 / 3
            steps.append({"mult": dict(x), "moved": w, "y": y(x)})
        trajectories.append({"trajectory": t, "steps": steps})
    m = sens.morris(trajectories)
    assert m["a"]["C13 SGA vs Towns"]["muStar"] > sens.CONSTRAINED
    assert m["b"]["C13 SGA vs Towns"]["muStar"] == 0
    samples = [{"mult": {"a": 0.75 + i / 100, "b": 1.25 - i / 100}, "y": None} for i in range(51)]
    for s in samples:
        s["y"] = y(s["mult"])
    assert sens.feasibility(samples)["passEvery"] == 51
    assert targets  # every target has a band
