"""The costliest and the smartest calls since 1999.

    uv run python -m nfl.calls    # under a minute

Run it after `nfl.coaches grade` and `nfl.games export`. The calls, their labels and their costs
come from the committed past games. Two things aren't in there: how sure the model is of each gap,
and how often the league makes the same choice. Those come from the working files that
`nfl.coaches value` leaves in the raw folder, and it stops if the two don't describe the same model.

Every list is ranked on the choice, by how far it was from the best other option. How the play
turned out is never used. The rules for what is left out are at the top, set before the final lists
were made, except `UNUSUAL`: see docs/evals/nfl-calls-v0.md.
"""

import gzip
import json

import numpy as np
import polars as pl

from nfl.coaches import fits
from nfl.coaches.policy import choice
from nfl.coaches.report import EVAL as GRADES
from nfl.coaches.states import FITTED_THROUGH, LAST_SEASON, one_person
from nfl.coaches.value import OPTIONS, new_path
from nfl.games.export import LABELS
from nfl.games.export import OUT as GAMES
from nfl.ranges import app_margin, label
from nfl.wp.engine import MODEL

OUT = MODEL.parent / "gamecall" / "calls"
EVAL = GRADES.with_name("nfl-calls.json")
SMALLEST = 3.0  # points; smaller gaps aren't listed
UNUSUAL = 0.5  # a smart call is one that fewer than this share of the league would have made
CHOICES = ["go", "field_goal", "punt", "extra_point", "two_point"]
COLUMNS = [
    "game", "play", "week", "playoffs", "team", "opponent", "place", "quarter", "seconds", "score",
    "line", "to_go", "choice", "options", "gap", "low", "high", "usual", "coach", "fake", "outcome",
    "final",
]  # fmt: skip


# Overtime calls can be clear once the next score wins, but the lists have always left overtime out.
EXTRA = pl.col("quarter") > 4


def gaps(main: np.ndarray, chosen: np.ndarray) -> np.ndarray:
    """What was chosen, less the best of the other options. Above zero: it was the best one."""
    at = np.arange(len(main))
    other = main.copy()
    other[at, chosen] = -np.inf
    return main[at, chosen] - np.nanmax(other, axis=1)


def gap_range(main: np.ndarray, refits: np.ndarray, chosen: int, margin: float):
    """The label the app gives, and the 90% range for the size of the gap."""
    best, near, (rivals, low, high) = label(main, refits, margin)
    other = chosen if chosen != best else max(rivals, key=lambda k: main[k])
    k = rivals.index(other)
    return len(near) == 1, float(low[k]), float(high[k])


def committed() -> pl.DataFrame:
    """Every clear call in the past games, as committed."""
    rows = []
    for path in sorted(GAMES.glob("*.json.gz")):
        season = json.loads(gzip.decompress(path.read_bytes()))
        if season["season"] > LAST_SEASON:
            raise ValueError(f"season {season['season']} is sealed")
        for g in season["games"]:
            for options, _, said, cost, _, _, play in g["decisions"].values():
                if LABELS[said] == "clear":
                    top = max(v for v in options if v is not None)
                    rows.append((g["id"], play, cost, top, g["score"]))
    return pl.DataFrame(
        rows, ["game_id", "play_id", "cost", "top", "final"], orient="row"
    ).with_columns(pl.col("play_id").cast(pl.Int32))


def table() -> tuple[pl.DataFrame, np.ndarray, np.ndarray]:
    """The committed decisions, in the working files' order, with their main values and how often
    the league takes each option."""
    d = pl.read_parquet(MODEL.parent / "decisions.parquet").filter(pl.col("season") <= LAST_SEASON)
    main = np.full((d.height, 3), np.nan)
    paths = list(fits.OUT.glob("values-fold-*.npz"))
    if not paths:
        raise SystemExit("run `nfl.coaches fit`, `value` and `grade` first")
    usual = np.load(fits.OUT / "usual.npy")
    if LAST_SEASON > FITTED_THROUGH:
        paths.append(new_path(fits.SHIPPED))
        usual = np.concatenate([usual, np.load(fits.OUT / "new-usual.npy")])
    for path in paths:
        with np.load(path) as f:
            main[f["rows"]] = f["numbers"][:, :3]
    return d, main, usual


def refits_of(rows: np.ndarray) -> dict[int, np.ndarray]:
    """The values of these decisions in every refit that missed their game."""
    found: dict[int, list] = {int(r): [] for r in rows}
    paths = sorted(fits.OUT.glob("values-draw-*.npz"))
    if LAST_SEASON > FITTED_THROUGH:
        paths += sorted(fits.OUT.glob("new-values-draw-*.npz"))
    for path in paths:
        with np.load(path) as f:
            seen, at, _ = np.intersect1d(f["rows"], rows, return_indices=True)
            for r, numbers in zip(seen, f["numbers"][at, :3], strict=True):
                found[int(r)].append(numbers)
    return {r: np.array(x, float) for r, x in found.items()}


