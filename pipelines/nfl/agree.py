"""Does the engine agree with nfl4th on real fourth downs?

    uv run python -m nfl.agree            # labels 8,305 fourth downs, ~25 minutes, then compares
    uv run python -m nfl.agree again      # the same, without reusing the saved labels

nfl4th (nflverse, by Ben Baldwin and Sebastian Carl) publishes its own answers for every fourth
down. Put `pre_computed_go_boost_2022.rds` and `_2023.rds`, from the `nfl4th_infrastructure`
release of github.com/nflverse/nfl4th, in `nfl/data/raw/nfl4th/`. They stay out of git.

It's a second opinion, not the truth: both were fitted on much the same plays, these seasons
included. Results: docs/evals/nfl-agreement-v0.md
"""

import gzip
import struct
import sys
from concurrent.futures import ProcessPoolExecutor
from itertools import repeat
from pathlib import Path

import numpy as np
import polars as pl

from nfl.checks import CHOICES, decisions, values
from nfl.download import RAW
from nfl.fourth.evaluate import from_decisions
from nfl.wp.evaluate import Games

SEASONS = (2022, 2023)
THEIRS = ["go_wp", "fg_wp", "punt_wp"]  # in the order of CHOICES
CALLS = RAW / ".agree.parquet"
WORKERS = 6
NA_INT = -(2**31)


# --- Reading nfl4th's files ----------------------------------------------------------------------


def read_rds(path: Path) -> pl.DataFrame:
    """A data frame saved by R's `saveRDS`. Reads numbers and text only, and never runs anything.
    Whatever R saved after the columns and their names is left unread."""
    data, at = gzip.decompress(path.read_bytes()), 2
    if data[:2] != b"X\n":
        raise ValueError("not an RDS file in R's binary format")

    def whole() -> int:
        nonlocal at
        at += 4
        return struct.unpack_from(">i", data, at - 4)[0]

    def array(kind: str) -> pl.Series:
        nonlocal at
        out = np.frombuffer(data, kind, whole(), at)
        at += out.nbytes
        if kind == ">f8":
            return pl.Series(out.astype("f8")).fill_nan(None)
        return pl.Series(out.astype("i8")).replace(NA_INT, None)

    def item():
        nonlocal at
        flags = whole()
        kind = flags & 255
        if flags & 0x200:
            raise ValueError("can't read a column with attributes, such as a factor or a date")
        if kind == 9:  # one piece of text; a missing one has length -1
            size = whole()
            at += max(size, 0)
            return None if size < 0 else data[at - size : at].decode()
        if kind == 16:
            return [item() for _ in range(whole())]
        if kind in (10, 13):
            return array(">i4")
        if kind == 14:
            return array(">f8")
        raise ValueError(f"can't read R type {kind}")

    version, _, _ = whole(), whole(), whole()
    if version == 3:
        size = whole()
        at += size  # which encoding its text is in
    if whole() & 255 != 19:
        raise ValueError("not a data frame")
    columns = [item() for _ in range(whole())]
    # Then a linked list of attributes, each a name (type 1) and a value. "names" comes first.
    if whole() & 255 != 2 or whole() & 255 != 1 or item() != "names":
        raise ValueError("the columns have no names")
    return pl.DataFrame(dict(zip(item(), columns, strict=True)))


# --- Our calls -----------------------------------------------------------------------------------


def _one(number: int, states: pl.DataFrame) -> np.ndarray:
    """One refit's answers, with its own last two minutes. Number -1 is the shipped fit."""
    from nfl.draws import folder
    from nfl.endgame import Mixed
    from nfl.endgame_draws import saved
    from nfl.fourth import engine as fourth
    from nfl.wp import engine as wp

    paths = [folder() / f"{kind}-{number:03}.json" for kind in ("wp", "fourth")]
    if number < 0:
        paths = [wp.MODEL, fourth.MODEL]
    return values(fourth.load(paths[1]), Mixed.of(wp.load(paths[0]), saved(number)), states)


WARNED_FROM = 135  # seconds, `LATE` in packages/gamecall-engine/src/warning.ts


