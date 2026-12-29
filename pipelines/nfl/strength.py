"""Would knowing more about the teams help? Methodology, section 5. Seasons before 2024 only.

    uv run python -m nfl.strength go     # converting on third and fourth down
    uv run python -m nfl.strength wp     # win probability at first downs

The models know a team by its point spread and total. Two things are tried on top:

- **Ratings:** how often the offense's plays succeed and the defense's opponents' do, from earlier
  games only. Recent games count more and few games count less.
- **Today:** how much better the offense is doing than those ratings expected, from plays already
  run in this game. For third and fourth downs, also its short-yardage plays so far today.

A play succeeds if it gains 40% of the yards to go on first down, 60% on second, all of them after.
The settings below were set once and not searched. Nothing here changes a shipped model.
Results: docs/evals/nfl-team-strength-v0.md
"""

import sys

import numpy as np
import polars as pl

from nfl.download import RAW
from nfl.fourth import go
from nfl.fourth.data import build_tables, load_plays
from nfl.fourth.search import compare, good, log_loss
from nfl.wp import first_down as fd
from nfl.wp.first_down import Additive, Line
from nfl.wp.search import LAST

GAME_WEIGHT = 0.92  # each game back counts this much of the one after it: half after 8 games
PRIOR_PLAYS = 150  # a rating starts as this many average plays
TODAY_PLAYS = 60  # today's surprise is held back as if this many plays had gone as expected
SHORT, SHORT_PLAYS = 3, 4  # yards to go, and the same for short-yardage plays
FEATURES = ["offense", "defense", "today", "today_defense", "short_today"]


def successes(plays: pl.DataFrame) -> pl.DataFrame:
    """Every run and pass that stood, and whether it did its job."""
    need = pl.when(pl.col("down") == 1).then(0.4).when(pl.col("down") == 2).then(0.6).otherwise(1.0)
    return (
        plays.filter(
            pl.col("down").is_not_null()
            & ((pl.col("rush_attempt") == 1) | (pl.col("pass_attempt") == 1))
            & (pl.col("qb_kneel").fill_null(0) == 0)
            & (pl.col("qb_spike").fill_null(0) == 0)
        )
        .with_columns(
            good=(
                (pl.col("yards_gained") >= need * pl.col("ydstogo"))
                & (pl.col("interception").fill_null(0) == 0)
                & (pl.col("fumble_lost").fill_null(0) == 0)
            ).cast(pl.Float64),
            short=(pl.col("down") >= 3) & (pl.col("ydstogo") <= SHORT),
        )
        .select("game_id", "play_id", "season", "posteam", "defteam", "good", "short")
        .sort("game_id", "play_id")
    )


def ratings(plays: pl.DataFrame, order: dict[str, int]) -> pl.DataFrame:
    """Each team's offense and defense before each of its games, as success above average."""
    usual = plays.group_by("season").agg(usual=pl.col("good").mean())
    # The average a team is held to is last season's, which was known before this one began.
    # The first season has none before it, so it uses its own.
    first = usual.filter(pl.col("season") == pl.col("season").min())
    base = dict(usual.with_columns(pl.col("season") + 1).iter_rows()) | dict(first.iter_rows())
    out = []
    for side, name in (("posteam", "offense"), ("defteam", "defense")):
        games = (
            plays.group_by("game_id", "season", side)
            .agg(n=pl.len(), good=pl.col("good").sum())
            .with_columns(order=pl.col("game_id").replace_strict(order))
            .sort("order")
        )
        kept: dict[str, tuple[float, float]] = {}
        rows = []
        for game, season, team, n, wins, _ in games.iter_rows():
            total, extra = kept.get(team, (0.0, 0.0))
            rows.append((game, team, extra / (total + PRIOR_PLAYS)))
            above = wins - n * base[season]
            kept[team] = (GAME_WEIGHT * total + n, GAME_WEIGHT * extra + above)
        out.append(pl.DataFrame(rows, schema=["game_id", side, name], orient="row"))
    offense, defense = out
    pairs = plays.select("game_id", "season", "posteam", "defteam").unique()
    return (
        pairs.join(offense, on=["game_id", "posteam"])
        .join(defense, on=["game_id", "defteam"])
        .with_columns(usual=pl.col("season").replace_strict(base))
    )


