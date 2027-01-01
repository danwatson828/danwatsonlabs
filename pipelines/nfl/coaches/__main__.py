"""Grade every head coach since 1999.

    uv run python -m nfl.coaches fit      # versions that each miss some games, ~10 minutes
    uv run python -m nfl.coaches endings  # the last two minutes for them, ~45 minutes
    uv run python -m nfl.coaches value    # every decision under them, ~1.5 hours. Can be resumed
    uv run python -m nfl.coaches late     # after a change to the last two minutes alone, minutes
    uv run python -m nfl.coaches overtime # after a change to overtime alone, minutes
    uv run python -m nfl.coaches grade    # scores, tests and the app's files, a few minutes

`fit` needs the refits from `uv run python -m nfl.draws 100`, and `value` needs Node. Working files
go to the git-ignored raw folder. Results: docs/evals/nfl-coach-grades-v0.md
"""

import os
import sys

from nfl.draws import THREADS

DRAWS = 100  # leaves a game out about 37 times, close to the 39 refits the ranges were tested with


def main(step: str) -> None:
    from nfl.coaches import endings, fits, states, value
    from nfl.download import RAW, verify_inputs
    from nfl.fourth.data import load_plays

    verify_inputs(RAW)
    if step == "fit":
        fits.fit_all(DRAWS)
    elif step == "endings":
        endings.fit_all(DRAWS)
    elif step in ("value", "late", "overtime"):
        before = states.decisions(load_plays(RAW), states.FITTED_THROUGH)
        only = {"late": value.late, "overtime": value.extra}.get(step)
        value.value_all(before, DRAWS, only and only(before))
    elif step == "grade":
        from nfl.coaches import report

        report.main(load_plays(RAW, states.LAST_SEASON), DRAWS)
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = str(THREADS)
    main(sys.argv[1] if len(sys.argv) > 1 else "")
