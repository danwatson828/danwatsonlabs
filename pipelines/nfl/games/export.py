"""Writes every game for the app: one compressed file a season (docs/adr/019).

Chances are whole numbers out of 1,000, so 573 is 57.3%. A play is a short list, in `PLAY` order.
The app's build splits a season into one small file a game.
"""

import gzip
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import polars as pl

from nfl.agree import warned
from nfl.coaches import fits
from nfl.games.plays import KINDS
from nfl.games.value import ENGINE
from nfl.wp.engine import MODEL

OUT = MODEL.parent / "gamecall" / "games"
PARTS = 7
# The main tool opens a play only if it picks the same option and every chance is this close.
TOOL_GAP = 0.01
PLAY = [
    "quarter", "clock", "home_ball", "home_score", "away_score", "down", "to_go", "line",
    "home_timeouts", "away_timeouts", "kind", "flags", "yards", "chance", "change", "run", "pass",
]  # fmt: skip
KICKOFF, TRY = 0, 5  # stand in for the down
LABELS = ["none", "close", "clear"]


def tool_values(g: pl.DataFrame) -> np.ndarray:
    """What the main tool would answer for each decision: blank in overtime and the playoffs."""
    from nfl.fourth.evaluate import from_decisions

    out = np.full((g.height, 3), np.nan)
    can = ((g["quarter"] <= 4) & (g["season_type"] == "REG")).to_numpy()
    home = pl.col("is_home")
    t = from_decisions(g).with_columns(
        g["row"],
        is_try=g["decision_type"] == "try",
        neutral=g["neutral_site"],
        home_team=g.select(pl.when(home).then("team").otherwise("opponent")).to_series(),
        away_team=g.select(pl.when(home).then("opponent").otherwise("team")).to_series(),
    )
    t = t.with_columns(pl.col(pl.Boolean).cast(pl.Int8))

    def one(part: int) -> None:
        rows = np.flatnonzero(can)[part::PARTS]
        paths = [fits.OUT / f".tool-{part}.{x}" for x in ("json", "out")]
        paths[0].write_text(json.dumps(t[rows].to_dict(as_series=False)))
        try:
            subprocess.run(["node", ENGINE.with_name("tool.ts"), *map(str, paths)], check=True)
            out[rows] = np.fromfile(paths[1]).reshape(-1, 3)
        finally:
            for p in paths:
                p.unlink(missing_ok=True)

    with ThreadPoolExecutor(PARTS) as pool:
        list(pool.map(one, range(PARTS)))
    return out


def opens(values: np.ndarray, tool: np.ndarray) -> np.ndarray:
    """Whether the main tool gives the same answer to within `TOOL_GAP`."""
    known = np.isfinite(tool).any(1) & (np.isfinite(values) == np.isfinite(tool)).all(1)
    gap = np.nanmax(np.abs(np.where(known[:, None], values - tool, 9.0)), axis=1)
    same = np.nanargmax(np.where(known[:, None], tool, values), 1) == np.nanargmax(values, 1)
    return known & same & (gap <= TOOL_GAP)


def with_decisions(t: pl.DataFrame, value: np.ndarray, g: pl.DataFrame, usual: np.ndarray):
    """Puts the graded decisions beside their plays. The chance before one is the league's usual
    mix of its options."""
    options = g.select("v0", "v1", "v2").fill_null(np.nan).to_numpy()
    legal = np.isfinite(options)
    share = np.where(legal, usual, 0)
    mix = (share * np.where(legal, options, 0)).sum(1) / share.sum(1)
    graded = g.select(
        "game_id", "play_id", "coach", "chosen", "label", "v0", "v1", "v2", "choice", "outcome",
        cost=pl.col("cost"),
        mix=mix,
        opens=opens(options, tool_values(g)),
    )  # fmt: skip
    return (
        t.with_columns(pl.col("play_id").cast(pl.Int32), at=pl.int_range(pl.len()))
        .with_columns(
            before=pl.Series(value[:, 0], nan_to_null=True),
            run=pl.Series(value[:, 1], nan_to_null=True),
            throw=pl.Series(value[:, 2], nan_to_null=True),
        )
        .join(graded, on=["game_id", "play_id"], how="left", maintain_order="left")
        .with_columns(before=pl.coalesce("mix", "before"))
    )