def warned(s: dict) -> bool:
    """Where the chance of winning itself is weak: `warningFor` in
    packages/gamecall-engine/src/warning.ts, before it lets some late fourth downs have a label
    (`nfl.ranges.late_kind`). Past games mark these plays."""
    return s["quarter"] == 4 and s["seconds_left"] <= WARNED_FROM and abs(s["score_diff"]) <= 8


def calls() -> pl.DataFrame:
    """Every regulation fourth down, with our answer and label as the app would show them."""
    from nfl.draws import DRAWS
    from nfl.ranges import app_margin, label, late_kind, part_of_game

    rows = decisions(*SEASONS)
    states = from_decisions(rows)
    with ProcessPoolExecutor(WORKERS) as pool:
        main, *refits = pool.map(_one, range(-1, DRAWS), repeat(states))
    refits = np.array(refits)
    out = []
    for i, s in enumerate(states.to_dicts()):
        s["decision_type"] = "fourth_down"
        margin = app_margin(s)
        best, near, (_, low, _) = label(main[i], refits[:, i], margin or 0)
        out.append(
            {
                "ours": CHOICES[best],
                "label": "none" if margin is None else "clear" if len(near) == 1 else "close",
                "part": "last_90" if late_kind(s) else part_of_game(s),
                "sure_by": 100 * float(low.min()),  # the least it's ahead by, over the range
                **{f"our_{c}": v for c, v in zip(CHOICES, main[i].tolist(), strict=True)},
            }
        )
    return pl.concat([rows, pl.DataFrame(out)], how="horizontal")


# --- The comparison ------------------------------------------------------------------------------


def joined(ours: pl.DataFrame, theirs: pl.DataFrame) -> pl.DataFrame:
    """Both answers for the plays that have both. nfl4th's pick is the option it values highest."""
    found = ours.join(
        theirs.with_columns(pl.col("play_id").cast(ours["play_id"].dtype)),
        on=["game_id", "play_id"],
        how="inner",
        validate="1:1",
    )
    worth = found.select(THEIRS).fill_null(-1).to_numpy()
    mine = found["ours"].replace_strict({c: i for i, c in enumerate(CHOICES)}).to_numpy()
    at = np.arange(found.height)
    return found.with_columns(
        theirs=pl.Series([CHOICES[i] for i in worth.argmax(1)]),
        # What our pick gives up, in points, if nfl4th is right.
        cost=pl.Series(
            100 * (worth.max(1) - np.where(worth[at, mine] < 0, np.nan, worth[at, mine]))
        ),
    ).with_columns(same=pl.col("ours") == pl.col("theirs"))


def report(d: pl.DataFrame) -> None:
    def line(name: str, some: pl.DataFrame) -> None:
        if not some.height:
            return
        same = some["same"].to_numpy().astype(float)
        low, high = Games(some["game_id"]).mean_range(same)
        apart = some.filter(~pl.col("same"))["cost"].drop_nans()
        print(
            f"{name:34} {some.height:6,}  same {100 * same.mean():5.1f}% "
            f"({100 * low:.1f} to {100 * high:.1f}), {int((1 - same).sum())} differ, "
            f"by {apart.mean() or 0:.1f} points on average, {apart.max() or 0:.1f} at most"
        )

    clear = d.filter(pl.col("label") == "clear")
    line("clear", clear)
    for name in ("close", "none"):
        line(name, d.filter(pl.col("label") == name))
    line("all", d)
    for c in CHOICES:
        line(f"clear, ours: {c}", clear.filter(pl.col("ours") == c))
    for p in ("earlier", "fourth_quarter", "late_and_close", "last_90"):
        line(f"clear, {p}", clear.filter(pl.col("part") == p))
    for s in SEASONS:
        line(f"clear, {s}", clear.filter(pl.col("season") == s))
    firm = pl.col("boot_pct") >= 90
    line("clear, and nfl4th is 90% sure too", clear.filter(firm))
    line("nfl4th is 90% sure, ours is close", d.filter(firm & (pl.col("label") == "close")))


if __name__ == "__main__":
    if not CALLS.exists() or "again" in sys.argv:
        calls().write_parquet(CALLS)
    theirs = pl.concat(
        [read_rds(RAW / "nfl4th" / f"pre_computed_go_boost_{s}.rds") for s in SEASONS]
    )
    report(joined(pl.read_parquet(CALLS), theirs))
