"""Win probability: the committed model, its rules, and (live) the raw plays behind it.

The four tests methodology section 3 asks for are marked T1 to T4. T2, calibration by slice, is
reported in docs/evals/nfl-win-probability-v0.md; the live test here keeps it from drifting.
"""

import itertools
from dataclasses import replace

import numpy as np
import polars as pl
import pytest

from nfl import build
from nfl.download import RAW
from nfl.eras import era_columns
from nfl.wp import data, evaluate, search
from nfl.wp import first_down as first_down_model
from nfl.wp.engine import MODEL, State, UnknownState, fit, load
from nfl.wp.kickoff import Kickoffs
from nfl.wp.overtime import overtime_rule, overtime_seconds


@pytest.fixture(scope="module")
def engine():
    return load()


def first_down(**changes) -> State:
    base = State("first_down", 2025, 4, 600, 0, 0.0, yards_to_goal=70)
    return replace(base, **changes)


# --- T1: every reachable state has a value, and nothing else does --------------------------------


def test_every_state_after_a_real_decision_has_a_value(engine):
    """A sample of regulation decisions in the committed table, and every place each can lead.
    Late in a half is where states get awkward, so more of the sample comes from there."""
    table = pl.read_parquet(build.OUT / "decisions.parquet").filter(
        (pl.col("season") < data.SEALED_FROM) & (pl.col("quarter") <= 4)
    )
    late = pl.col("half_seconds_left") <= 120
    table = pl.concat([table.filter(late)[::20], table.filter(~late)[::100]])
    frame = table.with_columns(
        qtr="quarter",
        first_half=(pl.col("quarter") <= 2).cast(pl.Float64),
        playoff=pl.col("season_type") == "POST",
        score_diff=(pl.col("team_score") - pl.col("opponent_score")).cast(pl.Float64),
        half_seconds=pl.col("half_seconds_left").cast(pl.Float64),
        home=pl.when("neutral_site").then(0.5).otherwise(pl.col("is_home").cast(pl.Float64)),
        timeouts="team_timeouts",
        opponent_timeouts="opponent_timeouts",
        receives_second_half=pl.col("receives_second_half").cast(pl.Float64).fill_null(0),
        won=pl.lit(0.5),
    )
    fourth = frame.filter(pl.col("decision_type") == "fourth_down")
    tries = frame.filter(pl.col("decision_type") == "try")
    turned_over = evaluate.other_side(fourth).with_columns(
        yards_to_goal=100 - pl.col("yards_to_goal").cast(pl.Float64)
    )
    reached = [
        evaluate.states(
            fourth.with_columns(pl.col("yards_to_goal").cast(pl.Float64)), "first_down"
        ),
        evaluate.states(turned_over, "first_down"),
        evaluate.states(fourth.with_columns(pl.col("score_diff") + 6), "touchdown"),
        evaluate.states(tries, "touchdown"),
    ]
    for frame, gains in ((fourth, (3,)), (tries, (0, 1, 2))):
        for points in gains:
            after = evaluate.other_side(frame.with_columns(pl.col("score_diff") + points))
            reached.append(evaluate.states(after, "kickoff"))
    reached.append(evaluate.states(fourth.with_columns(pl.col("score_diff") + 2), "free_kick"))
    for states in reached:
        p = engine.win_probability(states)
        assert np.isfinite(p).all() and (p >= 0).all() and (p <= 1).all()


SEASONS = [(1999, False), (2009, True), (2011, True), (2016, False), (2021, True), (2023, False),
           (2023, True), (2025, False), (2026, False)]  # fmt: skip


@pytest.mark.parametrize(("season", "playoff"), SEASONS)
def test_every_overtime_state_has_a_value(engine, season, playoff):
    rule, full = overtime_rule(season, playoff), overtime_seconds(season, playoff)
    behind = {"any_score": [], "fg_answer": [3], "both_possess": [3, 6, 7, 8]}[rule]
    base = State("first_down", season, 5, 0, 0, 2.5, playoff=playoff, yards_to_goal=45)
    states = []
    for seconds in (0, 7, 100, full):
        now = replace(base, seconds_left=seconds)
        for possession, score in [(1, 0), (2, 0), (3, 0), *((2, -d) for d in behind)]:
            states.append(replace(now, possession=possession, score_diff=score))
            landed = replace(now, kind="touchdown", yards_to_goal=None)
            states.append(replace(landed, possession=possession, score_diff=score + 6))
        kick = replace(now, kind="kickoff", yards_to_goal=None)
        kicks = [(1, 0), (3, 0), (3, -3), (3, 3), *((2, -d) for d in (3, 6, 7, 8))]
        states += [replace(kick, possession=n, score_diff=d) for n, d in kicks]
    for state in states:
        assert 0 <= engine.win_probability(state) <= 1