def for_home(t: pl.DataFrame) -> pl.DataFrame:
    """The home team's chance before each play, and how much the play moved it. The last play moves
    it to the result. Blank beside a blank."""
    home = pl.when("has_ball").then("before").otherwise(1 - pl.col("before"))
    won = pl.when("has_ball").then("won").otherwise(1 - pl.col("won"))
    return (
        t.with_columns(chance=home, home_won=won)
        .with_columns(after=pl.col("chance").shift(-1).over("game_id"),
                      last=pl.int_range(pl.len()).over("game_id") == pl.len().over("game_id") - 1)
        .with_columns(
            change=pl.when("last").then("home_won").otherwise("after") - pl.col("chance")
        )
    )  # fmt: skip


def mille(x: pl.Expr) -> pl.Expr:
    return (1000 * x).round().cast(pl.Int64)


def plays_of(t: pl.DataFrame) -> pl.DataFrame:
    long = pl.col("quarter").is_in([1, 3])
    ours, theirs = pl.col("posteam_score"), pl.col("defteam_score")
    return t.with_columns(
        clock=(pl.col("seconds_left") - pl.when(long).then(900).otherwise(0)).cast(pl.Int64),
        home_ball=pl.col("has_ball").cast(pl.Int8),
        home_score=pl.when("has_ball").then(ours).otherwise(theirs).cast(pl.Int64),
        away_score=pl.when("has_ball").then(theirs).otherwise(ours).cast(pl.Int64),
        down=pl.when(pl.col("event") == "try").then(TRY).otherwise(pl.col("down").fill_null(0)),
        to_go=pl.col("yards_to_go").cast(pl.Int64),
        line=pl.col("yards_to_goal").cast(pl.Int64),
        home_timeouts=pl.when("has_ball").then("timeouts").otherwise("opponent_timeouts")
        .cast(pl.Int64),
        away_timeouts=pl.when("has_ball").then("opponent_timeouts").otherwise("timeouts")
        .cast(pl.Int64),
        chance=mille(pl.col("chance")),
        change=mille(pl.col("change")),
        run=mille(pl.col("run")),
        **{"pass": mille(pl.col("throw"))},
    )  # fmt: skip


def decision(r: dict) -> list:
    """[options out of 1,000, the one chosen, label, given up in tenths of a point, whether the
    main tool gives the same answer, outcome, the play's id on the coach pages]"""
    two = r["down"] == TRY
    options = [r["v0"], r["v1"]] if two else [r["v0"], r["v1"], r["v2"]]
    return [
        [None if v is None else round(1000 * v) for v in options],
        r["chosen"], LABELS.index(r["label"]), round(1000 * r["cost"]), int(r["opens"]),
        r["outcome"], r["play_id"],
    ]  # fmt: skip


def season_file(t: pl.DataFrame, swing: dict) -> dict:
    games = []
    for (game,), rows in t.group_by("game_id", maintain_order=True):
        r = rows.row(0, named=True)
        listed = plays_of(rows)
        weak = [
            i for i, s in enumerate(rows.iter_rows(named=True))
            if s["quarter"] == 4 and warned(s)
        ]  # fmt: skip
        found = {
            i: decision(x)
            for i, x in enumerate(listed.iter_rows(named=True))
            if x["chosen"] is not None
        }
        home, away = r["home_team"], r["away_team"]
        games.append({
            "id": game, "season": r["season"], "week": r["week"],
            "playoffs": r["season_type"] == "POST", "home": home, "away": away,
            "score": [int(r["final_home"]), int(r["final_away"])],
            "coaches": [r["home_coach"], r["away_coach"]], "neutral": r["neutral"],
            "spread": r["spread_line"], "roof": r["roof"],
            # Decision swing for the home team, in points, and the part from calls not clear.
            "swing": swing.get((game, home), [0, 0]),
            "second_half": int(r["home_gets_second_half"]),
            "weak": [weak[0], weak[-1]] if weak else None,
            "plays": [list(p) for p in listed.select(PLAY).iter_rows()],
            "decisions": found,
        })  # fmt: skip
    return {"season": t["season"][0], "kinds": KINDS, "games": games}


def write(t: pl.DataFrame, value: np.ndarray, g: pl.DataFrame, usual: np.ndarray) -> None:
    from nfl.coaches.report import swings

    swing = {
        (r["game_id"], r["team"]): [round(r["swing"], 1), round(r["swing_close"], 1)]
        for r in swings(g).to_dicts()
    }
    t = for_home(with_decisions(t, value, g, usual))
    OUT.mkdir(parents=True, exist_ok=True)
    for (season,), rows in t.group_by("season", maintain_order=True):
        raw = json.dumps(season_file(rows, swing), separators=(",", ":"), ensure_ascii=False)
        body = gzip.compress(raw.encode(), 9, mtime=0)
        (OUT / f"{season}.json.gz").write_bytes(body)
        print(season, len(raw) // 1024, "KB,", len(body) // 1024, "KB packed", flush=True)
