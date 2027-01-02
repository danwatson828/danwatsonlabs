"""Third down with a late lead: run, or throw for the first down.

    uv run python -m nfl.third_down check    # real games from 2010-23 each fit never saw
    uv run python -m nfl.third_down          # the app's file: how often each converts

A run keeps the clock moving or costs the other team a timeout. A throw converts more often, and
stops the clock when it falls incomplete. Each way a play can end is valued by the win probability
model, with a punt after a failure. Rules for using it: docs/evals/nfl-clock-v0.md
"""

import json
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass

import numpy as np
import polars as pl
from scipy.optimize import minimize
from scipy.special import expit

from nfl.download import RAW
from nfl.no_score import ORIGINS, WORKERS
from nfl.wp import engine as wp
from nfl.wp.data import SEALED_FROM, build_tables, load_plays
from nfl.wp.engine import MODEL, Engine
from nfl.wp.first_down import PUNT, PUNT_NET, PUNT_TOUCHBACK

OUT = MODEL.parent / "gamecall" / "third-down.json"
LATE = 300  # inside five minutes, going out of bounds stops the clock
SNAP, NEXT, WARNING = 5, 44, 120  # a play; a play and the full play clock after it
MOST = 8  # a one-score lead
CHOICES = ("run", "throw")
TO_GO = (1, 2, 3, 4, 5, 6, 7, 8, 10)
EXTRA = (
    "play_type", "out_of_bounds", "incomplete_pass", "qb_kneel", "qb_scramble", "interception",
    "fumble_lost", "penalty",
)  # fmt: skip


def third_downs(plays: pl.DataFrame) -> pl.DataFrame:
    """Third downs in the last five minutes by a team ahead by 1 to 8, and how each ended."""
    c = pl.col
    yes = lambda e: e.fill_null(False)  # noqa: E731
    after = ["posteam", "down", "yardline_100"]
    return (
        plays.filter(c("down").is_not_null() & c("posteam").is_not_null())
        .with_columns(c(x).shift(-1).over("game_id").alias(f"next_{x}") for x in after)
        .with_columns(
            lead=c("posteam_score") - c("defteam_score"),
            kept=yes(c("next_posteam") == c("posteam")),
            scored=yes(c("td_team") == c("posteam")),
            lost=yes((c("interception") == 1) | (c("fumble_lost") == 1)),
            stopped=yes((c("incomplete_pass") == 1) | (c("out_of_bounds") == 1)),
            throw=yes((c("play_type") == "pass") | (c("qb_scramble") == 1)),
        )
        .with_columns(converted=c("scored") | (c("kept") & yes(c("next_down") == 1)))
        .with_columns(gain=c("yardline_100") - c("next_yardline_100"))
        .filter(
            (c("qtr") == 4)
            & (c("half_seconds_remaining") <= LATE)
            & c("lead").is_between(1, MOST)
            & (c("down") == 3)
            & c("play_type").is_in(["run", "pass"])
            & yes(c("qb_kneel") != 1)
        )
    )


@dataclass
class Rates:
    """How one choice ends. The chance of a first down falls with the log of the distance."""

    start: float
    slope: float
    lost: float
    convert_stops: float  # share of first downs that end out of bounds
    fail_stops: float  # share of failures that stop the clock
    gain: float  # yards past the marker on a first down

    def converts(self, to_go) -> np.ndarray:
        return expit(self.start + self.slope * np.log(to_go))

    @classmethod
    def fit(cls, rows: pl.DataFrame, weight: np.ndarray) -> "Rates":
        x = np.log(rows["ydstogo"].to_numpy().clip(1))
        y = rows["converted"].to_numpy().astype(float)

        def loss(b: np.ndarray) -> float:
            m = b[0] + b[1] * x
            return float((weight * (np.logaddexp(0, m) - y * m)).sum())

        start, slope = minimize(loss, np.zeros(2), method="L-BFGS-B").x
        lost, stopped = rows["lost"].to_numpy(), rows["stopped"].to_numpy()
        won, failed = y == 1, (y == 0) & ~lost
        past = (rows["gain"] - rows["ydstogo"]).fill_null(0).to_numpy()
        mean = lambda v, here: float(np.average(v[here], weights=weight[here]))  # noqa: E731
        every = np.ones(len(y), bool)
        return cls(
            start, slope, mean(lost, every), mean(stopped, won), mean(stopped, failed),
            float(np.clip(mean(past, won), 0, 20)),
        )  # fmt: skip