@pytest.mark.parametrize(
    "state",
    [
        first_down(kind="punt"),
        first_down(yards_to_goal=None),
        first_down(yards_to_goal=0),
        first_down(quarter=2),  # nobody said who gets the second-half kickoff
        first_down(quarter=3, seconds_left=600),
        first_down(seconds_left=901),
        first_down(season=1998),
        first_down(timeouts=4),
        first_down(favored_by=float("nan")),
        first_down(quarter=5),  # no possession number
        first_down(quarter=5, possession=3, score_diff=-3),  # over
        first_down(quarter=5, possession=2, score_diff=-3, season=2005),  # sudden death
        first_down(quarter=5, possession=2, score_diff=-7, season=2020),  # touchdown won it
        first_down(quarter=5, possession=1, seconds_left=601),
        first_down(quarter=6, possession=3),  # regular season
        State("free_kick", 2025, 5, 300, 0, 0, possession=2),
        State("regulation_over", 2025, 4, 1, 0, 0),
        State("touchdown", 2025, 5, 300, 3, 0, possession=1),
    ],
)
def test_a_state_it_cannot_value_is_an_error(engine, state):
    with pytest.raises(UnknownState):
        engine.win_probability(state)


def test_a_table_needs_the_right_columns(engine):
    with pytest.raises(UnknownState, match="missing: favored_by"):
        engine.win_probability(pl.DataFrame([{"kind": "kickoff", "season": 2025, "quarter": 1,
                                              "seconds_left": 1800, "score_diff": 0}]))  # fmt: skip


# --- T3: continuity ------------------------------------------------------------------------------


@pytest.mark.parametrize("season", [2005, 2014, 2023, 2025])
def test_a_kickoff_is_worth_about_what_its_usual_start_is_worth(engine, season):
    spread = engine.kickoffs.era(season).averaged()
    for diff in (-10, -3, 0, 4, 14):
        kick = State("kickoff", season, 3, 900, diff, 1.0)
        start = replace(
            kick, kind="first_down", yards_to_goal=float(spread.start[0]),
            seconds_left=900 - float(spread.seconds[0]) + 1, quarter=3,
        )  # fmt: skip
        start = replace(start, seconds_left=max(start.seconds_left, 900))
        gap = engine.win_probability(kick) - engine.win_probability(start)
        assert abs(gap) < 0.01


# --- T4: worked by hand --------------------------------------------------------------------------


def after_touchdown(score_diff: int, seconds: float = 0) -> State:
    return State("touchdown", 2025, 4, seconds, score_diff, 0.0)


def test_no_time_left_after_a_touchdown(engine):
    made, two = engine.tries.kick(2025), engine.tries.two_point
    # Even teams: overtime is a coin flip.
    level = engine.win_probability(State("regulation_over", 2025, 4, 0, 0, 0.0))
    assert level == pytest.approx(0.5)
    # Down 1: kick for overtime, or go for two to win.
    assert engine.win_probability(after_touchdown(-1)) == pytest.approx(max(made * 0.5, two))
    # Down 2: only a two-point try reaches overtime.
    assert engine.win_probability(after_touchdown(-2)) == pytest.approx(two * 0.5)
    # Down 8: no try is enough.
    assert engine.win_probability(after_touchdown(-8)) == 0
    # Level: any point wins, and a miss still means overtime.
    assert engine.win_probability(after_touchdown(0)) == pytest.approx(made + (1 - made) * 0.5)


def test_regulation_over(engine):
    over = State("regulation_over", 2025, 4, 0, 3, -7.0)
    assert engine.win_probability(over) == 1
    assert engine.win_probability(replace(over, score_diff=-1)) == 0
    level = replace(over, score_diff=0)
    assert engine.win_probability(level) < 0.5
    mirror = engine.win_probability(replace(level, favored_by=7.0))
    assert engine.win_probability(level) + mirror == pytest.approx(1)


