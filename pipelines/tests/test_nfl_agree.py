"""Reading nfl4th's files and matching its answers to ours. The bytes follow R Internals, section
1.8, "Serialization Formats"."""

import gzip
import re
import struct
from pathlib import Path

import polars as pl
import pytest

from nfl.agree import joined, read_rds, warned


def i(*values):
    return struct.pack(f">{len(values)}i", *values)


def text(s):
    return i(9, -1) if s is None else i(9, len(s)) + s.encode()


def texts(*values):
    return i(16, len(values)) + b"".join(map(text, values))


def saved(tmp_path, columns, names):
    body = i(3, 0, 0, 5) + b"UTF-8" + i(787, len(columns)) + b"".join(columns)
    body += i(1026, 1) + text("names") + texts(*names)
    path = tmp_path / "x.rds"
    path.write_bytes(gzip.compress(b"X\n" + body + b"whatever R saves next"))
    return path


def test_reads_an_r_data_frame(tmp_path):
    numbers = i(14, 2) + struct.pack(">2d", 0.25, float("nan"))
    columns = [texts("2022_01_A_B", None), i(13, 2, 7, -(2**31)), numbers]
    found = read_rds(saved(tmp_path, columns, ["game_id", "play_id", "go_wp"]))
    assert found.to_dict(as_series=False) == {
        "game_id": ["2022_01_A_B", None],
        "play_id": [7, None],
        "go_wp": [0.25, None],
    }


def test_refuses_what_it_cannot_read(tmp_path):
    with pytest.raises(ValueError, match="R type 3"):  # a function
        read_rds(saved(tmp_path, [i(3)], ["f"]))


def test_compares_the_option_each_values_highest():
    ours = pl.DataFrame(
        {"game_id": ["g"] * 4, "play_id": [1, 2, 3, 4], "ours": ["go", "punt", "field_goal", "go"]},
        schema_overrides={"play_id": pl.Int32},
    )
    theirs = pl.DataFrame(
        {
            "game_id": ["g"] * 3,
            "play_id": [1.0, 2.0, 3.0],
            "go_wp": [0.5, 0.5, 0.5],
            "fg_wp": [0.4, None, None],
            "punt_wp": [0.3, 0.45, 0.4],
        }
    )
    d = joined(ours, theirs)  # the fourth play isn't in theirs
    assert d["theirs"].to_list() == ["go", "go", "go"]
    assert d["same"].to_list() == [True, False, False]
    assert d["cost"][:2].to_list() == pytest.approx([0, 5])
    assert d["cost"].is_nan().to_list() == [False, False, True]  # no value for our kick


def test_the_window_is_the_engines():
    """packages/gamecall-engine/src/warning.ts decides. If it changes there, the grades follow."""
    path = Path(__file__).parents[2] / "packages/gamecall-engine/src/warning.ts"
    late, close = (
        int(re.search(rf"export const {name} = (\d+);", path.read_text())[1])
        for name in ("LATE", "ONE_SCORE")
    )
    for seconds, diff in ((late, close), (late + 1, close), (late, close + 1)):
        state = {"quarter": 4, "seconds_left": seconds, "score_diff": diff}
        assert warned(state) == (seconds <= late and diff <= close)


def test_warned_calls_have_no_label_in_the_app():
    late = {"quarter": 4, "seconds_left": 135, "score_diff": -8}
    assert warned(late)
    for change in ({"quarter": 2}, {"seconds_left": 136}, {"score_diff": 9}):
        assert not warned(late | change)
