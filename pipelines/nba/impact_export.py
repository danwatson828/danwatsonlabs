"""This season's public impact ratings, for the second opinion on each player.

Source: SportsDataverse's nba_current_impact, one parquet file per season (named for the year it
ends in). A rating is points per 100 possessions against an average player, offense and defense
apart, estimated from play-by-play with who was on the floor. Each row is dated and uses only
games before its date. This keeps the latest date's ratings, for players on a team's books.

The daily refresh runs it with no folder, which downloads this season's file (about 1 MB):
    uv run python -m nba.impact_export [FOLDER]
"""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import httpx
import polars as pl

DATA = Path(__file__).resolve().parents[2] / "data" / "nba"
SOURCE = "SportsDataverse current impact ratings"
SOURCE_URL = (
    "https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/nba_current_impact"
)
FILE_URL = SOURCE_URL.replace("/tag/", "/download/") + "/nba_current_impact_{}.parquet"
#: The season under way, by the year it starts in.
SEASON = 2026


def latest(rows: pl.DataFrame, ids: set[int]) -> dict[str, list[float]]:
    """{NBA id: [offense, defense, offensive possessions this season]} on the last date."""
    now = rows.filter((pl.col("as_of") == rows["as_of"].max()) & pl.col("player_id").is_in(ids))
    if now["player_id"].n_unique() != len(now):
        raise ValueError("a player has two ratings on the same date")
    for o, d, t in now.select("o_current_impact", "d_current_impact", "current_impact").iter_rows():
        if abs(o + d - t) > 1e-6:
            raise ValueError("offense and defense don't add up to the total")
    return {
        str(p): [round(o, 2), round(d, 2), n]
        for p, o, d, n in now.sort("player_id")
        .select("player_id", "o_current_impact", "d_current_impact", "off_poss")
        .iter_rows()
    }


def check(new: dict, old: dict) -> None:
    """Refuse a file that would take the site backward: older, or missing many players."""
    if new["season"] != old["season"]:
        return
    if new["asOf"] < old["asOf"]:
        raise ValueError(f"ratings are from {new['asOf']}, older than {old['asOf']}")
    if len(new["players"]) < 0.9 * len(old["players"]):
        raise ValueError(f"only {len(new['players'])} players, down from {len(old['players'])}")


def read(folder: str | None) -> pl.DataFrame:
    if folder:
        return pl.read_parquet(Path(folder) / f"nba_current_impact_{SEASON + 1}.parquet")
    got = httpx.get(FILE_URL.format(SEASON + 1), follow_redirects=True, timeout=60)
    got.raise_for_status()
    return pl.read_parquet(io.BytesIO(got.content))


def main(folder: str | None = None) -> int:
    rows = read(folder)
    players = json.loads((DATA / "contract_years.json").read_text())["players"]
    ids = {int(p["nbaId"]) for p in players if p.get("nbaId")}
    out = {
        "source": SOURCE,
        "sourceUrl": SOURCE_URL,
        "season": SEASON,
        "asOf": str(rows["as_of"].max()),
        "columns": ["offense", "defense", "offensive possessions"],
        "players": latest(rows, ids),
    }
    file = DATA / "impact.json"
    if file.exists():
        check(out, json.loads(file.read_text()))
    file.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"{len(out['players'])} players, {out['asOf']}")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
