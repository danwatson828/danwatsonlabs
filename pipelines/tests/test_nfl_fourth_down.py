"""Fourth-down outcomes: the rules that turn a play into the next state, and the shared contract.

Rules cite the NFL rulebook (operations.nfl.com, 2025) and docs/nfl/methodology.md.
"""

import itertools
from dataclasses import replace

import numpy as np
import polars as pl
import pytest

from nfl import build
from nfl.download import RAW
from nfl.fourth import data, evaluate, search
from nfl.fourth.engine import ACTIONS, MODEL, Fourth, fit, load
from nfl.fourth.states import after
from nfl.wp import data as wp_data
from nfl.wp import engine as wp


@pytest.fixture(scope="module")
def model():
    return load()


@pytest.fixture(scope="module")
def win():
    return wp.load()


@pytest.mark.parametrize(
    ("line", "speed"),
    [
        ("Cloudy Temp: 54° F, Humidity: 87%, Wind: WSW 23 mph", 23),
        ("Clear, windy and cool Temp: 55° F, Wind: NW 15 MPH, gusting to 20 mph", 15),
        ("Threat of rain, wind from a storm Temp: 65° F, Wind: NNE 14 mph", 14),
        ("Cloudy Temp: 35° F, Humidity: 83%, Wind: Calm mph", 0),
        ("Sunny with calm winds Temp: 66° F, Wind: 0 mph", 0),
        ("Cloudy Temp: 43° F, Wind: From SSE 71 mph", None),
        ("Temp: 64° F, Humidity: 19%, Wind: mph", None),
        ("Temp: 64° F", None),
        (None, None),
    ],
)
def test_wind_is_read_from_the_weather_line(line, speed):
    frame = pl.DataFrame({"weather": [line]}, schema={"weather": pl.String})
    assert frame.select(data.wind_speed()).item() == speed


BASE = Fourth(
    season=2025, quarter=4, seconds_left=300, score_diff=-2, favored_by=1.5, yards_to_goal=40,
    yards_to_go=3, timeouts=2, opponent_timeouts=1, home=1,
)  # fmt: skip


def next_state(result: str, state: Fourth = BASE, **how) -> dict:
    return after(state, result, **how)


# --- What each result leads to -------------------------------------------------------------------


def test_a_conversion_keeps_the_ball():
    s = next_state("first_down", spot=32, seconds=30, timeouts=1)
    assert (s["kind"], s["mine"], s["yards_to_goal"]) == ("first_down", True, 32)
    assert (s["score_diff"], s["seconds_left"], s["timeouts"]) == (-2, 270, 1)


def test_a_failure_gives_the_other_team_the_ball_and_its_view_of_the_game():
    """Rule 7-1-1: a failed fourth down turns the ball over at the spot."""
    s = next_state("turnover", spot=62, seconds=6)
    assert (s["kind"], s["mine"], s["yards_to_goal"]) == ("first_down", False, 62)
    assert (s["score_diff"], s["favored_by"], s["home"]) == (2, -1.5, 0)
    assert (s["timeouts"], s["opponent_timeouts"], s["seconds_left"]) == (1, 2, 294)


def test_scores():
    """Rule 11-1-2: touchdown 6, field goal 3, safety 2."""
    touchdown = next_state("touchdown", seconds=6)
    assert (touchdown["kind"], touchdown["mine"], touchdown["score_diff"]) == ("touchdown", True, 4)
    kick = next_state("field_goal", seconds=4)  # they receive, down 1
    assert (kick["kind"], kick["mine"], kick["score_diff"]) == ("kickoff", False, -1)
    returned = next_state("return_touchdown", seconds=10)
    assert (returned["kind"], returned["mine"], returned["score_diff"]) == ("touchdown", False, 8)
    safety = next_state("safety", seconds=6)  # Rule 11-5: the team scored on kicks to the other
    assert (safety["kind"], safety["mine"], safety["score_diff"]) == ("free_kick", False, 4)


def test_the_clock_crosses_quarters_and_stops_at_the_half():
    first = replace(BASE, quarter=1, seconds_left=905, receives_second_half=True)
    s = next_state("turnover", first, spot=60, seconds=10)
    assert (s["quarter"], s["seconds_left"], s["receives_second_half"]) == (2, 895, False)
    late = replace(BASE, quarter=2, seconds_left=5, receives_second_half=False)
    s = next_state("turnover", late, spot=60, seconds=10)
    assert (s["quarter"], s["seconds_left"], s["receives_second_half"]) == (2, 0, True)


def test_timeouts_cannot_go_below_zero():
    s = next_state("first_down", replace(BASE, timeouts=0), spot=30, seconds=8, timeouts=1)
    assert s["timeouts"] == 0


