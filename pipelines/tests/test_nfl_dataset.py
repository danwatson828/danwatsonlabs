"""The committed table, then (live) the raw files behind it."""

import hashlib
import json

import polars as pl
import pytest

from nfl import build
from nfl.decisions import classify
from nfl.download import LOCK, RAW, verify_inputs

MANIFEST = json.loads((build.OUT / "manifest.json").read_text())


@pytest.fixture(scope="module")
def table():
    return pl.read_parquet(build.OUT / "decisions.parquet")


def test_manifest_matches_the_table_and_the_pins(table):
    data = (build.OUT / "decisions.parquet").read_bytes()
    assert hashlib.sha256(data).hexdigest() == MANIFEST["outputs"]["decisions.parquet"]
    assert table.height == MANIFEST["rows"]["decisions"]
    assert build.counts(table, "choice", build.CHOICES) == MANIFEST["decisions_by_season"]
    pins = {k: v["sha256"] for k, v in json.loads(LOCK.read_text()).items()}
    assert MANIFEST["inputs"] == pins


def test_one_row_per_decision(table):
    assert table.select("game_id", "play_id").is_duplicated().sum() == 0


def test_every_decision_has_its_state(table):
    by_design = {"yards_to_go", "receives_second_half", "success", "yards_gained"}
    assert table.select(pl.exclude(by_design)).null_count().sum_horizontal().item() == 0
    fourth = table.filter(pl.col("decision_type") == "fourth_down")
    assert fourth["yards_to_go"].null_count() == 0
    assert table.filter(pl.col("quarter") <= 2)["receives_second_half"].null_count() == 0


def test_values_are_in_range(table):
    for column, low, high in [
        ("yards_to_goal", 1, 99),
        ("yards_to_go", 1, 99),
        ("team_timeouts", 0, 3),
        ("opponent_timeouts", 0, 3),
        ("half_seconds_left", 0, 1800),
        ("game_seconds_left", 0, 3600),
    ]:
        assert table[column].min() >= low, column
        assert table[column].max() <= high, column
    assert (table["yards_to_go"] <= table["yards_to_goal"]).all()


def test_outcomes_agree_with_the_points_scored(table):
    # Points come from the score columns, outcomes from the play flags.
    points = {
        ("go", "touchdown"): 6, ("go", "first_down"): 0, ("field_goal", "made"): 3,
        ("field_goal", "missed"): 0, ("extra_point", "made"): 1, ("extra_point", "missed"): 0,
        ("two_point", "success"): 2, ("two_point", "failure"): 0,
    }  # fmt: skip
    for (choice, outcome), expected in points.items():
        rows = table.filter(pl.col("choice") == choice, pl.col("outcome") == outcome)
        assert rows["points_for"].unique().to_list() == [expected], (choice, outcome)


def test_rates_match_published_ones(table):
    # Methodology section 3: extra points fell from 99% in 2014 to 94% in 2015.
    kicks = table.filter(pl.col("choice") == "extra_point")
    rate = {s: kicks.filter(pl.col("season") == s)["success"].mean() for s in (2014, 2015)}
    assert rate[2014] == pytest.approx(0.99, abs=0.006)
    assert rate[2015] == pytest.approx(0.94, abs=0.006)


# --- raw files ---


@pytest.fixture(scope="module")
def raw():
    verify_inputs(RAW)
    plays, versions = build.load_plays(RAW)
    return plays, versions, build.load_games(RAW)


@pytest.mark.live
def test_every_running_score_reaches_the_final(raw):
    plays, _, games = raw
    assert build.score_failures(plays, games) == MANIFEST["games_dropped_score_check"]


@pytest.mark.live
def test_errors_nflverse_fixed_are_fixed_in_our_files(raw):
    # nflfastR 7.0.0 news: Jacksonville home scores in 2001-02, doubled plays in 2011_13_DET_NO.
    plays, _, games = raw
    jax = plays.filter(pl.col("home_team") == "JAX", pl.col("season").is_in([2001, 2002]))
    assert jax["game_id"].n_unique() == 16
    known = pl.concat([jax, plays.filter(pl.col("game_id") == "2011_13_DET_NO")])
    assert build.score_failures(known, games) == []
    downs = known.filter(pl.col("game_id") == "2011_13_DET_NO", pl.col("down").is_not_null())
    assert downs.select("qtr", "game_seconds_remaining", "desc").is_duplicated().sum() == 0


@pytest.mark.live
def test_only_three_games_have_no_plays(raw):
    plays, _, games = raw
    missing = games.join(plays, on="game_id", how="anti")["game_id"].sort().to_list()
    assert missing == ["1999_01_BAL_STL", "2000_03_SD_KC", "2000_06_BUF_MIA"]


@pytest.mark.live
def test_coach_and_lines_match_the_schedule(raw):
    plays, _, games = raw
    fields = ["home_coach", "away_coach", "spread_line", "total_line"]
    in_plays = plays.select("game_id", *fields).unique()
    joined = in_plays.join(games.select("game_id", *fields), on="game_id", suffix="_schedule")
    assert joined.height == plays["game_id"].n_unique()
    for f in fields:
        assert joined[f].null_count() == 0
        assert (joined[f] == joined[f"{f}_schedule"]).all(), f


@pytest.mark.live
def test_raw_fields_are_filled_on_every_decision(raw):
    # Checked before any repair, so a blank can't hide behind one.
    rows = classify(raw[0]).filter(pl.col("status") == "decision")
    fields = [
        "home_coach", "away_coach", "spread_line", "posteam_timeouts_remaining",
        "defteam_timeouts_remaining", "posteam_score", "defteam_score", "ydstogo",
        "yardline_100",
    ]  # fmt: skip
    blank = rows.group_by("season").agg(pl.col(fields).null_count()).sort("season")
    assert blank.select(fields).sum().sum_horizontal().item() == 0, blank


@pytest.mark.live
def test_opening_kickoff_predicts_the_second_half(raw):
    # In seven games one team received both kickoffs. The flag is wrong far more often.
    plays = raw[0].filter(pl.col("kickoff_attempt") == 1)
    first = plays.group_by("game_id", (pl.col("qtr") >= 3).alias("late"), maintain_order=True)
    kicks = first.first()
    opening = kicks.filter(~pl.col("late"))
    third = kicks.filter(pl.col("late")).select("game_id", second="posteam")
    both = opening.join(third, on="game_id")
    assert both.filter(pl.col("second") != pl.col("defteam")).height == 7
    flag = pl.col("home_opening_kickoff") == 1
    assert both.filter(flag != (pl.col("posteam") == pl.col("home_team"))).height == 149


@pytest.mark.live
def test_file_versions_are_the_recorded_ones(raw):
    # The seasons do NOT share one nflfastR version (see README). A re-pin that changes this
    # should be noticed.
    assert raw[1] == MANIFEST["nflfastr_versions"]
    assert {v.split(".")[0] for v in raw[1].values()} == {"5", "6", "7"}


@pytest.mark.live
def test_build_reproduces_the_committed_table(raw, table):
    rebuilt, _ = build.build(raw[0], raw[2])
    assert rebuilt.equals(table)
