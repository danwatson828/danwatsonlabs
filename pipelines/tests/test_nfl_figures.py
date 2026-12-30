"""The case study's charts match the results they're drawn from."""

import pytest

from nfl.figures import FIGURES, OUT, svg


@pytest.mark.parametrize("name", FIGURES)
def test_the_committed_chart_is_current(name, tmp_path):
    assert (OUT / f"{name}.svg").read_text() == svg(FIGURES[name](), tmp_path), (
        "Run `uv run python -m nfl.figures` in pipelines/."
    )