def test_a_kickoff_with_seconds_left_is_nearly_over(engine):
    kick = State("kickoff", 2025, 4, 1, -3, 0.0)
    assert engine.win_probability(kick) < 0.03
    assert engine.win_probability(replace(kick, seconds_left=0)) == 0


def test_kneeling_out_a_lead(engine):
    lead = first_down(score_diff=1, opponent_timeouts=0, seconds_left=120)
    assert engine.win_probability(lead) == 1
    assert engine.win_probability(replace(lead, seconds_left=125)) < 1  # two-minute warning
    assert engine.win_probability(replace(lead, opponent_timeouts=1)) < 1
    assert engine.win_probability(replace(lead, opponent_timeouts=1, seconds_left=83)) == 1
    assert engine.win_probability(replace(lead, yards_to_goal=99)) < 1  # backed up
    assert engine.win_probability(replace(lead, score_diff=0)) < 1


# --- Running out the clock ------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("seconds", "opponent_timeouts", "left"),
    [
        (48, 3, 24),  # three runs of 5 seconds, each stopped by a timeout, then a 9-second punt
        (24, 3, 0),
        (64, 2, 0),  # one gap runs the full 40-second play clock
        (100, 2, 36),
        (120, 1, 16),
        (120, 0, 0),
        (125, 0, 21),  # the two-minute warning stops the first gap for free
        (125, 1, 61),
    ],
)
def test_how_much_clock_a_leader_can_run_off(seconds, opponent_timeouts, left):
    s = first_down_model.inputs(
        pl.DataFrame({c: [0.0] for c in first_down_model.INPUTS}).with_columns(
            half_seconds=pl.lit(float(seconds)), opponent_timeouts=pl.lit(float(opponent_timeouts))
        )
    )
    assert first_down_model.seconds_handed_back(s, s["opponent_timeouts"])[0] == left


def test_a_leader_with_the_ball_uses_up_the_last_minute(engine):
    """Up 2 at its own 22 against three timeouts. In 1999-2023 teams up 1 to 3, in their own half
    with 20 to 60 seconds left and two or more timeouts against them, won 19 of 19."""
    lead = first_down(score_diff=2, yards_to_goal=78, timeouts=0)

    def trailing(seconds: float, timeouts: int = 3) -> float:
        now = replace(lead, seconds_left=seconds, opponent_timeouts=timeouts)
        return 1 - engine.win_probability(now)

    # No time is left after three runs and a punt.
    assert trailing(24) <= 0.011
    assert trailing(64, 2) <= 0.011
    # At 40 seconds it gets the ball back at its own 38 with 16 seconds and no timeouts.
    back = replace(lead, score_diff=-2, seconds_left=16, yards_to_goal=62, opponent_timeouts=0)
    assert trailing(40) == pytest.approx(engine.win_probability(back))
    assert trailing(24) < trailing(40) < trailing(100)
    # Nothing changes for a team that is level or behind, or with time to spare.
    for state in (replace(lead, score_diff=0, seconds_left=48), replace(lead, seconds_left=600)):
        rows = engine_inputs(state)
        assert engine.win_probability(state) == pytest.approx(engine.first_down.predict(rows)[0])


def engine_inputs(state: State) -> dict[str, np.ndarray]:
    frame = pl.DataFrame([vars(state)], infer_schema_length=None).with_columns(
        first_half=pl.lit(state.quarter <= 2), half_seconds="seconds_left",
        receives_second_half=pl.lit(0.0),
    )  # fmt: skip
    return first_down_model.inputs(frame)


def test_the_first_half_ends_with_the_second_half_kickoff(engine):
    over = first_down(quarter=2, seconds_left=0, receives_second_half=True, timeouts=0)
    kick = State("kickoff", 2025, 3, 1800, 0, 0.0)
    assert engine.win_probability(over) == pytest.approx(engine.win_probability(kick))
    gives = replace(over, receives_second_half=False)
    assert engine.win_probability(gives) == pytest.approx(1 - engine.win_probability(kick))


