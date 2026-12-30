"""Does mixing in the last-two-minutes model make the fourth-down answers better?

    uv run python -m nfl.endgame_fourth fit 2009     # then 2013, 2017 and 2021
    uv run python -m nfl.endgame_fourth value 2009   # the same four
    uv run python -m nfl.endgame_fourth score        # 2010-23, from those values
    uv run python -m nfl.endgame_fourth spots        # settled spots, and the jump at 2:00

Rules and results: docs/evals/nfl-endgame-v0.md
"""

import pickle
import sys

import numpy as np
import polars as pl

from nfl import endgame
from nfl.checks import CHOICES, decisions, results, values
from nfl.download import RAW
from nfl.endgame_check import late
from nfl.fourth import data as fourth_data
from nfl.fourth import engine as fourth
from nfl.fourth.evaluate import from_decisions
from nfl.wp import engine as wp
from nfl.wp import first_down as fd
from nfl.wp import search
from nfl.wp.data import build_tables, load_plays
from nfl.wp.evaluate import BIN, Games, losses

FITS = RAW / ".endgame"


def fit(last: int) -> None:
    """Every model a step needs, from seasons through `last`."""
    plays = load_plays(RAW, tuple(dict.fromkeys([*fourth_data.EXTRA, *endgame.EXTRA])))
    old = plays.filter(pl.col("season") <= last)
    tables, kicks = build_tables(old), fourth_data.build_tables(old)
    win, model = wp.fit(tables), fourth.fit(kicks)
    ending = endgame.fit(endgame.late_plays(old), kicks.field_goals, win.kickoffs, win.tries, last)
    seen = tables.first_downs.filter(late(tables.first_downs))
    ours = endgame.Adjusted.fit(ending, fd.inputs(seen), seen["won"].to_numpy())
    FITS.mkdir(exist_ok=True)
    (FITS / f"{last}.pkl").write_bytes(pickle.dumps((win, model, ours)))


def saved(last: int) -> tuple[wp.Engine, endgame.Mixed, fourth.FourthDown]:
    win, model, ours = pickle.loads((FITS / f"{last}.pkl").read_bytes())
    # A rule change after `last` hasn't been seen, so it borrows the newest rules that have.
    for seen, rules in ((win.kickoffs.normal, (2011, 2016)), (win.kickoffs.onside, (2018,)),
                        (win.tries.extra_point, (15,))):  # fmt: skip
        newest = seen[max(seen)]
        for r in rules:
            seen.setdefault(r, newest)
    return win, endgame.Mixed.of(win, ours), model


# --- Settled spots -------------------------------------------------------------------------------


def settled_spots(timeouts: int) -> tuple[pl.DataFrame, list[str]]:
    rows, right = [], []

    def add(t: int, spot: int, to_go: int, lead: int, answer: str) -> None:
        rows.append({"season": 2023, "quarter": 4, "seconds_left": float(t), "score_diff": lead,
                     "favored_by": 0.0, "yards_to_goal": float(spot), "yards_to_go": float(to_go),
                     "timeouts": timeouts, "opponent_timeouts": timeouts})  # fmt: skip
        right.append(answer)

    for t in (3, 5, 10, 15, 20, 30):
        for spot in range(5, 21):
            for to_go in (3, 5, 10):
                for lead in (0, -1, -2, -3) if t <= 10 else (0, -1, -2):
                    if to_go <= spot:
                        add(t, spot, to_go, lead, "field_goal")
    for t in (1, 3, 5):
        for spot in range(5, 40, 5):
            for lead in range(-8, -3):
                add(t, spot, 5, lead, "go")
    return pl.DataFrame(rows), right


def report_spots(model: fourth.FourthDown, engines: dict[str, wp.Engine]) -> None:
    for timeouts in (0, 2):
        states, right = settled_spots(timeouts)
        for name, engine in engines.items():
            worth = values(model, engine, states)
            best = [CHOICES[i] for i in np.nanargmax(worth, axis=1)]
            wrong = [i for i, (a, b) in enumerate(zip(best, right, strict=True)) if a != b]
            print(f"settled spots, {timeouts} timeouts, {name}: {len(wrong)} of {len(right)} wrong")
            for i in wrong[:4]:
                r = states.row(i, named=True)
                print(f"   {r['score_diff']:+d}, 4th and {r['yards_to_go']:.0f} at "
                      f"{r['yards_to_goal']:.0f}, {r['seconds_left']:.0f}s: {best[i]}, "
                      f"values {np.round(100 * worth[i], 1)}")  # fmt: skip


# --- Real games ----------------------------------------------------------------------------------


