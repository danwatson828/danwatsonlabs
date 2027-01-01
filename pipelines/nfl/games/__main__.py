"""Past games, play by play.

    uv run python -m nfl.games value     # the chance before every play, about half an hour
    uv run python -m nfl.games late      # after a change to the last two minutes alone, minutes
    uv run python -m nfl.games export    # the app's files and the checks, a few minutes

They need `nfl.coaches fit`, `endings` and `value` first. Working files go to the git-ignored raw
folder.
"""

import os
import sys

from nfl.coaches.__main__ import DRAWS
from nfl.draws import THREADS


def main(step: str) -> None:
    import numpy as np
    import polars as pl

    from nfl.coaches import fits
    from nfl.coaches.states import FITTED_THROUGH, LAST_SEASON
    from nfl.games import plays

    path = fits.OUT / "games.npy"
    raw = plays.load()
    t = plays.table(raw)
    if step in ("value", "late"):
        from nfl.games.value import value_all

        np.save(path, value_all(raw, t, np.load(path) if step == "late" else None))
    elif step == "export":
        from nfl.coaches.report import prepared
        from nfl.download import RAW
        from nfl.fourth.data import load_plays
        from nfl.games import checks, export

        # A season being played is added by `nfl.weekly`, and isn't in the checks.
        v, g = prepared(load_plays(RAW, LAST_SEASON), DRAWS)
        old = (g["season"] <= FITTED_THROUGH).to_numpy()
        g, usual = g.filter(pl.Series(old)), v.usual[old]
        value = np.load(path)
        checks.main(t, value, g)
        export.write(t, value, g, usual)
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = str(THREADS)
    main(sys.argv[1] if len(sys.argv) > 1 else "")
