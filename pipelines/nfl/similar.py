"""Pack past decisions into the small files behind "Similar situations" in the Gamecall app.

    uv run python -m nfl.similar

Reads the committed decisions table and nothing else, leaving out a sealed season. Writes to
`data/nfl/gamecall/similar/`:

- `recent.bin.gz`: fourth downs since 2018, when coaches began going for it more.
- `older.bin.gz`: fourth downs from 1999 to 2017. The app asks for it only if it has to look back.
- `tries.bin.gz`: tries since 2015, when the extra point moved back to the 15.
- `checks.json`: counts from the table itself, which the app's own search has to match.

A file is a 4-byte length, that much JSON, then one byte a play for each of `COLUMNS` in turn.
No play descriptions: a play is its game, its state, the choice and the result.
"""

import gzip
import json
import struct

import numpy as np
import polars as pl

from nfl.wp.data import SHOWN_THROUGH
from nfl.wp.engine import MODEL

DECISIONS = MODEL.parent / "decisions.parquet"
OUT = MODEL.parent / "gamecall" / "similar"
BOLDER, LONG_KICK = 2018, 2015
# `call` and `elapsed` are two bytes each, stored as steps from the play before, because small
# steps pack well. `game` is stored the same way. Overtime starts at 3,600 seconds.
COLUMNS = [
    "game", "call_high", "call_low", "elapsed_high", "elapsed_low", "home", "us", "them",
    "to_goal", "to_go", "result",
]  # fmt: skip
RESULT = ["choice", "outcome", "success", "fake", "scored_on"]
# game_id keeps the codes of the day, and the rest of the app uses today's.
TODAY = {"OAK": "LV", "SD": "LAC", "STL": "LA"}


def load() -> pl.DataFrame:
    """Every decision the app may show, in order."""
    quarter = pl.min_horizontal("quarter", pl.lit(5)).cast(pl.Int64)
    long = pl.col("quarter").is_in([1, 3])
    clock = (
        pl.when(pl.col("quarter") > 4)
        .then(900 - pl.col("game_seconds_left").cast(pl.Int64).clip(0, 900))
        .otherwise(
            900
            - (pl.col("half_seconds_left").cast(pl.Int64) - pl.when(long).then(900).otherwise(0))
        )
    )
    return (
        pl.scan_parquet(DECISIONS)
        .filter(pl.col("season") <= SHOWN_THROUGH)
        .collect()
        .with_columns(
            # A play at 0:00 still belongs to the quarter that's ending.
            elapsed=(quarter - 1) * 900 + clock.clip(0, 899),
            fake=pl.col("execution") == "fake",
            scored_on=pl.col("points_against") > 0,
            is_try=pl.col("decision_type") == "try",
            margin=pl.col("team_score") - pl.col("opponent_score"),
        )
        .sort("season", "game_id", "play_id")
    )


def parts(d: pl.DataFrame) -> dict[str, pl.DataFrame]:
    fourth, season = ~pl.col("is_try"), pl.col("season")
    return {
        "recent": d.filter(fourth, season >= BOLDER),
        "older": d.filter(fourth, season < BOLDER),
        "tries": d.filter("is_try", season >= LONG_KICK),
    }


def steps(x: np.ndarray) -> np.ndarray:
    return np.diff(x.astype(np.uint16), prepend=np.uint16(0))


def pack(d: pl.DataFrame) -> bytes:
    games = d.unique("game_id", maintain_order=True)
    place = d["game_id"].replace_strict(games["game_id"], np.arange(games.height)).to_numpy()
    results = d.select(RESULT).unique().sort(RESULT)
    result = d.join(
        results.with_row_index("result"), on=RESULT, how="left", nulls_equal=True,
        maintain_order="left",
    )["result"]  # fmt: skip
    game, call, elapsed = (
        steps(place),
        steps(d["play_id"].to_numpy()),
        steps(d["elapsed"].to_numpy()),
    )
    columns = {
        "game": game, "call_high": call >> 8, "call_low": call & 255,
        "elapsed_high": elapsed >> 8, "elapsed_low": elapsed & 255,
        "home": d["is_home"], "us": d["team_score"], "them": d["opponent_score"],
        "to_goal": d["yards_to_goal"], "to_go": d["yards_to_go"].fill_null(0), "result": result,
    }  # fmt: skip
    body = b""
    for name in COLUMNS:
        x = np.asarray(columns[name]).astype(np.int64)
        if x.min() < 0 or x.max() > 255:
            raise ValueError(f"{name} doesn't fit in a byte")
        body += x.astype(np.uint8).tobytes()
    at = games.with_row_index("at")
    head = {
        "plays": d.height,
        "columns": COLUMNS,
        "games": games["game_id"].to_list(),
        "playoffs": at.filter(pl.col("season_type") == "POST")["at"].to_list(),
        "neutral": at.filter("neutral_site")["at"].to_list(),
        "today": TODAY,
        "results": results.rows(),
    }
    text = json.dumps(head, separators=(",", ":")).encode()
    return gzip.compress(struct.pack("<I", len(text)) + text + body, 9, mtime=0)


def checks(d: pl.DataFrame, n: int = 60, seed: int = 11) -> list[dict]:
    """Searches with their answers, counted straight from the table."""
    rng, out = np.random.default_rng(seed), []
    pools = {False: d.filter(~pl.col("is_try")), True: parts(d)["tries"]}
    for i in range(n):
        is_try = i % 4 == 0
        pool = pools[is_try]
        r = pool.row(int(rng.integers(pool.height)), named=True)
        near = {
            "margin": (r["margin"], int(rng.integers(0, 9))),
            "elapsed": (r["elapsed"], int(rng.integers(100, 1500))),
        }
        if not is_try:
            near["yards_to_goal"] = (r["yards_to_goal"], int(rng.integers(2, 12)))
            near["yards_to_go"] = (r["yards_to_go"], int(rng.integers(0, 4)))
        ranges = {k: [int(x) - w, int(x) + w] for k, (x, w) in near.items()}
        since = LONG_KICK if is_try else [1999, BOLDER][i % 2]
        found = pool.filter(
            pl.col("season") >= since,
            *[pl.col(k).cast(pl.Int64).is_between(*v) for k, v in ranges.items()],
        )
        choices = found.group_by("choice").agg(pl.len(), pl.col("success").sum()).sort("choice")
        out.append({
            "try": is_try, "since": since, **ranges, "plays": found.height,
            "choices": {c: [k, int(s)] for c, k, s in choices.rows()},
        })  # fmt: skip
    return out


def main() -> None:
    d = load()
    OUT.mkdir(parents=True, exist_ok=True)
    for name, part in parts(d).items():
        body = pack(part)
        (OUT / f"{name}.bin.gz").write_bytes(body)
        print(name, part.height, "plays,", len(body) // 1024, "KB")
    seasons = {
        n: dict(p.group_by("season").len().sort("season").rows()) for n, p in parts(d).items()
    }
    text = json.dumps({"seasons": seasons, "searches": checks(d)}, indent=1)
    (OUT / "checks.json").write_text(text + "\n")


if __name__ == "__main__":
    main()
