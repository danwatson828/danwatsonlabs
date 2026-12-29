"""Does the whole engine hold up? Checks from the methodology, section 6, on seasons before 2024.

    uv run python -m nfl.checks chosen      # did teams win as often as their choice's value said?
    uv run python -m nfl.checks direction   # does a better situation ever look worse?
    uv run python -m nfl.checks labels      # how many real calls are clear, and how firm are they?

Results: docs/evals/nfl-whole-engine-v0.md
"""

import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import polars as pl

from nfl.download import RAW
from nfl.fourth import engine as fourth
from nfl.fourth.evaluate import from_decisions
from nfl.fourth.states import STATE_FIELDS
from nfl.wp import engine as wp
from nfl.wp.data import TRAIN_THROUGH, TUNE
from nfl.wp.evaluate import Games

SAMPLE = 1500
FRAGILE = 0.03  # a go call is fragile if converting this much less often would change it
CHOICES = ["go", "field_goal", "punt"]


def decisions(first: int, last: int) -> pl.DataFrame:
    """Real fourth downs in regulation, one row each."""
    return pl.read_parquet(wp.MODEL.parent / "decisions.parquet").filter(
        (pl.col("decision_type") == "fourth_down")
        & pl.col("season").is_between(first, last)
        & (pl.col("quarter") <= 4)
        & (pl.col("half_seconds_left") > 0)
        & pl.all_horizontal(pl.col("favored_by", "total_line", "roof").is_not_null())
    )


def values(model: fourth.FourthDown, win: wp.Engine, states: pl.DataFrame) -> np.ndarray:
    """The chance of winning, state x choice. NaN for a kick that's too long."""
    found = model.value(states, win)
    return np.column_stack(
        [
            found.filter(pl.col("action") == a).sort("row")["value"].fill_null(np.nan).to_numpy()
            for a in CHOICES
        ]
    )


def honest() -> tuple[wp.Engine, fourth.FourthDown]:
    """The shipped settings, fitted only on seasons before the ones scored here."""
    from nfl.fourth import data as fourth_data
    from nfl.wp import data as wp_data

    plays = fourth_data.load_plays(RAW).filter(pl.col("season") <= TRAIN_THROUGH)
    first = wp.FIRST_SEASON
    return (
        wp.fit(wp_data.build_tables(plays).seasons(first, TRAIN_THROUGH)),
        fourth.fit(fourth_data.build_tables(plays).seasons(first, TRAIN_THROUGH)),
    )


def results() -> pl.DataFrame:
    games = pl.read_csv(RAW / "games.csv", infer_schema_length=None)
    return games.select("game_id", "home_team", margin=pl.col("result").cast(pl.Float64))


def chosen() -> None:
    win, model = honest()
    rows = decisions(*TUNE).join(results(), on="game_id", how="left", maintain_order="left")
    home = (pl.col("team") == pl.col("home_team")).cast(pl.Int8) * 2 - 1
    won = rows.select(won=((home * pl.col("margin")).sign() + 1) / 2)["won"].to_numpy()
    worth = values(model, win, from_decisions(rows))
    pick = rows["choice"].replace_strict({c: i for i, c in enumerate(CHOICES)}).to_numpy()
    said = worth[np.arange(len(pick)), pick]
    ok = np.isfinite(said)
    best = np.nanmax(worth, axis=1)
    groups = {"every choice": ok} | {c: ok & (pick == i) for i, c in enumerate(CHOICES)}
    groups["went, and the model agreed"] = ok & (pick == 0) & (worth[:, 0] >= best)
    groups["went, and it didn't"] = ok & (pick == 0) & (worth[:, 0] < best)
    groups["kicked, and the model agreed"] = ok & (pick > 0) & (said >= best)
    groups["kicked, and it preferred going"] = ok & (pick > 0) & (worth[:, 0] >= best)
    groups["fourth quarter"] = ok & (rows["quarter"].to_numpy() == 4)
    for name, m in groups.items():
        games = Games(rows.filter(pl.Series(m))["game_id"])
        low, high = games.mean_range(won[m] - said[m])
        mean, *ends = (100 * v for v in ((won[m] - said[m]).mean(), low, high))
        print(
            f"{name:32} {m.sum():6,} said {100 * said[m].mean():.1f}, "
            f"won {100 * won[m].mean():.1f}: {mean:+.1f} ({ends[0]:+.1f} to {ends[1]:+.1f}),"
            f" {100 * (best - said)[m].mean():.1f} behind the model's pick"
        )