def step(last: int) -> None:
    """Value every real fourth down in the seasons after `last`."""
    first, end = next(o[1:] for o in search.ORIGINS if o[0] == last)
    win, mix, model = saved(last)
    rows = decisions(first, end).filter(
        (pl.col("quarter") == 4)
        & (pl.col("half_seconds_left") <= endgame.SECONDS)
        & ((pl.col("team_score") - pl.col("opponent_score")).abs() <= endgame.ONE_SCORE)
    )
    states = from_decisions(rows)
    found = {"rows": rows, "now": values(model, win, states), "mix": values(model, mix, states)}
    (FITS / f"values-{last}.pkl").write_bytes(pickle.dumps(found))


def report(parts: list[dict]) -> None:
    rows = pl.concat([p["rows"] for p in parts]).join(
        results(), on="game_id", how="left", maintain_order="left"
    )
    home = (pl.col("team") == pl.col("home_team")).cast(pl.Int8) * 2 - 1
    won = rows.select(won=((home * pl.col("margin")).sign() + 1) / 2)["won"].to_numpy()
    pick = rows["choice"].replace_strict({c: i for i, c in enumerate(CHOICES)}).to_numpy()
    worth = {k: np.concatenate([p[k] for p in parts]) for k in ("now", "mix")}
    said = {k: v[np.arange(len(pick)), pick] for k, v in worth.items()}
    ok = np.isfinite(said["now"]) & np.isfinite(said["mix"])
    clipped = {k: np.clip(v, 0.001, 0.999) for k, v in said.items()}
    gain = losses(clipped["mix"], won) - losses(clipped["now"], won)
    groups = [("every choice", ok), *((c, ok & (pick == i)) for i, c in enumerate(CHOICES))]
    for name, m in groups:
        games = Games(rows.filter(pl.Series(m))["game_id"])
        low, high = games.mean_range(gain[m])
        print(f"{name:13} n {m.sum():5,} won {100 * won[m].mean():5.1f} now "
              f"{100 * said['now'][m].mean():5.1f} mix {100 * said['mix'][m].mean():5.1f}  loss "
              f"{losses(clipped['now'], won)[m].mean():.4f} change {1000 * gain[m].mean():+.2f} "
              f"(90% {1000 * low:+.2f} to {1000 * high:+.2f})")  # fmt: skip
    games, sizes = Games(rows.filter(pl.Series(ok))["game_id"]), []
    for k in ("now", "mix"):
        p, y = clipped[k][ok], won[ok]
        bins = np.minimum((p / BIN).astype(int), round(1 / BIN) - 1)
        gaps = sum(np.abs(games.sums(np.where(bins == b, p - y, 0.0))) for b in np.unique(bins))
        sizes.append(100 * gaps / games.sums(np.ones(len(p))))
        cal, *_, chance = games.calibration(p, y)
        print(f"calibration {k}: {cal:.2f} (by chance {chance:.2f})")
    low, high = np.quantile(sizes[1] - sizes[0], [0.05, 0.95])
    print(f"calibration error, mix less now, 90% range: {low:+.2f} to {high:+.2f}")
    best = {k: np.nanargmax(v, axis=1) for k, v in worth.items()}
    moved = best["now"] != best["mix"]
    print(f"best choice changes on {moved.sum()} of {len(moved)}")
    for a, b in sorted({(i, j) for i, j in zip(best["now"][moved], best["mix"][moved])}):  # noqa: B905
        n = ((best["now"] == a) & (best["mix"] == b)).sum()
        print(f"   {CHOICES[a]} to {CHOICES[b]}: {n}")


def jump(win: wp.Engine, mix: wp.Engine) -> None:
    """How much a first down's value moves from 2:01 to 2:00, over ordinary spots."""
    spots = [(d, y) for d in range(-8, 9) for y in range(10, 95, 5)]
    even = {"kind": "first_down", "season": 2023, "quarter": 4, "favored_by": 0.0,
            "timeouts": 2, "opponent_timeouts": 2}  # fmt: skip
    at = [
        pl.DataFrame(
            [
                even | {"seconds_left": t, "score_diff": d, "yards_to_goal": float(y)}
                for d, y in spots
            ]
        )
        for t in (121.0, 120.0)
    ]
    for name, e in (("now", win), ("mix", mix)):
        gap = 100 * np.abs(e.win_probability(at[1]) - e.win_probability(at[0]))
        print(f"jump at 2:00, {name}: {gap.mean():.1f} points on average, {gap.max():.1f} at most")


if __name__ == "__main__":
    if sys.argv[1] in ("fit", "value"):
        {"fit": fit, "value": step}[sys.argv[1]](int(sys.argv[2]))
    elif sys.argv[1] == "score":
        saved_values = [FITS / f"values-{o[0]}.pkl" for o in search.ORIGINS]
        report([pickle.loads(p.read_bytes()) for p in saved_values])
    else:
        win, mix, model = saved(2021)
        report_spots(model, {"now": win, "mix": mix})
        jump(win, mix)