def rates(rows: pl.DataFrame, drawn: dict[str, int] | None = None) -> dict[str, Rates]:
    out = {}
    for name in CHOICES:
        own = rows.filter(pl.col("throw") == (name == "throw"))
        count = [1 if drawn is None else drawn.get(g, 0) for g in own["game_id"]]
        out[name] = Rates.fit(own, np.array(count, float))
    return out


def next_snap(seconds: np.ndarray) -> np.ndarray:
    """The clock at the next snap when the play ends in bounds and nobody calls timeout."""
    runs = seconds - NEXT
    warned = (seconds > WARNING) & (runs < WARNING)
    return np.maximum(np.where(warned, np.minimum(seconds - SNAP, WARNING), runs), 0)


def value(model: Engine, rate: Rates, s: dict[str, np.ndarray]) -> np.ndarray:
    """The leader's chance of winning with one choice. `s`: seconds, to_go, spot, lead, mine,
    other, favored_by, home and season, as arrays."""

    def first_down(ours: bool, seconds, spot, other) -> np.ndarray:
        sign = 1 if ours else -1
        frame = pl.DataFrame({
            "kind": ["first_down"] * len(seconds), "season": s["season"], "quarter": 4,
            "seconds_left": np.maximum(seconds, 0).astype(float), "score_diff": sign * s["lead"],
            "favored_by": sign * s["favored_by"], "home": s["home"] if ours else 1 - s["home"],
            "timeouts": s["mine"] if ours else other, "opponent_timeouts": other if ours
            else s["mine"], "yards_to_goal": np.clip(spot, 1, 99).astype(float),
        }, strict=False)  # fmt: skip
        p = np.where(s["lead"] > 0, 1.0, 0.0) if ours else np.zeros(len(seconds))
        live = np.asarray(seconds) > 0
        if live.any():
            p[live] = model.win_probability(frame.filter(pl.Series(live)))
        return p if ours else 1 - p

    def punt(seconds, other) -> np.ndarray:
        lands = s["spot"] - PUNT_NET
        return first_down(
            False, seconds - PUNT, np.where(lands > 0, 100 - lands, PUNT_TOUCHBACK), other
        )

    def moving(after) -> np.ndarray:
        """In bounds: the other team stops the clock if that helps it."""
        runs, stop = after(next_snap(s["seconds"]), s["other"]), s["seconds"] - SNAP
        called = after(stop, np.maximum(s["other"] - 1, 0))
        return np.where(s["other"] > 0, np.minimum(runs, called), runs)

    def kept(seconds, other) -> np.ndarray:
        return first_down(True, seconds, s["spot"] - s["to_go"] - rate.gain, other)

    stop = s["seconds"] - SNAP
    good = (1 - rate.convert_stops) * moving(kept) + rate.convert_stops * kept(stop, s["other"])
    bad = (1 - rate.fail_stops) * moving(punt) + rate.fail_stops * punt(stop, s["other"])
    turnover = first_down(False, stop, 100 - s["spot"] + s["to_go"], s["other"])
    p = rate.converts(s["to_go"])
    p = np.minimum(p, 1 - rate.lost)
    return p * good + rate.lost * turnover + (1 - p - rate.lost) * bad


# --- Real games ----------------------------------------------------------------------------------


