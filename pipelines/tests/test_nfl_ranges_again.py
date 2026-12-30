"""The second range test: its situations are new, and its note is about the models we ship."""

import json

from nfl import ranges, ranges_again


def test_no_situation_comes_from_the_first_test():
    first, second = ranges.situations(), ranges_again.situations()
    assert len(second) == len(first) == 400
    assert not {json.dumps(s) for s in first} & {json.dumps(s) for s in second}


def test_the_note_covers_the_models_we_ship():
    """An overtime-only refit passes. If this fails, a tested model was refitted: run
    `nfl.ranges_again` again, or say in docs/evals/nfl-range-recheck-v1.md that its result is for
    the earlier one."""
    found = json.loads(ranges_again.OUT.read_text())
    shipped = ranges_again.tested_files()["fourth-down.json"]
    assert found["files"]["fourth-down.json"] == shipped
    assert found["win_probability_without_overtime"] == ranges_again.without_overtime()
    note = ranges_again.OUT.with_name("nfl-range-recheck-v1.md").read_text()
    assert all(digest in note for digest in found["files"].values())
    held = [found["results"]["all"][k]["held"] for k in ("gaps_held", "wins_held")]
    assert found["passes"] == (min(held) >= found["target"])
    assert all(f"{100 * h:.1f}%" in note for h in held)