OVERTIME = replace(BASE, quarter=5, score_diff=0, possession=1)


def test_overtime(win):
    """Rule 16-1: under 2025 rules both teams get the ball, but a defensive score ends it."""

    def ours(result, state, **how):
        s = after(state, result, **how)
        p = win.win_probability(pl.DataFrame([{k: v for k, v in s.items() if k != "mine"}]))[0]
        return p if s["mine"] else 1 - p

    second = replace(OVERTIME, possession=2, score_diff=-3)
    third = replace(OVERTIME, possession=3)
    for state in (OVERTIME, second, third):
        assert ours("return_touchdown", state, seconds=8) == 0
        assert ours("safety", state, seconds=8) == 0
    assert after(OVERTIME, "turnover", spot=60, seconds=8)["possession"] == 2
    assert ours("turnover", second, spot=60, seconds=8) == 0  # trailing, and that was the answer
    assert ours("field_goal", third, seconds=4) == 1
    assert 0.5 < ours("field_goal", OVERTIME, seconds=4) < 1  # they can answer
    assert ours("field_goal", replace(OVERTIME, season=2005), seconds=4) == 1  # sudden death
    assert 0 < ours("field_goal", second, seconds=4) < 1  # level again
    assert ours("field_goal", replace(second, score_diff=-7), seconds=4) == 0
    assert ours("touchdown", second, seconds=6) == 1


# --- Field goals and punts -----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("line", "start"), [(30, 62), (12, 80), (13, 79), (2, 80), (40, 52)]
)  # fmt: skip
def test_a_miss_gives_the_ball_at_the_kick_or_the_20(model, line, start):
    """Rule 11-4-2: at the spot of the kick, eight yards back, or the 20 if that is better."""
    state = replace(BASE, yards_to_goal=line, yards_to_go=min(3, line))
    miss = model.outcomes(state, "field_goal").filter(pl.col("outcome") == "missed")
    assert miss["yards_to_goal"].to_list() == [start]
    assert not miss["mine"].any()


def test_field_goals_out_of_range_are_not_legal(model, win):
    far = replace(BASE, yards_to_goal=70)
    values = model.value(far, win)
    kick = values.filter(pl.col("action") == "field_goal")
    assert kick["legal"].to_list() == [False] and kick["value"].is_null().all()
    assert values.filter(pl.col("action") != "field_goal")["legal"].all()


def test_punts_cover_touchbacks_blocks_returns_and_muffs(model):
    punt = model.outcomes(replace(BASE, yards_to_goal=60, yards_to_go=8), "punt")
    assert set(punt["outcome"]) >= {
        "received", "touchback", "blocked", "return_touchdown", "muff_recovered",
    }  # fmt: skip
    back = punt.filter(pl.col("outcome") == "touchback")
    assert back["yards_to_goal"].to_list() == [80]  # Rule 11-6: a punt touchback is at the 20
    assert punt.filter(pl.col("outcome") == "muff_recovered")["mine"].all()


def test_one_misread_clock_does_not_stretch_every_play():
    rows = pl.DataFrame({"seconds": [4.0, 4.0, 5.0, 900.0], "w": [1.0, 1.0, 1.0, 1.0]})
    assert data.typical_seconds(rows) == 4


def test_play_lengths_drop_misread_clocks_and_pool_rare_ones():
    rows = pl.DataFrame({"seconds": [0.0, 3, 4, 5, 6, 900], "w": [5.0, 4, 48, 47, 1, 9]})
    assert data.play_lengths(rows) == [[3.9231, 0.52], [5.0208, 0.48]]


def test_one_second_does_not_decide_a_late_try(model, win):
    """Every failed try used to take 6 seconds, so from 2:06 the leader got the ball at 2:00 and
    could kneel, and from 2:07 it couldn't: 11.5 points in a second."""
    late = [
        replace(BASE, quarter=4, seconds_left=t, score_diff=-1, yards_to_goal=8, yards_to_go=1,
                timeouts=0, opponent_timeouts=2)
        for t in range(140, 121, -1)
    ]  # fmt: skip
    go = model.value(late, win).filter(pl.col("action") == "go").sort("row")["value"]
    assert go.diff().abs().max() < 0.03


def test_plays_that_stop_the_clock_are_quick(model):
    """A field goal with five seconds left can win the game, so time used can't be overstated."""
    assert model.field_goal.seconds <= 5
    assert max(model.go.clock.stop.values()) <= 8
    assert model.punt.seconds <= 12


