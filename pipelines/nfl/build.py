"""Build the decisions table from the pinned files. Deterministic.

uv run python -m nfl.build
"""

import hashlib
import json
import re
import sys
from pathlib import Path

import polars as pl

from nfl.decisions import RAW_COLUMNS, classify, corrections, second_half_receiver, to_table
from nfl.download import RAW, PinError, verify_inputs
from nfl.sources import load_sources

OUT = Path(__file__).parents[2] / "data" / "nfl"
CHOICES = ["go", "field_goal", "punt", "extra_point", "two_point"]


def built_with(path: Path) -> str:
    """The nflfastR version that built a file, from the R attributes stored in it."""
    found = re.findall(r"\n(\d+\.\d+\.\d+(?:\.\d+)?)\n", pl.read_parquet_metadata(path)["r"][:2000])
    if len(found) != 1:
        raise ValueError(f"{path.name}: can't read its nflfastR version")
    return found[0]


def load_plays(raw: Path) -> tuple[pl.DataFrame, dict[str, str]]:
    frames, versions = [], {}
    for source in load_sources():
        if source.kind == "pbp":
            path = raw / source.filename
            versions[str(source.season)] = built_with(path)
            frames.append(pl.read_parquet(path, columns=RAW_COLUMNS).select(RAW_COLUMNS))
    return pl.concat(frames, how="vertical_relaxed"), versions


def load_games(raw: Path) -> pl.DataFrame:
    games = pl.read_csv(raw / "games.csv", null_values=["NA"], infer_schema_length=None)
    return games.filter(pl.col("home_score").is_not_null())


def score_failures(plays: pl.DataFrame, games: pl.DataFrame) -> list[str]:
    """Games whose running score falls, or doesn't reach the final score in the schedule."""
    home, away = pl.col("total_home_score"), pl.col("total_away_score")
    end = plays.group_by("game_id", maintain_order=True).agg(
        home=home.drop_nulls().last(),
        away=away.drop_nulls().last(),
        falls=((home.drop_nulls().diff() < 0).any() | (away.drop_nulls().diff() < 0).any()),
    )
    final = games.select("game_id", "home_score", "away_score")
    ok = (
        ~pl.col("falls")
        & (pl.col("home") == pl.col("home_score"))
        & (pl.col("away") == pl.col("away_score"))
    )
    joined = end.join(final, on="game_id", how="left")
    return sorted(joined.filter(~ok.fill_null(False))["game_id"].to_list())


def counts(rows: pl.DataFrame, column: str, values: list[str]) -> dict[str, dict[str, int]]:
    table = rows.group_by("season", column).len()
    lookup = {(s, v): n for s, v, n in table.iter_rows()}
    seasons = sorted(rows["season"].unique().to_list())
    return {str(s): {v: lookup.get((s, v), 0) for v in values} for s in seasons}


def build(plays: pl.DataFrame, games: pl.DataFrame) -> tuple[pl.DataFrame, dict[str, object]]:
    """The table, and what was left out or repaired on the way."""
    dropped = score_failures(plays, games)
    kept = plays.filter(~pl.col("game_id").is_in(dropped))
    rows = classify(kept)
    table = to_table(rows, second_half_receiver(kept))
    missing = games.join(plays, on="game_id", how="anti")["game_id"].sort().to_list()
    notes = {
        "games": kept["game_id"].n_unique(),
        "games_dropped_score_check": dropped,
        "games_without_plays": missing,
        "corrected_values": corrections(rows.filter(pl.col("status") == "decision")),
        "fourth_downs_left_out": counts(
            rows.filter(pl.col("decision_type") == "fourth_down"),
            "status",
            ["replayed", "pre_snap", "kneel", "gave_safety"],
        ),
        "tries_left_out": {
            "kneel": rows.filter(
                (pl.col("decision_type") == "try") & (pl.col("status") == "kneel")
            ).height
        },
    }
    return table, notes


def main() -> int:
    try:
        inputs = verify_inputs(RAW)
        plays, versions = load_plays(RAW)
        table, notes = build(plays, load_games(RAW))
    except (PinError, ValueError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "decisions.parquet"
    table.write_parquet(path, compression="zstd", compression_level=19)
    manifest = {
        "source": "nflverse-data (https://github.com/nflverse/nflverse-data), CC BY 4.0",
        "inputs": dict(sorted(inputs.items())),
        "nflfastr_versions": versions,
        "outputs": {path.name: hashlib.sha256(path.read_bytes()).hexdigest()},
        "rows": {"decisions": table.height},
        "decisions_by_season": counts(table, "choice", CHOICES),
        **notes,
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {table.height} decisions from {notes['games']} games to {OUT}")
    print(f"dropped by the score check: {notes['games_dropped_score_check'] or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
