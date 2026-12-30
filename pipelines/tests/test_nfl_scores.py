"""The model page's numbers match the evaluation notes they come from."""

from nfl.scores import OUT, cell, written


def test_cells():
    assert cell("**99.4% (99.1–99.6)**") == {"value": 99.4, "low": 99.1, "high": 99.6}
    assert cell("−0.03 (−0.04 to +0.01)") == {"value": -0.03, "low": -0.04, "high": 0.01}
    assert cell("31,220") == 31220
    assert cell("Punt") == "Punt"


def test_the_committed_scores_are_current():
    assert OUT.read_text() == written(), (
        "A note in docs/evals changed. Run `uv run python -m nfl.scores` in pipelines/."
    )
