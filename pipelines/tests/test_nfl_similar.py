"""The plays behind "Similar situations" are the decisions table's, and each has a game page."""

import gzip
import json
import struct

import numpy as np
import polars as pl
import pytest

from nfl import similar
from nfl.coaches.states import LAST_SEASON
from nfl.games.export import OUT as GAMES


@pytest.fixture(scope="module")
def table() -> pl.DataFrame:
    return similar.load()


def test_the_sealed_season_is_never_read(table):
    assert (table["season"].min(), table["season"].max()) == (1999, LAST_SEASON)


@pytest.mark.parametrize("name", ["recent", "older", "tries"])
def test_the_committed_file_is_the_table(table, name):
    part = similar.parts(table)[name]
    raw = gzip.decompress((similar.OUT / f"{name}.bin.gz").read_bytes())
    assert raw == gzip.decompress(similar.pack(part))

    size = struct.unpack("<I", raw[:4])[0]
    head = json.loads(raw[4 : 4 + size])
    body = np.frombuffer(raw, np.uint8, offset=4 + size).reshape(len(head["columns"]), -1)
    assert body.shape[1] == part.height
    # Team codes come from the game's name, so they have to be the table's.
    games = np.array(head["games"])[np.cumsum(body[0])]
    sides = [[head["today"].get(c, c) for c in g.split("_")[2:]] for g in games]
    ours = [side[int(home)] for side, home in zip(sides, body[5], strict=True)]
    assert ours == part["team"].to_list()


def test_the_checks_are_counted_from_the_table(table):
    saved = json.loads((similar.OUT / "checks.json").read_text())
    assert saved["searches"] == similar.checks(table)
    assert len({s["plays"] for s in saved["searches"]}) > 20


def test_every_play_has_a_game_page_that_shows_the_same_choice(table):
    kinds = {5: ["extra_point", "two_point"]}
    paged = set()
    for path in GAMES.iterdir():
        for g in json.loads(gzip.decompress(path.read_bytes()))["games"]:
            for at, made in g["decisions"].items():
                down = g["plays"][int(at)][5]
                choice = kinds.get(down, ["go", "field_goal", "punt"])[made[1]]
                paged.add((g["id"], made[6], choice, made[5]))
    assert paged == set(table.select("game_id", "play_id", "choice", "outcome").iter_rows())
