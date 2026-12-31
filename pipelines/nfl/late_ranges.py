"""Do the 90% ranges hold in the last 2:15 of one-score games, with the endgame mixed in?

    uv run python -m nfl.late_ranges truth       # the true odds, two ways, ~3 minutes
    uv run python -m nfl.late_ranges tables      # the endgame on 40 resampled sets of games, ~15
    uv run python -m nfl.late_ranges run 12      # 12 simulated histories, each fitted 40 times
    uv run python -m nfl.late_ranges report

The same test as `nfl.ranges`, on late situations only. The simulator doesn't write down single
plays, so the endgame's play rates come from real games: each history gets a table fitted on its own
resampled set of them, and its refits move by as much as the other resampled tables differ.
Rules and results: docs/evals/nfl-late-ranges-v0.md
"""

import json
import os
import pickle
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import polars as pl
from scipy.special import expit, logit

from nfl import endgame, ranges, simulate
from nfl.endgame_check import late
from nfl.wp import first_down as fd
from nfl.wp.engine import MODEL

SEED = 2031
FOURTHS, TRIES = 240, 80
LATE = 135  # seconds, where the app gives no verdict now
PLAYS = 60_000
TABLES = ranges.REFITS + 1
WORKERS = 4
WORLDS = ("usual", "sharper")
SETTING = 4  # histories that set the margins. The rest check them.
BEFORE_MIX = 120  # from here to 2:15 the mix has no say
MISS = 0.031  # teams converted this much more often than predicted in 2024 and 2025
KINDS = ("tied or ahead", "down 1 to 3", "down 4 to 8", "tries")


def folder():
    from nfl.download import RAW

    path = RAW / ".late-ranges"
    path.mkdir(exist_ok=True)
    return path


def situation(r: dict) -> dict:
    """A real decision as the simulator and the models take it."""
    return {
        "kind": "fourth_down" if r["decision_type"] == "fourth_down" else "touchdown",
        "season": ranges.SEASON, "quarter": 4,
        "seconds_left": float(r["half_seconds_left"]),
        "score_diff": r["team_score"] - r["opponent_score"],
        "favored_by": r["favored_by"], "total": r["total_line"],
        "yards_to_goal": r["yards_to_goal"], "yards_to_go": r["yards_to_go"],
        "roof": r["roof"] or "outdoors",
        "home": 0.5 if r["neutral_site"] else float(r["is_home"]),
        "timeouts": r["team_timeouts"], "opponent_timeouts": r["opponent_timeouts"],
        "receives_second_half": None,
    }  # fmt: skip


def situations() -> list[dict]:
    """Real late spots from 2010 to 2023, under 2025 rules."""
    lead = pl.col("team_score") - pl.col("opponent_score")
    d = pl.read_parquet(MODEL.parent / "decisions.parquet").filter(
        pl.col("season").is_between(2010, 2023)
        & (pl.col("quarter") == 4)
        & pl.col("half_seconds_left").is_between(5, LATE)
        & (pl.col("season_type") == "REG")
        & pl.all_horizontal(pl.col("favored_by", "total_line").is_not_null())
    )
    rows = []
    for name, n in (("fourth_down", FOURTHS), ("try", TRIES)):
        some = d.filter((pl.col("decision_type") == name) & (lead.abs() <= 8))
        for r in some.sort("game_id", "play_id").sample(n, seed=SEED).to_dicts():
            rows.append(situation(r))
    return rows


def kind_of(s: dict) -> str:
    if s["kind"] == "touchdown":
        return "tries"
    lead = s["score_diff"]
    return KINDS[0] if lead >= 0 else KINDS[1] if lead >= -3 else KINDS[2]


# --- The truth -----------------------------------------------------------------------------------


class Sharper(simulate.Games):
    """Trailing and tied teams stop the clock nearly every time they can in the last two minutes,
    as real ones do. The usual simulator lets them keep too many timeouts."""

    def clock(self, i, typical, stopped):
        took, own, theirs = super().clock(i, typical, stopped)
        side = self.ball[i]
        more = (self.left[i] <= simulate.WARNING) & (self.half[i] == 1) & (self.diff(i) <= 0)
        more &= ~stopped & ~own & ~theirs & (self.timeouts[i, side] > 0)
        more &= self.rng.random(len(i)) < 0.7
        return np.where(more, simulate.STOPPED, took), own | more, theirs