def test_overtime_rules(engine):
    # A field goal down on the second drive: alive when it can be answered, lost when it can't.
    down_3 = State("kickoff", 2016, 5, 600, -3, 0.0, possession=2)
    assert 0.1 < engine.win_probability(down_3) < 0.5
    assert engine.win_probability(replace(down_3, season=2005)) == 0
    down_7 = replace(down_3, score_diff=-7)
    assert engine.win_probability(down_7) == 0
    assert 0.05 < engine.win_probability(replace(down_7, season=2025)) < 0.4
    # Level when a regular-season clock runs out is half a win.
    level = State("kickoff", 2025, 5, 0, 0, 9.0, possession=3)
    assert engine.win_probability(level) == 0.5
    # Receiving first is worth less once both teams are sure of the ball.
    toss = State("kickoff", 2024, 5, 600, 0, 0.0, possession=1)
    assert engine.win_probability(replace(toss, season=2025)) < engine.win_probability(toss)


def test_overtime_rules_match_the_decisions_table():
    seasons = pl.DataFrame(
        list(itertools.product(range(1999, 2027), ["REG", "POST"])),
        schema=["season", "season_type"], orient="row",
    ).with_columns(era_columns())  # fmt: skip
    for row in seasons.iter_rows(named=True):
        playoff = row["season_type"] == "POST"
        assert overtime_rule(row["season"], playoff) == row["overtime_rule"]
        assert overtime_seconds(row["season"], playoff) == 60 * row["overtime_minutes"]


# --- Can't-go-wrong rules ------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("field", "values"),
    [
        ("score_diff", range(-20, 21)),
        ("favored_by", np.arange(-14, 14.5, 0.5)),
        ("yards_to_goal", range(99, 0, -1)),
        ("timeouts", range(4)),
        ("opponent_timeouts", range(3, -1, -1)),
    ],
)
def test_a_better_state_never_lowers_win_probability(engine, field, values):
    rng = np.random.default_rng(3)
    for _ in range(60):
        quarter = int(rng.integers(1, 5))
        low = 900 if quarter in (1, 3) else 0
        base = first_down(
            quarter=quarter, seconds_left=int(rng.integers(low, low + 901)),
            score_diff=int(rng.integers(-17, 18)), favored_by=float(rng.integers(-10, 11)),
            yards_to_goal=int(rng.integers(1, 100)), timeouts=int(rng.integers(0, 4)),
            opponent_timeouts=int(rng.integers(0, 4)), receives_second_half=bool(rng.integers(2)),
        )  # fmt: skip
        rows = pl.DataFrame([vars(replace(base, **{field: v})) for v in values],
                            infer_schema_length=None)  # fmt: skip
        assert np.diff(engine.win_probability(rows)).min() >= -1e-9


@pytest.mark.parametrize("diff", [-7, -3, -2, -1, 0])
@pytest.mark.parametrize("yards", [80, 70, 40, 15])
def test_one_second_never_moves_the_answer_much(engine, diff, yards):
    """The trees move in steps: a team down 1 used to lose 4 points between 0:55 and 0:54."""
    clock = np.arange(30.0, 301)
    states = pl.DataFrame({"seconds_left": clock}).with_columns(
        kind=pl.lit("first_down"), season=2025, quarter=4, score_diff=diff,
        favored_by=0.0, yards_to_goal=float(yards), opponent_timeouts=2,
    )  # fmt: skip
    assert np.abs(np.diff(engine.win_probability(states))).max() < 0.015


def test_the_same_holds_for_late_leads(engine):
    """Where running out the clock takes over from the fitted model."""
    grid = itertools.product(range(5, 185, 12), (1, 3, 6), (20, 65, 85), range(4), range(4))
    rows = pl.DataFrame(
        [vars(first_down(seconds_left=t, score_diff=d, yards_to_goal=y, timeouts=a,
                         opponent_timeouts=b)) for t, d, y, a, b in grid],
        infer_schema_length=None,
    )  # fmt: skip
    now = engine.win_probability(rows)
    better = [
        pl.col("score_diff") + 1, pl.col("favored_by") + 3, pl.col("yards_to_goal") - 10,
        (pl.col("timeouts") + 1).clip(0, 3), (pl.col("opponent_timeouts") - 1).clip(0, 3),
    ]  # fmt: skip
    for change in better:
        assert (engine.win_probability(rows.with_columns(change)) - now).min() >= -1e-9


# --- Data rules ----------------------------------------------------------------------------------