def test_a_team_chasing_late_gets_another_snap(model):
    """1999-2023: with 21 to 40 seconds left and no timeouts, the half ended before the next snap
    after 1 to 5 of every 100 conversions."""
    late = replace(BASE, seconds_left=30, score_diff=-3, timeouts=0)
    kept = model.outcomes(late, "go").filter(pl.col("outcome") == "first_down")
    out = kept.filter(pl.col("seconds_left") == 0)["chance"].sum()
    assert out / kept["chance"].sum() < 0.06


def test_a_muff_near_the_goal_line_stays_where_the_punt_came_down(model):
    punt = model.outcomes(replace(BASE, yards_to_goal=40, yards_to_go=8), "punt")
    muff = punt.filter(pl.col("outcome") == "muff_recovered")["yards_to_goal"][0]
    assert 5 < muff < 15


# --- The shared contract (methodology section 1) -------------------------------------------------


def everywhere() -> pl.DataFrame:
    rows = []
    for season, quarter, line, diff in itertools.product(
        (1999, 2025), (1, 2, 3, 4), (1, 9, 34, 97), (-10, -3, 4)
    ):
        for seconds in (900, 1500) if quarter in (1, 3) else (0, 3, 40, 110, 800):
            rows.append(
                replace(
                    BASE, season=season, quarter=quarter, seconds_left=seconds, score_diff=diff,
                    yards_to_goal=line, yards_to_go=min(line, 1 + (seconds + line) % 12),
                    receives_second_half=quarter % 2 == 0, timeouts=line % 4,
                    roof=("outdoors", "dome", "closed", "open")[line % 4],
                )
            )  # fmt: skip
    for season, possession, diff in [
        (2005, 1, 0), (2005, 2, 0), (2016, 2, -3), (2016, 3, 0), (2025, 1, 0), (2025, 2, -7),
        (2025, 2, -8), (2025, 2, -3), (2025, 4, 0),
    ]:  # fmt: skip
        for seconds, playoff in ((0, False), (4, False), (500, False), (500, True)):
            rows.append(
                replace(BASE, season=season, quarter=5, possession=possession, score_diff=diff,
                        seconds_left=seconds, playoff=playoff)
            )  # fmt: skip
    rows = [r for r in rows if not (r.playoff and r.season == 2016 and r.score_diff == -3)]
    return pl.DataFrame([vars(r) for r in rows], infer_schema_length=None)


def test_chances_sum_to_one_and_every_next_state_has_a_value(model, win):
    states = everywhere()
    for action in ACTIONS:
        out = model.outcomes(states, action)
        assert (out["chance"] >= 0).all()
        total = out.group_by("row").agg(pl.col("chance").sum())["chance"].to_numpy()
        assert np.allclose(total, 1)
        assert out["row"].n_unique() == (
            states.height if action != "field_goal" else out["row"].n_unique()
        )
    values = model.value(states, win)
    assert values.height == 3 * states.height
    legal = values.filter("legal")["value"].to_numpy()
    assert np.isfinite(legal).all() and (legal >= 0).all() and (legal <= 1).all()


def test_real_fourth_downs_have_values(model, win):
    table = pl.read_parquet(build.OUT / "decisions.parquet").filter(
        (pl.col("season") < wp_data.SEALED_FROM)
        & (pl.col("decision_type") == "fourth_down")
        & (pl.col("quarter") <= 4)
    )
    values = model.value(evaluate.from_decisions(table[::1500]), win)
    assert values.filter("legal")["value"].is_between(0, 1).all()


@pytest.mark.parametrize(
    "change",
    [{"yards_to_go": 0}, {"yards_to_go": 41}, {"yards_to_goal": 0}, {"roof": "tent"},
     {"quarter": 2}, {"quarter": 3}, {"quarter": 5}, {"total": 0}, {"timeouts": 4}],
)  # fmt: skip
def test_a_bad_state_is_an_error(model, change):
    with pytest.raises(wp.UnknownState):
        model.outcomes(replace(BASE, **change), "go")


# --- Direction checks ----------------------------------------------------------------------------


def test_a_shorter_distance_never_lowers_conversion(model):
    for line, diff, seconds in itertools.product((5, 25, 60), (-17, -3, 7), (20, 100, 800)):
        rows = [
            replace(BASE, yards_to_goal=line, yards_to_go=d, score_diff=diff, seconds_left=seconds)
            for d in range(1, min(line, 25) + 1)
        ]
        assert np.diff(model.success(rows, "go")).max() <= 1e-12
    goal = [replace(BASE, yards_to_goal=d, yards_to_go=d) for d in range(1, 15)]
    assert np.diff(model.success(goal, "go")).max() <= 1e-12