def played_out(s: dict, world: int, choice: int, rng) -> tuple[float, float]:
    """The true chance of winning after this choice, and its standard error."""
    if s["kind"] == "touchdown":
        s = {**s, "yards_to_goal": 2, "yards_to_go": 2}
    usual = simulate.Games
    if world:
        simulate.Games = Sharper
    try:
        return simulate.true_chance(simulate.World.shipped(), s, choice, PLAYS, rng)
    finally:
        simulate.Games = usual


def _truth(job: tuple[int, int, int]) -> tuple[int, int, int, float, float]:
    world, row, choice = job
    rng = np.random.default_rng([SEED, 1, *job])
    return world, row, choice, *played_out(situations()[row], world, choice, rng)


def truth() -> None:
    rows = situations()
    jobs = [
        (w, i, ranges.CHOICES[s["kind"]].index(c))
        for w in range(len(WORLDS)) for i, s in enumerate(rows) for c in ranges.legal(s)
    ]  # fmt: skip
    out, worst = np.full((len(WORLDS), len(rows), 3), np.nan), 0.0
    with ProcessPoolExecutor(WORKERS + 1) as pool:
        for w, i, choice, mean, error in pool.map(_truth, jobs, chunksize=8):
            out[w, i, choice], worst = mean, max(worst, error)
    np.save(folder() / "truth.npy", out)
    print(f"{len(jobs)} chances, largest standard error {worst:.4f}")


# --- The endgame on resampled games --------------------------------------------------------------


def _table(number: int) -> int:
    """Play rates from one resampled set of real games. Number -1 uses every game once."""
    from nfl.draws import resample
    from nfl.wp import engine as wp

    path = folder() / f"table-{number}.npy"
    if path.exists():
        return number
    rows, kicks = pickle.loads((folder() / "plays.pkl").read_bytes())
    if number >= 0:
        ids = rows["game_id"].unique().sort().to_list()
        drawn = resample(ids, number, seed=SEED)
        times = pl.DataFrame({"game_id": list(drawn), "times": list(drawn.values())})
        rows = (
            rows.join(times, on="game_id", maintain_order="left")
            .with_columns(pl.int_ranges("times").alias("copy"))
            .explode("copy")
        )
    win = wp.load()
    model = endgame.fit(rows, kicks, win.kickoffs, win.tries, ranges.SEASON)
    np.save(path, model.first_down)
    return number


def tables() -> None:
    from nfl.download import RAW
    from nfl.fourth import data as fourth_data
    from nfl.wp.data import load_plays

    if not (folder() / "plays.pkl").exists():
        extra = tuple(dict.fromkeys([*fourth_data.EXTRA, *endgame.EXTRA]))
        plays = load_plays(RAW, extra)
        kept = endgame.late_plays(plays), fourth_data.build_tables(plays).field_goals
        (folder() / "plays.pkl").write_bytes(pickle.dumps(kept))
    with ProcessPoolExecutor(3) as pool:
        for done in pool.map(_table, range(-1, TABLES)):
            print("table", done, flush=True)


class Moved:
    """One resampled table, moved by the difference between another one and the full fit."""

    def __init__(self, main: int, other: int | None):
        def read(k: int) -> endgame.Endgame:
            return endgame.Endgame(np.load(folder() / f"table-{k}.npy", mmap_mode="r"), {})

        self.main = read(main)
        self.other, self.full = (read(other), read(-1)) if other is not None else (None, None)

    def value(self, *at) -> np.ndarray:
        def odds(model: endgame.Endgame) -> np.ndarray:
            return logit(np.clip(model.value(*at), 0.002, 0.998))

        if self.other is None:
            return self.main.value(*at)
        return expit(odds(self.main) + odds(self.other) - odds(self.full))


# --- The fits ------------------------------------------------------------------------------------