def features(plays: pl.DataFrame, order: dict[str, int]) -> pl.DataFrame:
    """What was known before every play: ratings, and today's surprises on both sides."""
    done = successes(plays)
    known = ratings(done, order)
    done = done.join(known.drop("season"), on=["game_id", "posteam", "defteam"], how="left")
    done = done.with_columns(
        over=pl.col("good") - pl.col("usual") - pl.col("offense") - pl.col("defense")
    )
    usual_short = done.filter("short")["good"].mean()
    done = done.sort("game_id", "play_id").with_columns(
        n=pl.int_range(pl.len()).over(["game_id", "posteam"]) + 1,
        sum=pl.col("over").cum_sum().over(["game_id", "posteam"]),
        short_n=pl.col("short").cast(pl.Float64).cum_sum().over(["game_id", "posteam"]),
        short_sum=pl.when("short").then(pl.col("good") - usual_short).otherwise(0.0)
        .cum_sum().over(["game_id", "posteam"]),
    )  # fmt: skip
    after = done.select(
        "game_id", "posteam", "play_id",
        today=pl.col("sum") / (pl.col("n") + TODAY_PLAYS),
        short_today=pl.col("short_sum") / (pl.col("short_n") + SHORT_PLAYS),
    ).sort("play_id")  # fmt: skip
    every = plays.filter(pl.col("posteam").is_not_null()).select(
        "game_id", "play_id", "posteam", "defteam"
    ).sort("play_id")  # fmt: skip
    # Strictly earlier plays, so a play never sees its own result.
    before = {
        "on": "play_id",
        "strategy": "backward",
        "allow_exact_matches": False,
        "check_sortedness": False,
    }
    return (
        every.join_asof(after, by=["game_id", "posteam"], **before)
        .join_asof(
            after.select("game_id", "play_id", "today", defteam="posteam").rename(
                {"today": "today_defense"}
            ),
            by=["game_id", "defteam"],
            **before,
        )
        .join(known.drop("season", "usual"), on=["game_id", "posteam", "defteam"], how="left")
        .select("game_id", "play_id", *(pl.col(c).fill_null(0.0) for c in FEATURES))
    )


def conversion(*names: str):
    """The shipped conversion model with these features added as straight lines."""

    def predict(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
        def state(rows: pl.DataFrame) -> dict[str, np.ndarray]:
            return go.inputs(rows) | {c: 10 * rows[c].to_numpy() for c in names}

        def terms(s):
            rising, free = go.convert_terms(s)
            one = np.ones_like(s["fourth"])
            return rising, [*free, *((Line(), s[c], [one, s["fourth"]]) for c in names)]

        model = Additive.fit(state(train), good(train), np.ones(train.height), go.RIDGE, terms)
        return model.predict(state(test))

    return predict


def win(*names: str):
    """The shipped win probability model, with these features added to its smooth half."""

    def predict(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
        def state(rows: pl.DataFrame) -> dict[str, np.ndarray]:
            return fd.inputs(rows) | {c: 10 * rows[c].to_numpy() for c in names}

        def terms(s):
            rising, free = fd.late_terms(s)
            left = fd.share_left(s)
            return rising, [*free, *((Line(), s[c], [left, np.sqrt(left)]) for c in names)]

        s, y = state(train), train["success"].cast(pl.Float64).to_numpy()
        keep = ~fd.can_kneel_out(s)
        s, y, one = {k: v[keep] for k, v in s.items()}, y[keep], np.ones(keep.sum())
        smooth = Additive.fit(s, y, one, fd.RIDGE, terms)
        trees = fd.Trees.fit(s, y, one, fd.TreeSettings())
        new = state(test)
        return np.where(fd.can_kneel_out(new), 1.0, fd.Blend(smooth, trees).predict(new))

    return predict


def main(which: str) -> None:
    plays = load_plays(RAW).filter(pl.col("season") <= LAST)
    dates = pl.read_csv(RAW / "games.csv", infer_schema_length=None).sort("gameday", "game_id")
    order = {g: i for i, g in enumerate(dates["game_id"])}
    known = features(plays, order)
    recent = {"all": pl.lit(True), "2022-23": pl.col("season") >= 2022}
    if which == "go":
        rows = build_tables(plays).goes.join(known, on=["game_id", "play_id"], how="left")
        rows = rows.with_columns(pl.col(FEATURES).fill_null(0.0))
        model, slices = conversion, recent | {"fourth": pl.col("fourth") == 1}
    else:
        from nfl.wp.data import build_tables as wp_tables

        rows = wp_tables(plays).first_downs.join(known, on=["game_id", "play_id"], how="left")
        rows = rows.with_columns(pl.col(FEATURES).fill_null(0.0), success=pl.col("won"))
        model = win
        slices = recent | {"Q2-Q3": pl.col("qtr").is_between(2, 3), "Q4": pl.col("qtr") == 4}
    tries = {
        "ships": (),
        "plus ratings": ("offense", "defense"),
        "plus today": ("today", "today_defense"),
        "plus both": ("offense", "defense", "today", "today_defense"),
    }
    if which == "go":
        tries["plus short yardage today"] = ("short_today",)
    compare(rows, {k: model(*v) for k, v in tries.items()}, log_loss, slices)


if __name__ == "__main__":
    main(sys.argv[1])
