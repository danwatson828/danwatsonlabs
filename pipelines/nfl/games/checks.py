"""Do the chances before each play hold up? Every number is from models that missed the game."""

import json

import numpy as np
import polars as pl

from nfl.coaches.report import EVAL
from nfl.wp.evaluate import Games

OUT = EVAL.with_name("nfl-past-games.json")
# One-score games have a model of their own from 2:00 (docs/evals/nfl-late-final-v0.md).
# Seasons 2024 and 2025 aren't used to judge it.
LATE_THROUGH = 2023
ERAS = [(1999, 2005), (2006, 2011), (2012, 2017), (2018, 2025)]


def calibration(p: np.ndarray, won: np.ndarray) -> list[list[float]]:
    """In ten groups by chance: what was said, and how often it happened."""
    place = np.minimum((10 * p).astype(int), 9)
    return [
        [round(100 * float(x[place == k].mean()), 1) for x in (p, won)] + [int((place == k).sum())]
        for k in range(10)
        if (place == k).any()
    ]


def main(t: pl.DataFrame, value: np.ndarray, g: pl.DataFrame) -> None:
    p, won = value[:, 0], t["won"].to_numpy()
    season, down = t["season"].to_numpy(), t["down"].fill_null(0).to_numpy()
    extra, tried = (t["quarter"] > 4).to_numpy(), (t["event"] == "try").to_numpy()
    known = np.isfinite(p)
    close = (t["score_diff"].abs() <= 8).to_numpy() & (t["quarter"] == 4).to_numpy()
    late = close & (t["seconds_left"] <= 120).to_numpy() & (season <= LATE_THROUGH)
    out: dict = {
        "plays": t.height,
        "games": t["game_id"].n_unique(),
        "blank": {
            "overtime 2nd and 3rd down": int((~known & extra & np.isin(down, (2, 3))).sum()),
            "graded with the coaches": int((~known & (tried | (down == 4))).sum()),
            "other": int((~known & ~tried & (down != 4) & ~(extra & np.isin(down, (2, 3)))).sum()),
        },
        "gaps": [],
    }
    for name, m in [
        *[(f"down {d}" if d else "kickoffs", down == d) for d in (0, 1, 2, 3)],
        *[(f"downs 2 and 3, {a} to {b}", np.isin(down, (2, 3)) & (season >= a) & (season <= b))
          for a, b in ERAS],
        ("last two minutes, within 8", late),
    ]:  # fmt: skip
        m = m & known & ~extra & ~tried
        if not m.any():
            continue  # only when a few games are tried out
        low, high = Games(t["game_id"].filter(pl.Series(m))).mean_range(won[m] - p[m])
        q = np.clip(p[m], 1e-6, 1 - 1e-6)
        loss = -(won[m] * np.log(q) + (1 - won[m]) * np.log(1 - q)).mean()
        out["gaps"].append({
            "group": name, "n": int(m.sum()), "won_less_said": 100 * float((won[m] - p[m]).mean()),
            "range": [100 * float(low), 100 * float(high)], "log_loss": float(loss),
            "calibration": calibration(p[m], won[m]),
        })  # fmt: skip
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    for r in out["gaps"]:
        print(r["group"], r["n"], round(r["won_less_said"], 2), np.round(r["range"], 2),
              round(r["log_loss"], 4), r["calibration"])  # fmt: skip
    print(out["blank"])