def test_the_2026_file_is_never_opened(monkeypatch, tmp_path):
    opened = []

    def read(path, columns):
        opened.append(path.name)
        return pl.DataFrame({c: [] for c in columns})

    monkeypatch.setattr(data.pl, "read_parquet", read)
    data.load_plays(tmp_path)
    assert len(opened) == 27
    assert not any("2026" in name for name in opened)


def test_fitting_and_scoring_refuse_2026():
    row = pl.DataFrame({"season": [2026], "game_id": ["2026_01_A_B"]})
    with pytest.raises(data.SealedSeason):
        fit(data.Tables(row, row, row, row))
    with pytest.raises(data.SealedSeason):
        Kickoffs.fit(row)
    with pytest.raises(data.SealedSeason):
        data.build_tables(row)
    assert max(*data.TUNE, *data.TEST, data.TRAIN_THROUGH) < data.SEALED_FROM
    assert load().trained_through < data.SEALED_FROM


def test_the_model_search_stops_before_the_test_seasons():
    assert min(data.TEST) > search.LAST
    assert max(last for *_, last in search.ORIGINS) <= search.LAST
    with pytest.raises(ValueError, match="may not see"):
        search.run("v0", pl.DataFrame(), (1999, 2023), (2024, 2024))


def test_inputs_hold_none_of_nflfastrs_model_columns():
    models = ("wp", "ep", "wpa", "epa", "prob", "cp", "xpass", "xyac")
    assert not [c for c in data.COLUMNS if c.split("_")[-1] in models or c in models]
    assert "home_opening_kickoff" not in data.COLUMNS


def test_a_game_drawn_twice_counts_twice():
    rows = pl.DataFrame({"game_id": ["a", "a", "b", "c"]})
    assert data.row_weights(rows, {"a": 2, "c": 1}).tolist() == [2, 2, 0, 1]


def test_the_fitted_and_the_fast_form_agree(engine):
    rng = np.random.default_rng(5)
    n = 500
    s = {
        "first_half": rng.integers(0, 2, n) * 1.0, "half_seconds": rng.uniform(0, 1800, n),
        "score_diff": rng.integers(-30, 31, n) * 1.0, "yards_to_goal": rng.uniform(1, 99, n),
        "timeouts": rng.integers(0, 4, n) * 1.0, "opponent_timeouts": rng.integers(0, 4, n) * 1.0,
        "favored_by": rng.uniform(-20, 20, n), "home": rng.integers(0, 2, n) * 1.0,
        "receives_second_half": rng.integers(0, 2, n) * 1.0,
    }  # fmt: skip
    model = engine.first_down.additive
    slow = 1 / (1 + np.exp(-model.matrix(s)[0] @ model.weights))
    assert np.allclose(model.predict(s), slow)


def test_the_model_file_is_small():
    assert MODEL.stat().st_size < 1_000_000


# --- Raw files -----------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def tables():
    return data.build_tables(data.load_plays(RAW))


@pytest.mark.live
def test_first_down_table(tables):
    rows = tables.first_downs
    assert rows.select("game_id", "play_id").is_duplicated().sum() == 0
    assert rows["season"].min() == 1999 and rows["season"].max() == 2025
    assert rows["qtr"].max() == 4
    # Tied games are kept, as half a win for each side.
    tied = tables.games.filter(pl.col("home_won") == 0.5)
    assert tied.height == 15
    assert (rows.filter(pl.col("game_id").is_in(tied["game_id"].to_list()))["won"] == 0.5).all()


@pytest.mark.live
def test_shipped_model_comes_from_these_tables(tables, engine):
    again = fit(tables)
    state = first_down(score_diff=-3)
    assert again.win_probability(state) == pytest.approx(engine.win_probability(state), abs=0.002)
    ones = dict.fromkeys(tables.games["game_id"], 1)
    resampled = fit(tables, ones)
    assert resampled.win_probability(state) == pytest.approx(again.win_probability(state), abs=1e-3)


@pytest.mark.live
def test_continuity_on_real_kickoffs(tables, engine):
    """T3. With a quarter or more left, the kick and what follows it are worth the same."""
    left = pl.col("half_seconds") + 1800 * pl.col("first_half")
    for season in (2005, 2014, 2023, 2024, 2025):
        kicks = evaluate.usable_kicks(tables.seasons(season, season)).filter(left >= 900)
        before = engine.win_probability(evaluate.states(kicks, "kickoff"))
        assert abs(before.mean() - evaluate.value_after(engine, kicks).mean()) < 0.003
