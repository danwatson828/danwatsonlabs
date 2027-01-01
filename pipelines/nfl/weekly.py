"""This week's games, added to everything the app shows.

    uv run python -m nfl.download --repin pbp_2026 --repin games
    uv run python -m nfl.build
    uv run python -m nfl.weekly

Nothing is fitted. The season is valued by models that stopped at the one before, so they never
saw any of it, and older seasons keep the values they have. It needs Node, and the working files
that `nfl.coaches` and `nfl.draws 100` leave in the raw folder. It stops until the one-time test of
the season has been run (`nfl.season_test`).
"""

import os
import runpy
import sys
import time

from nfl.draws import THREADS


def main() -> int:
    import numpy as np
    import polars as pl

    from nfl import calls, similar, trends
    from nfl.coaches import fits, policy, report, states, value
    from nfl.coaches.__main__ import DRAWS
    from nfl.download import RAW, verify_inputs
    from nfl.fourth.data import load_plays
    from nfl.games import export, plays
    from nfl.games import value as games

    if states.LAST_SEASON < fits.NEW:
        print(f"{fits.NEW} is sealed: run `nfl.season_test open` first", file=sys.stderr)
        return 1
    verify_inputs(RAW)
    start = time.perf_counter()

    def done(what: str) -> None:
        print(f"{time.perf_counter() - start:5.0f} s  {what}", flush=True)

    every = load_plays(RAW, fits.NEW)
    d = states.decisions(every)
    value.value_new(d, DRAWS)
    done("valued the decisions")
    np.save(fits.OUT / "new-usual.npy", policy.usual_in(d, fits.NEW))
    done("found the league's usual choices")
    v, graded = report.main(every, DRAWS)
    done("graded the coaches")
    now = (graded["season"] == fits.NEW).to_numpy()
    raw = plays.load(fits.NEW).filter(pl.col("season") == fits.NEW)
    table = plays.table(raw)
    export.write(table, games.value_new(table), graded.filter(pl.Series(now)), v.usual[now])
    done("packed the games")
    calls.main()
    trends.main()
    similar.main()
    runpy.run_module("nfl.teams", run_name="__main__")
    done("rebuilt the lists")
    return 0


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = str(THREADS)
    sys.exit(main())