def _history(number: int) -> int:
    path = folder() / f"history-{number:03}.npy"
    if not path.exists():
        others = [k for k in range(TABLES) if k != number]
        np.save(path, fitted(number, situations(), others, SEED))
    return number


def fitted(number: int, rows: list[dict], others: list[int], seed: int) -> np.ndarray:
    """One simulated history: the main fit, then the refits, with and without the mix.
    Gives fit x model x situation x choice."""
    from nfl.draws import resample
    from nfl.fourth import engine as fourth
    from nfl.wp import engine as wp

    games = simulate.schedule()
    rng = np.random.default_rng([seed, 2, number])
    wp_tables, fourth_tables = simulate.season_tables(simulate.World.shipped(), games, rng)
    seen = wp_tables.first_downs.filter(late(wp_tables.first_downs))
    ids, out = games["game_id"].to_list(), []
    for refit in range(ranges.REFITS + 1):
        draws = resample(ids, refit - 1, seed=seed + 1 + number) if refit else None
        win, model = wp.fit(wp_tables, draws), fourth.fit(fourth_tables, draws)
        drawn = seen
        if draws:
            times = [draws.get(g, 0) for g in seen["game_id"].to_list()]
            drawn = seen[np.repeat(np.arange(seen.height), times)]
        ending = endgame.Adjusted.fit(
            Moved(number, others[refit - 1] if refit else None),
            fd.inputs(drawn), drawn["won"].to_numpy(),
        )  # fmt: skip
        mix = endgame.Mixed.of(win, ending)
        out.append([ranges.values(e, model, rows) for e in (win, mix)])
        print(f"history {number}, fit {refit}", flush=True)
    return np.array(out)


def run(count: int) -> None:
    start = time.time()
    with ProcessPoolExecutor(WORKERS) as pool:
        for done in pool.map(_history, range(count)):
            print(f"HISTORY {done} DONE, {(time.time() - start) / 60:.0f} minutes", flush=True)


# --- The report ----------------------------------------------------------------------------------


def needed(rows: list[dict], true: np.ndarray, every: np.ndarray) -> dict[str, float]:
    """The smallest margins that make 90% hold on the even-numbered situations."""
    gap, win = [], []
    for fits in every:
        for i in range(0, len(rows), 2):
            m, ok = fits[0, i], np.isfinite(fits[0, i])
            best, _, (rivals, low, high) = ranges.label(m, fits[1:, i])
            t = true[i, best] - true[i, rivals]
            miss = np.maximum(low - t, t - high).max() / ranges.undecided(m[ok]).max()
            gap.append(100 * miss)
            low, high = (side[0] for side in ranges.each(fits[1:, i][None][..., ok]))
            miss = np.maximum(low - true[i, ok], true[i, ok] - high) / ranges.undecided(m[ok])
            win.extend(100 * miss)
    return {
        k: round(max(0.0, float(np.quantile(v, ranges.SHARE))), 1)
        for k, v in (("gap", gap), ("win", win))
    }


def calls(rows: list[dict], true: np.ndarray, every: np.ndarray, margin: dict) -> pl.DataFrame:
    """What the app would say about situations and histories that set no margin."""
    out = []
    for h, fits in enumerate(every):
        for i in range(1, len(rows), 2):
            m, ok = fits[0, i], np.isfinite(fits[0, i])
            best, near, (rivals, low, high) = ranges.label(m, fits[1:, i], margin["gap"])
            truly = int(np.nanargmax(true[i]))
            t = true[i, best] - true[i, rivals]
            a, b = (side[0] for side in ranges.each(fits[1:, i][None][..., ok]))
            more = margin["win"] / 100 * ranges.undecided(m[ok])
            out.append({
                "history": h, "row": i, "kind": kind_of(rows[i]),
                "early": rows[i]["seconds_left"] > BEFORE_MIX, "clear": len(near) == 1,
                "right": best == truly, "cost": 100 * (true[i, truly] - true[i, best]),
                "gaps": float(((low <= t) & (t <= high)).all()),
                "wins": float(((a - more <= true[i, ok]) & (true[i, ok] <= b + more)).mean()),
                "long": 100 * float((high - low).mean()),
                "off": 100 * float(np.sqrt(((m[ok] - true[i, ok]) ** 2).mean())),
            })  # fmt: skip
    return pl.DataFrame(out)