def entries() -> tuple[pl.DataFrame, dict]:
    """Every call that may be listed, with its gap, range and share, and what was left out."""
    d, main, usual = table()
    chosen = choice(d)
    known = np.isfinite(main[np.arange(d.height), chosen])
    share = np.where(np.isfinite(main), usual, 0)
    share = share[np.arange(d.height), chosen] / share.sum(1)
    d = d.with_columns(
        row=np.arange(d.height),
        chosen=chosen,
        gap=np.where(known, 100 * gaps(np.where(known[:, None], main, 0.0), chosen), np.nan),
        usual=share,
        lead=pl.col("team_score") - pl.col("opponent_score"),
        coach=one_person("coach", "team"),
    )
    clear = committed()
    d = d.join(clear, on=["game_id", "play_id"], how="inner", maintain_order="left")
    if d.height != clear.height:
        raise ValueError("some past games' calls aren't in the decisions table")
    best = 1000 * np.nanmax(main[d["row"].to_numpy()], axis=1)
    cost = 10 * np.maximum(-d["gap"].to_numpy(), 0)
    if max(abs(best - d["top"].to_numpy()).max(), abs(cost - d["cost"].to_numpy()).max()) > 0.51:
        raise ValueError("the working files are from another version than the committed games")

    botched = pl.col("execution") == "botched_snap"
    big = pl.col("gap").abs() >= SMALLEST
    left_out = {
        "clear calls": d.height,
        "of them, in overtime": d.filter(EXTRA).height,
        "botched snaps": d.filter(botched & ~EXTRA).height,
        "gap under 3 points": d.filter(~big & ~EXTRA & ~botched).height,
        "best call, but the league's usual one": d.filter(
            big & ~EXTRA & ~botched & (pl.col("gap") > 0) & (pl.col("usual") >= UNUSUAL)
        ).height,
    }
    d = d.filter(big & ~EXTRA & ~botched & ((pl.col("gap") < 0) | (pl.col("usual") < UNUSUAL)))
    found, lows, highs = refits_of(d["row"].to_numpy()), [], []
    for r in d.iter_rows(named=True):
        spot = {
            "quarter": r["quarter"], "seconds_left": r["half_seconds_left"],
            "score_diff": r["lead"], "decision_type": r["decision_type"],
        }  # fmt: skip
        margin = app_margin(spot)
        sure, low, high = gap_range(main[r["row"]], found[r["row"]], r["chosen"], margin)
        if not sure:
            raise ValueError(f"{r['game_id']} {r['play_id']} is clear in the games, not here")
        lows.append(100 * low)
        highs.append(100 * high)
    values = main[d["row"].to_numpy()]
    return d.with_columns(
        low=pl.Series(lows), high=pl.Series(highs),
        options=pl.Series([[None if np.isnan(v) else round(1000 * v) for v in x] for x in values]),
    ), left_out  # fmt: skip


def row(r: dict) -> list:
    """One call, in `COLUMNS` order. Options are out of 1,000."""
    count = len(OPTIONS[r["decision_type"]])
    home, away = r["final"]
    return [
        r["game_id"], r["play_id"], r["week"], int(r["season_type"] == "POST"), r["team"],
        r["opponent"], 2 if r["neutral_site"] else int(r["is_home"]), r["quarter"],
        int(r["half_seconds_left"]), [r["team_score"], r["opponent_score"]],
        int(r["yards_to_goal"]), r["yards_to_go"], CHOICES.index(r["choice"]),
        r["options"][:count], round(abs(r["gap"]), 1), round(r["low"], 1), round(r["high"], 1),
        round(100 * r["usual"]), r["coach"], int(r["execution"] == "fake"), r["outcome"],
        [home, away] if r["is_home"] else [away, home],
    ]  # fmt: skip


def held_up(d: pl.DataFrame) -> list[dict]:
    """Did teams win as often after these calls as the model said they would? If the longest lists
    were mostly model errors, they wouldn't have."""
    out = []
    for name, some in (("costly", d.filter(pl.col("gap") < 0)), ("smart", d)):
        some = some.sort("gap", descending=name == "smart")
        for count in (25, 100, 300, some.height if name == "costly" else 0):
            x = some.head(count)
            if name == "smart":
                x = x.filter(pl.col("gap") > 0)
            if not x.height:
                continue
            said = np.array([o[c] / 1000 for o, c in zip(x["options"], x["chosen"], strict=True)])
            ours = np.array([
                f[0] - f[1] if home else f[1] - f[0]
                for f, home in zip(x["final"], x["is_home"], strict=True)
            ])  # fmt: skip
            won = (np.sign(ours) + 1) / 2
            out.append({
                "list": name, "calls": x.height, "said": 100 * said.mean(),
                "won": 100 * won.mean(),
                "chance_90": 164.49 * float(np.sqrt((said * (1 - said)).sum())) / x.height,
            })  # fmt: skip
    return out


def main() -> None:
    d, left_out = entries()
    lists = {
        "costly": d.filter(pl.col("gap") < 0).sort("gap", "row"),
        "smart": d.filter(pl.col("gap") > 0).sort("gap", "row", descending=[True, False]),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    for name, some in lists.items():
        body = {
            "through": LAST_SEASON,
            "columns": COLUMNS,
            "rows": [row(r) for r in some.to_dicts()],
        }
        text = json.dumps(body, separators=(",", ":"), ensure_ascii=False)
        (OUT / f"{name}.json").write_text(text + "\n")
    late = (
        pl.col("quarter").eq(4) & (pl.col("half_seconds_left") <= 300) & (pl.col("lead").abs() <= 8)
    )
    if LAST_SEASON > FITTED_THROUGH:
        return print({name: some.height for name, some in lists.items()})  # the study stands
    checks = {
        "left_out": left_out,
        "listed": {name: some.height for name, some in lists.items()},
        "top_25_last_five_minutes_one_score": {
            name: some.head(25).filter(late).height for name, some in lists.items()
        },
        "held_up": held_up(d),
    }  # fmt: skip
    EVAL.write_text(json.dumps(checks, indent=1) + "\n")
    print(json.dumps(checks, indent=1))


if __name__ == "__main__":
    main()