def test_a_longer_kick_never_raises_the_make_chance(model):
    for roof, season in itertools.product(("outdoors", "dome", "open"), (1999, 2012, 2025)):
        rows = [replace(BASE, yards_to_goal=d, yards_to_go=1, roof=roof, season=season)
                for d in range(1, 53)]  # fmt: skip
        p = model.success(rows, "field_goal")
        assert np.diff(p).max() <= 1e-12
        assert p[0] > 0.95 and p[-1] < 0.3  # a 19-yarder, and a 70-yarder


def test_a_stronger_offense_never_lowers_conversion(model):
    for field, values in (("favored_by", range(-14, 15)), ("total", range(33, 58))):
        p = model.success([replace(BASE, **{field: v}) for v in values], "go")
        assert np.diff(p).min() >= -1e-12


def test_a_punt_from_farther_back_never_helps(model):
    """Average start for the other team, over ten yards at a time."""
    starts = []
    for line in range(45, 96, 10):
        out = model.outcomes(replace(BASE, yards_to_goal=line, yards_to_go=1), "punt")
        got = out.filter(~pl.col("mine") & (pl.col("kind") == "first_down"))
        starts.append((got["chance"] * got["yards_to_goal"]).sum() / got["chance"].sum())
    assert np.diff(starts).max() < 0


# --- Worked by hand ------------------------------------------------------------------------------


def value(model, win, state: Fourth) -> dict[str, float]:
    return {r["action"]: r["value"] for r in model.value(state, win).iter_rows(named=True)}


def test_a_field_goal_as_time_expires_wins_or_loses(model, win):
    last = replace(BASE, seconds_left=3, score_diff=-2, yards_to_goal=20)
    make = model.success([last], "field_goal")[0]
    # A penalty that gives a first down leaves no time, so only a make wins.
    assert value(model, win, last)["field_goal"] == pytest.approx(make, abs=0.01)
    assert value(model, win, replace(last, score_diff=-4))["field_goal"] < 0.001
    assert value(model, win, last)["punt"] < 0.01


def test_a_conversion_can_end_the_game(model, win):
    """Leading, 1:50 left, no opponent timeouts: a first down is kneeled out, a stop is not."""
    ahead = replace(BASE, seconds_left=110, score_diff=3, opponent_timeouts=0, yards_to_go=1)
    out = model.outcomes(ahead, "go").filter(pl.col("outcome") == "first_down")
    assert win.win_probability(out.select(evaluate.STATE_FIELDS)).min() > 0.97
    v = value(model, win, ahead)
    assert v["go"] > model.success([ahead], "go")[0]


def test_down_four_late_needs_a_touchdown(model, win):
    late = replace(BASE, seconds_left=4, score_diff=-4, yards_to_goal=8, yards_to_go=8)
    out = model.outcomes(late, "go")
    scored = out.filter(pl.col("outcome") == "touchdown")["chance"].sum()
    assert value(model, win, late)["go"] == pytest.approx(scored, abs=1e-6)


# --- Data rules ----------------------------------------------------------------------------------


def test_fitting_refuses_2026():
    row = pl.DataFrame({"season": [2026], "game_id": ["2026_01_A_B"]})
    with pytest.raises(wp_data.SealedSeason):
        fit(data.Tables(row, row, row))
    with pytest.raises(wp_data.SealedSeason):
        data.build_tables(row)
    assert load().trained_through < wp_data.SEALED_FROM


def test_choices_stop_before_the_test_seasons():
    assert max(last for *_, last in search.ORIGINS) < min(wp_data.TEST)


def test_the_model_file_is_small():
    assert MODEL.stat().st_size < 100_000


# --- Raw files -----------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def tables():
    return data.build_tables(data.load_plays(RAW))


@pytest.mark.live
def test_tables_match_the_decisions_table(tables):
    known = pl.read_parquet(build.OUT / "decisions.parquet").filter(
        (pl.col("season") < wp_data.SEALED_FROM)
        & (pl.col("decision_type") == "fourth_down")
        & (pl.col("execution") != "fake")
    )
    counts = dict(known.group_by("choice").len().iter_rows())
    assert tables.goes.filter(pl.col("fourth") == 1).height == counts["go"]
    assert tables.field_goals.height == counts["field_goal"]
    assert tables.punts.height == counts["punt"]


@pytest.mark.live
def test_shipped_model_comes_from_these_tables(tables, model):
    ids = pl.concat([t["game_id"] for t in tables.all()]).unique().to_list()
    again = fit(tables, dict.fromkeys(ids, 1))
    for action in ("go", "field_goal"):
        assert again.success([BASE], action) == pytest.approx(
            model.success([BASE], action), abs=0.003
        )