def share(d: pl.DataFrame, column: str) -> dict:
    ok = d.sort("history", "row")[column].to_numpy().reshape(d["history"].n_unique(), -1)
    return ranges._share(ok, np.arange(ok.shape[1]))


def conversion_worth(rows: list[dict]) -> np.ndarray:
    """What converting is worth over failing, for each fourth down. Zero for tries."""
    from nfl.fourth import engine as fourth
    from nfl.fourth.states import STATE_FIELDS, Fourth
    from nfl.wp import engine as wp

    which = [i for i, r in enumerate(rows) if r["kind"] == "fourth_down"]
    names = set(Fourth.__dataclass_fields__)
    states = [Fourth(**{k: v for k, v in rows[i].items() if k in names}) for i in which]
    found = fourth.load().outcomes(states, "go")
    p = wp.load().win_probability(found.select(STATE_FIELDS))
    mine, row, chance = (found[c].to_numpy() for c in ("mine", "row", "chance"))
    p, n = np.where(mine, p, 1 - p), len(which)
    good, bad = (
        np.bincount(row, m * chance * p, n) / np.maximum(np.bincount(row, m * chance, n), 1e-9)
        for m in (mine, ~mine)
    )
    out = np.zeros(len(rows))
    out[which] = good - bad
    return out


def report() -> None:
    rows, both = situations(), np.load(folder() / "truth.npy")
    files = sorted(folder().glob("history-*.npy"))
    every = np.array([np.load(f) for f in files])  # history x fit x model x situation x choice
    every[..., ~np.isfinite(both[0])] = np.nan
    # A third truth, not a rule: teams convert more often than the models were ever told.
    more = both[0].copy()
    more[:, 0] += MISS * conversion_worth(rows)
    worlds = dict(zip((*WORLDS, "converts more"), (*both, more), strict=True))
    out: dict = {"histories": len(files), "situations": len(rows)}
    for j, name in enumerate(("now", "mix")):
        margin = needed(rows, both[0], every[:SETTING, :, j])
        out[name] = {"margin": margin}
        for world, true in worlds.items():
            d = calls(rows, true, every[SETTING:, :, j], margin)
            groups = {"all": d} | {k: d.filter(pl.col("kind") == k) for k in KINDS}
            groups["2:15 to 2:01"] = d.filter("early")
            groups["2:00 or less"] = d.filter(~pl.col("early"))
            out[name][world] = {}
            print(f"\n{name}, {world} world, margins {margin}")
            for k, g in groups.items():
                clear, found = g.filter("clear"), {c: share(g, c) for c in ("gaps", "wins")}
                out[name][world][k] = found | {
                    "clear": clear.height / g.height,
                    "right_when_clear": clear["right"].mean(),
                    "worst_when_clear": clear["cost"].max(),
                    "points_long": g["long"].mean(), "off": g["off"].mean(),
                }  # fmt: skip
                text = ", ".join(
                    f"{c} {100 * v['held']:.1f} ({100 * v['low']:.1f} to {100 * v['high']:.1f})"
                    for c, v in found.items()
                )
                print(f"  {k:13} n {found['gaps']['situations']:3}  {text}  clear "
                      f"{100 * clear.height / g.height:.0f}%, right when clear "
                      f"{100 * (clear['right'].mean() or 0):.1f}%, worst "
                      f"{clear['cost'].max() or 0:.1f}  long {g['long'].mean():.1f}  off "
                      f"{g['off'].mean():.1f}")  # fmt: skip
    path = MODEL.parents[2] / "docs/evals/nfl-late-ranges.json"
    path.write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    os.environ["OMP_NUM_THREADS"] = os.environ["VECLIB_MAXIMUM_THREADS"] = str(ranges.THREADS)
    {"truth": truth, "tables": tables, "report": report}.get(
        sys.argv[1], lambda: run(int(sys.argv[2]))
    )()