def held_out(origin: tuple[int, int]) -> pl.DataFrame:
    last, end = origin
    plays = load_plays(RAW, EXTRA)
    old = plays.filter(pl.col("season") <= last)
    model, found = wp.fit(build_tables(old)), rates(third_downs(old))
    games = pl.read_csv(RAW / "games.csv", infer_schema_length=None).select(
        "game_id", home_side="home_team", margin=pl.col("home_score").cast(pl.Float64, strict=False)
        - pl.col("away_score").cast(pl.Float64, strict=False),
    )  # fmt: skip
    rows = third_downs(plays.filter((pl.col("season") > last) & (pl.col("season") <= end)))
    rows = rows.filter(
        (pl.col("yardline_100") >= 45) & (pl.col("half_seconds_remaining") >= 45)
    ).join(games, on="game_id")
    at_home = (rows["posteam"] == rows["home_side"]).to_numpy()
    s = {
        "seconds": rows["half_seconds_remaining"].to_numpy().astype(float),
        "to_go": rows["ydstogo"].to_numpy().astype(float).clip(1),
        "spot": rows["yardline_100"].to_numpy().astype(float),
        "lead": rows["lead"].to_numpy().astype(int),
        "mine": rows["posteam_timeouts_remaining"].to_numpy().astype(int).clip(0, 3),
        "other": rows["defteam_timeouts_remaining"].to_numpy().astype(int).clip(0, 3),
        "favored_by": np.where(at_home, 1, -1) * rows["spread_line"].to_numpy(),
        "home": np.where(rows["location"].to_numpy() == "Neutral", 0.5, at_home.astype(float)),
        # Later kickoff rules don't matter to a first down.
        "season": np.full(rows.height, last),
    }
    run, throw = (value(model, found[c], s) for c in CHOICES)
    margin = np.where(at_home, 1, -1) * rows["margin"].to_numpy()
    return rows.select("game_id", "throw").with_columns(
        run=run, pick=throw, won=0.5 + 0.5 * np.sign(margin), seconds=s["seconds"],
    )  # fmt: skip


def check() -> None:
    with ProcessPoolExecutor(WORKERS) as pool:
        rows = pl.concat(pool.map(held_out, ORIGINS))
    rows = rows.with_columns(
        said=pl.when("throw").then("pick").otherwise("run"), edge=pl.col("pick") - pl.col("run")
    )
    rng = np.random.default_rng(2026)
    for name, g in (("run", rows.filter(~pl.col("throw"))), ("throw", rows.filter("throw"))):
        one = g.group_by("game_id").agg(d=(pl.col("won") - pl.col("said")).sum(), n=pl.len())
        d, n = one["d"].to_numpy(), one["n"].to_numpy()
        pick = rng.integers(0, len(d), (2000, len(d)))
        low, high = 100 * np.quantile(d[pick].sum(1) / n[pick].sum(1), [0.05, 0.95])
        print(
            f"{name}: {g.height} plays, {len(d)} games, said {100 * g['said'].mean():.1f}, "
            f"won {100 * g['won'].mean():.1f}, gap 90% range {low:+.1f} to {high:+.1f}"
        )
    print(rows["edge"].describe())
    side = rows.with_columns(better=pl.when(pl.col("edge") > 0).then(pl.lit("throw"))
                             .otherwise(pl.lit("run")))  # fmt: skip
    print(
        side.group_by("better", "throw")
        .agg(pl.len(), pl.col("said").mean().round(3), pl.col("won").mean().round(3))
        .sort("better", "throw")
    )


# --- The app's file ------------------------------------------------------------------------------


def spread(rows: pl.DataFrame, count: int = 200) -> dict[str, np.ndarray]:
    """How much the chance of a first down moves when whole games are resampled."""
    from nfl.draws import resample

    ids = rows["game_id"].to_list()
    fits = [rates(rows, resample(ids, i)) for i in range(count)]
    return {
        c: np.quantile([f[c].converts(np.array(TO_GO)) for f in fits], [0.05, 0.95], axis=0)
        for c in CHOICES
    }


def main() -> None:
    """Only what was measured. The win chances failed their check, so the app doesn't get them."""
    rows = third_downs(load_plays(RAW, EXTRA))
    found, wide = rates(rows), spread(rows)
    whole = lambda v: np.round(100 * np.asarray(v)).astype(int).tolist()  # noqa: E731
    file = {
        "toGo": TO_GO, "seasons": [1999, SEALED_FROM - 1],
        **{c: {
            "plays": rows.filter(pl.col("throw") == (c == "throw")).height,
            "converts": whole(found[c].converts(np.array(TO_GO))),
            "low": whole(wide[c][0]), "high": whole(wide[c][1]),
            "lost": round(100 * found[c].lost, 1), "stops": whole(found[c].fail_stops),
        } for c in CHOICES},
    }  # fmt: skip
    OUT.write_text(json.dumps(file, separators=(",", ":")) + "\n")
    print(OUT.read_text())


if __name__ == "__main__":
    check() if sys.argv[1:] == ["check"] else main()
