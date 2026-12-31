"""Which late calls get a label, against the engine's own numbers."""

import re
from pathlib import Path

import pytest

from nfl.ranges import LATE_MARGIN, app_margin, late_kind

ENGINE = Path(__file__).parents[2] / "packages/gamecall-engine/src"


def spot(seconds=60, lead=0, kind="fourth_down", quarter=4) -> dict:
    return {
        "quarter": quarter, "seconds_left": seconds, "score_diff": lead, "decision_type": kind
    }  # fmt: skip


@pytest.mark.parametrize(
    ("s", "kind"),
    [
        (spot(), "level_or_ahead"),
        (spot(lead=8), "level_or_ahead"),
        (spot(seconds=90, lead=-3), "down_a_field_goal"),
        (spot(lead=-4), None),
        (spot(seconds=91), None),
        (spot(kind="try"), None),
        (spot(quarter=2), None),
    ],
)
def test_the_late_kinds(s, kind):
    assert late_kind(s) == kind


def test_the_other_close_and_late_calls_have_no_label():
    for s in (spot(lead=-4), spot(seconds=91), spot(seconds=135), spot(kind="try")):
        assert app_margin(s) is None
    for s in (spot(seconds=136), spot(lead=9), spot(lead=-9), spot(quarter=2)):
        assert app_margin(s) is not None


def test_the_margins_are_the_engines():
    text = (ENGINE / "summary.ts").read_text()
    found = re.search(r"if \(late\) return (.*);", text)[1]
    numbers = [float(x) for x in re.findall(r"(?:win|gap): ([\d.]+)", found)]
    assert numbers == [x for k in LATE_MARGIN.values() for x in (k["win"], k["gap"])]
    warning = (ENGINE / "warning.ts").read_text()
    assert "const TESTED_FROM = 90;" in warning and "const LATE = 135;" in warning