def direction() -> None:
    """Each change can only help the offense, so no choice should lose value from it."""
    win, model = wp.load(), fourth.load()
    rows = from_decisions(decisions(2018, 2023).sample(1000, seed=1))
    rows = rows.filter(
        (pl.col("yards_to_go") > 1) & (pl.col("yards_to_goal") > pl.col("yards_to_go"))
    )
    before = values(model, win, rows)
    changes = {
        "a yard less to go": pl.col("yards_to_go") - 1,
        "a yard closer, same distance": pl.col("yards_to_goal") - 1,
        "one more point": pl.col("score_diff") + 1,
        "favored by one more": pl.col("favored_by") + 1,
        "one more timeout": pl.min_horizontal(pl.col("timeouts") + 1, 3),
    }
    for name, change in changes.items():
        gain = values(model, win, rows.with_columns(change)) - before
        for i, choice in enumerate(CHOICES):
            g = 100 * gain[:, i][np.isfinite(gain[:, i])]
            print(
                f"{name:30} {choice:10} helps by {g.mean():+.2f} on average; worse by over 0.1 in "
                f"{100 * (g < -0.1).mean():.1f}%, over 0.5 in {100 * (g < -0.5).mean():.1f}%, "
                f"worst {g.min():+.2f}"
            )


_states = None


def _load(states: pl.DataFrame) -> None:
    global _states
    _states = states


def _draw(number: int) -> np.ndarray:
    from nfl.draws import folder

    model = fourth.load(folder() / f"fourth-{number:03}.json")
    return values(model, wp.load(folder() / f"wp-{number:03}.json"), _states)


def labels() -> None:
    """Uses the shipped refits. No results are looked at, only the situations and the choices."""
    from nfl.draws import DRAWS
    from nfl.ranges import MARGIN, label, part_of_game

    rows = decisions(*TUNE).sample(SAMPLE, seed=1)
    states = from_decisions(rows)
    win, model = wp.load(), fourth.load()
    main = values(model, win, states)
    with ProcessPoolExecutor(8, initializer=_load, initargs=(states,)) as pool:
        draws = np.array(list(pool.map(_draw, range(DRAWS))))
    part = [part_of_game(s) for s in states.to_dicts()]
    calls = [label(main[i], draws[:, i], MARGIN["gap"][p]) for i, p in enumerate(part)]
    best = np.array([c[0] for c in calls])
    near, legal = np.array([len(c[1]) for c in calls]), np.isfinite(main).sum(1)
    pick = rows["choice"].replace_strict({c: i for i, c in enumerate(CHOICES)}).to_numpy()
    print(
        f"{len(main):,} fourth downs: clear {100 * (near == 1).mean():.1f}%, "
        f"close {100 * ((near > 1) & (near < legal)).mean():.1f}%, "
        f"every option close {100 * (near == legal).mean():.1f}%"
    )
    for p in MARGIN["gap"]:
        here = np.array(part) == p
        print(f"{p}: {here.sum():,}, clear {100 * (near[here] == 1).mean():.1f}%")
    for i, c in enumerate(CHOICES):
        clear = (near == 1) & (best == i)
        agreed = 100 * (pick[clear] == i).mean()
        print(f"clear {c}: {clear.sum():,}, coaches agreed on {agreed:.1f}%")

    # What converting is worth over failing, and so what a lower chance of it would cost.
    parts = model.outcomes(states, "go")
    p = win.win_probability(parts.select(STATE_FIELDS))
    mine, row, chance = (parts[c].to_numpy() for c in ("mine", "row", "chance"))
    p = np.where(mine, p, 1 - p)
    good, bad = (
        np.bincount(row, m * chance * p, len(main)) / np.bincount(row, m * chance, len(main))
        for m in (mine, ~mine)
    )
    lead = main[:, 0] - np.nanmax(main[:, 1:], axis=1)
    room = (lead / (good - bad))[(near == 1) & (best == 0)]
    print(
        f"clear go calls that would flip if teams converted 3 points less often: "
        f"{100 * (room < FRAGILE).mean():.1f}%, 10 points: {100 * (room < 0.1).mean():.1f}%"
    )


if __name__ == "__main__":
    {"chosen": chosen, "direction": direction, "labels": labels}[sys.argv[1]]()
