"""Score the last-two-minutes model on real games it never saw.

    uv run python -m nfl.endgame_check dev     # 2006-09, for building it
    uv run python -m nfl.endgame_check test    # 2010-23, once

Rules and results: docs/evals/nfl-endgame-v0.md
"""

import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import polars as pl
from scipy.special import expit, logit

from nfl import endgame
from nfl.download import RAW
from nfl.fourth import data as fourth_data
from nfl.wp import first_down as fd
from nfl.wp import search
from nfl.wp.data import build_tables, load_plays
from nfl.wp.engine import fit_tries
from nfl.wp.evaluate import BIN, Games, losses
from nfl.wp.kickoff import Kickoffs

DEV = [(2005, 2006, 2009)]
WITHIN = 8


def late(rows: pl.DataFrame) -> pl.Series:
    """The first downs the rules name."""
    s = fd.inputs(rows)
    clock = (
        (s["first_half"] == 0) & (s["half_seconds"] <= endgame.SECONDS) & (s["half_seconds"] > 0)
    )
    return pl.Series(clock & (np.abs(s["score_diff"]) <= WITHIN) & ~fd.can_kneel_out(s))


def score(origin: tuple[int, int, int]) -> dict[str, np.ndarray]:
    last, first, end = origin
    plays = load_plays(RAW, tuple(dict.fromkeys([*fourth_data.EXTRA, *endgame.EXTRA]))).filter(
        pl.col("season") <= end
    )
    old = plays.filter(pl.col("season") <= last)
    tables, kicks = build_tables(old), fourth_data.build_tables(old).field_goals
    model = endgame.fit(
        endgame.late_plays(old), kicks, Kickoffs.fit(tables.kickoffs), fit_tries(tables.tries), last
    )
    seen = tables.first_downs.filter(late(tables.first_downs))
    ours = endgame.Adjusted.fit(model, fd.inputs(seen), seen["won"].to_numpy())
    rows = build_tables(plays).first_downs
    new = rows.filter(pl.col("season").is_between(first, end))
    here = late(new)
    s = fd.inputs(new.filter(here))
    now = search.run("run-out", rows, (1999, last), (first, end))[here.to_numpy()]
    print(f"{first}-{end}: weights {np.round(ours.weights, 2)}", flush=True)
    raw = expit(ours._raw(model, s))
    return {"rows": new.filter(here), "now": now, "new": ours.predict(s), "raw": raw}


def report(parts: list[dict]) -> None:
    rows = pl.concat([p["rows"] for p in parts])
    won, games = rows["won"].to_numpy(), Games(rows["game_id"])
    found = {k: np.concatenate([p[k] for p in parts]) for k in ("now", "new", "raw")}
    clip = {k: logit(np.clip(v, 0.001, 0.999)) for k, v in found.items()}
    found["mix"] = expit((clip["now"] + clip["new"]) / 2)
    base, lead = losses(found["now"], won), rows["score_diff"].to_numpy()
    print(f"{rows.height:,} first downs, {games.n:,} games")
    groups = {"down 4-8": lead <= -4, "down 1-3": (lead < 0) & (lead > -4), "tied": lead == 0,
              "ahead": lead > 0}  # fmt: skip
    for name, p in found.items():
        cal, *_, chance = games.calibration(p, won)
        gain = losses(p, won) - base
        drawn = games.sums(gain) / games.sums(np.ones(len(won)))
        low, high = 1000 * np.quantile(drawn, [0.025, 0.975])
        gained = f"{1000 * gain.mean():+.2f} ({low:+.2f} to {high:+.2f})"
        print(f"{name:4} loss {losses(p, won).mean():.4f}, change {gained}, "
              f"calibration {cal:.2f} (by chance {chance:.2f})")  # fmt: skip
        for g, m in groups.items():
            part = Games(rows.filter(pl.Series(m))["game_id"])
            a, b = part.mean_range(gain[m])
            print(f"      {g:9} n {m.sum():5} won {100 * won[m].mean():5.1f} said "
                  f"{100 * p[m].mean():5.1f}  {1000 * gain[m].mean():+.1f} "
                  f"({1000 * a:+.1f} to {1000 * b:+.1f})")  # fmt: skip


def calibration_gap(parts: list[dict]) -> None:
    """Asked after the test: is the mix's higher calibration error more than luck? Both models are
    scored on the same resampled games. Each error is above its true size, by about as much."""
    rows = pl.concat([p["rows"] for p in parts])
    won, games = rows["won"].to_numpy(), Games(rows["game_id"])
    now, new = (
        np.clip(np.concatenate([p[k] for p in parts]), 0.001, 0.999) for k in ("now", "new")
    )
    drawn = []
    for p in (now, expit((logit(now) + logit(new)) / 2)):
        bins = np.minimum((p / BIN).astype(int), round(1 / BIN) - 1)
        gaps = sum(np.abs(games.sums(np.where(bins == b, p - won, 0.0))) for b in np.unique(bins))
        drawn.append(100 * gaps / games.sums(np.ones(len(p))))
    low, high = np.quantile(drawn[1] - drawn[0], [0.05, 0.95])
    print(f"mix's calibration error less the current model's, 90% range: {low:+.2f} to {high:+.2f}")


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = os.environ["VECLIB_MAXIMUM_THREADS"] = "2"
    origins = {"dev": DEV, "test": search.ORIGINS}[sys.argv[1]]
    with ProcessPoolExecutor(2) as pool:
        parts = list(pool.map(score, origins))
    report(parts)
    calibration_gap(parts)
