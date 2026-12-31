"""Pack the fitted models into the three small files the Gamecall app downloads.

    uv run python -m nfl.export_web            # needs nfl.draws, then nfl.endgame_draws

- `model.bin.gz`: the shipped fit. `draws.bin.gz`: the 50 refits behind the ranges.
- `endgame.bin.gz`: the last-two-minutes model for all 51 (nfl.endgame_pack).
- `checks.json`: this engine's answers for a broad set of fourth downs. The TypeScript engine
  (packages/gamecall-engine) has to match them.

Only the current season's rules are packed. A file is a 4-byte length, that much JSON (one object
per fit), then every fit's trees as fixed-size arrays. Each tree is filled out to depth 4, so
reading one is four comparisons and no pointers.
"""

import base64
import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np
import polars as pl
import xgboost as xgb

from nfl import early, endgame, endgame_draws, endgame_pack
from nfl.download import RAW
from nfl.draws import DRAWS, SEED, folder, resample
from nfl.fourth import engine as fourth
from nfl.wp import engine as wp
from nfl.wp.data import SEALED_FROM, load_sources
from nfl.wp.kickoff import ONSIDE_RULES, kickoff_era

OUT = wp.MODEL.parent / "gamecall"
SEASON = SEALED_FROM  # whose rules the app uses. Nothing is learned from it
DEPTH, SPLITS, LEAVES = 4, 15, 16
LEAF_STEPS = 32767


def full_trees(booster: xgb.Booster) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Every tree as 15 splits (feature, threshold) and 16 leaves, breadth first. Go right when
    the value is at least the threshold. A branch that ends early repeats its leaf."""
    model = json.loads(booster.save_raw("json"))["learner"]["gradient_booster"]["model"]
    trees = model["trees"]
    feature = np.zeros((len(trees), SPLITS), np.uint8)
    threshold = np.zeros((len(trees), SPLITS), np.float32)
    leaf = np.zeros((len(trees), LEAVES))

    for t, tree in enumerate(trees):
        left, right = tree["left_children"], tree["right_children"]
        split, value = tree["split_indices"], tree["split_conditions"]

        def fill(node: int, slot: int, t=t, left=left, right=right, split=split, value=value):
            ends = left[node] == -1
            if slot >= SPLITS:
                if not ends:
                    raise ValueError(f"tree {t} is deeper than {DEPTH}")
                leaf[t, slot - SPLITS] = value[node]
                return
            if not ends:
                feature[t, slot], threshold[t, slot] = split[node], value[node]
            fill(node if ends else left[node], 2 * slot + 1)
            fill(node if ends else right[node], 2 * slot + 2)

        fill(0, 0)
    return feature, threshold, leaf


def tree_bytes(booster: xgb.Booster) -> tuple[dict, bytes]:
    """The trees with thresholds as places in a sorted list and leaves in 32,767 steps."""
    feature, threshold, leaf = full_trees(booster)
    cuts, place = np.unique(threshold, return_inverse=True)
    step = float(np.abs(leaf).max() / LEAF_STEPS)
    body = (
        cuts.astype("<f4").tobytes()
        + place.astype("<u2").tobytes()
        + np.rint(leaf / step).astype("<i2").tobytes()
        + feature.tobytes()
    )
    body += b"\0" * (-len(body) % 4)
    return {"trees": len(feature), "cuts": len(cuts), "step": step, "bytes": len(body)}, body


def one_fit(wp_path: Path, fourth_path: Path, plays: dict) -> tuple[dict, bytes]:
    w, f = json.loads(wp_path.read_text()), json.loads(fourth_path.read_text())
    booster = xgb.Booster()
    booster.load_model(bytearray(base64.b64decode(w["first_down"].pop("trees"))))
    trees, body = tree_bytes(booster)
    kick = w["kickoffs"]
    return {
        "first_down": w["first_down"] | {"trees": trees},
        "kickoffs": {
            "normal": kick["normal"][str(kickoff_era(SEASON))],
            "onside": kick["onside"][str(ONSIDE_RULES)],
            "free_kick": kick["free_kick"],
            "onside_rate": kick["onside_rate"],
        },
        "drives": w["drives"],
        "extra_point": w["tries"]["extra_point"]["15"],
        "two_point": w["tries"]["two_point"],
        "go": f["go"],
        "field_goal": f["field_goal"],
        "punt": f["punt"],
        "early": plays,
        "trained_through": w["trained_through"],
    }, body


def pack(fits: list[tuple[dict, bytes]]) -> bytes:
    head = json.dumps([d for d, _ in fits], separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    raw = struct.pack("<I", len(head)) + head + b"".join(b for _, b in fits)
    return gzip.compress(raw, 9, mtime=0)


# --- States to check the app's engine against ----------------------------------------------------


def check_states(n: int = 400, seed: int = SEED) -> list[dict]:
    """Regulation fourth downs from everywhere, half of them in the last minutes of a half."""
    rng, rows = np.random.default_rng(seed), []
    for i in range(n):
        quarter = int(rng.choice([1, 2, 3, 4], p=[0.15, 0.25, 0.15, 0.45]))
        late = quarter in (2, 4) and i % 3 > 0
        clock = int(rng.integers(1, 180 if late else 900))
        line = int(rng.integers(1, 100))
        rows.append({
            "quarter": quarter,
            "seconds_left": float(clock + (900 if quarter in (1, 3) else 0)),
            "score_diff": int(np.rint(rng.normal(0, 4 if late else 10))),
            "favored_by": float(np.rint(rng.normal(0, 6) * 2) / 2),
            "yards_to_goal": float(line),
            "yards_to_go": float(min(line, rng.integers(1, 11 if i % 4 else 26))),
            "roof": str(rng.choice(["outdoors", "dome", "closed", "open"])),
            "home": float(rng.choice([0, 0.5, 1])),
            "timeouts": int(rng.integers(0, 4)),
            "opponent_timeouts": int(rng.integers(0, 4)),
            "total": float(np.rint(rng.normal(45, 4) * 2) / 2),
            "receives_second_half": bool(rng.integers(0, 2)) if quarter <= 2 else None,
        })  # fmt: skip
    return rows


def overtime_states(n: int = 160, seed: int = SEED + 1) -> list[dict]:
    """Overtime fourth downs: the first possession, the answer to a score, and any score wins."""
    rng, rows = np.random.default_rng(seed), []
    for i, row in enumerate(check_states(n, seed)):
        possession = i % 3 + 1
        rows.append(
            row | {
                "quarter": 5, "seconds_left": float(rng.integers(1, 600)),
                "possession": possession,
                "score_diff": -int(rng.choice([3, 3, 6, 7, 7, 8])) if possession == 2 else 0,
                "timeouts": min(row["timeouts"], 2), "receives_second_half": None,
                "opponent_timeouts": min(row["opponent_timeouts"], 2),
            }
        )  # fmt: skip
    return rows


def overtime_checks(shipped: tuple[Path, Path], draws: dict[str, tuple[Path, Path]]) -> dict:
    rows, engine = overtime_states(), wp.load(shipped[0])
    tries = []
    for i, row in enumerate(rows[:40]):
        diff = [6, -1, 0, -2][i % 4]
        state = row | {"score_diff": diff, "possession": 1 if diff == 6 else 2}
        values = engine.overtime_tries(
            state | {"season": SEASON, "playoff": False}, state["possession"], diff
        )
        tries.append({"state": state, "values": [round(float(v), 8) for v in values]})
    return {
        "states": rows,
        "shipped": answers(shipped, rows),
        "draws": {i: answers(paths, rows) for i, paths in draws.items()},
        "tries": tries,
    }


def late_engine(path: Path, ending: endgame.Adjusted | None) -> wp.Engine:
    win = wp.load(path)
    return endgame.Mixed.of(win, ending) if ending else win


def answers(
    paths: tuple[Path, Path], rows: list[dict], ending: endgame.Adjusted | None = None
) -> list[list[float | None]]:
    """For each state: the chance of success for go and field goal, then all three values."""
    states = [fourth.Fourth(season=SEASON, **r) for r in rows]
    table = fourth.load(paths[1]).value(states, late_engine(paths[0], ending))
    by = {a: table.filter(action=a).sort("row") for a in fourth.ACTIONS}
    columns = [by["go"]["success"], by["field_goal"]["success"], *(t["value"] for t in by.values())]
    return [
        [None if v is None else round(v, 8) for v in row]
        for row in zip(*(c.to_list() for c in columns), strict=True)
    ]


def kick_answers(
    path: Path, rows: list[dict], ending: endgame.Adjusted
) -> dict[str, list[list[float]]]:
    """For each state: a touchdown just scored (kick, go for two), and a kickoff about to be made
    (deep, onside), from the side of the team that chooses."""
    engine = late_engine(path, ending)
    names = ["quarter", "seconds_left", "score_diff", "favored_by", "home", "timeouts",
             "opponent_timeouts", "receives_second_half"]  # fmt: skip
    s = wp._checked(
        pl.DataFrame(rows, infer_schema_length=None)
        .select(names)
        .with_columns(kind=pl.lit("touchdown"), season=pl.lit(SEASON))
    )
    none, one, two = (engine._then_kick_off(s, p) for p in (0, 1, 2))
    made, good = engine._made(s), engine.tries.two_point
    receiver = wp._flip(s)
    deep, onside = (
        1 - engine._average(receiver, spread)
        for spread in (engine.kickoffs.era(SEASON), engine.kickoffs.onside_kick(SEASON))
    )

    def pairs(a: np.ndarray, b: np.ndarray) -> list[list[float]]:
        return [[round(float(x), 8), round(float(y), 8)] for x, y in zip(a, b, strict=True)]

    return {
        "tries": pairs(made * one + (1 - made) * none, good * two + (1 - good) * none),
        "kickoffs": pairs(deep, onside),
    }


def game_ids() -> list[str]:
    """Every game the refits drew from, so the plays are drawn with them."""
    files = [s.filename for s in load_sources() if s.kind == "pbp" and s.season < SEALED_FROM]
    return (
        pl.scan_parquet([RAW / f for f in files])
        .select(pl.col("game_id").unique())
        .collect()["game_id"]
        .to_list()
    )


if __name__ == "__main__":
    count = int(sys.argv[1]) if len(sys.argv) > 1 else DRAWS
    shipped = (wp.MODEL, fourth.MODEL)
    drawn = [(folder() / f"wp-{i:03}.json", folder() / f"fourth-{i:03}.json") for i in range(count)]
    OUT.mkdir(exist_ok=True)
    plays, ids = early.load(RAW), game_ids()
    early.MODEL.write_text(json.dumps(early.fit(plays)) + "\n")
    (OUT / "model.bin.gz").write_bytes(pack([one_fit(*shipped, early.fit(plays))]))
    (OUT / "draws.bin.gz").write_bytes(
        pack([one_fit(*p, early.fit(plays, resample(ids, i))) for i, p in enumerate(drawn)])
    )
    late = [endgame_draws.saved(i) for i in range(-1, count)]
    (OUT / "endgame.bin.gz").write_bytes(endgame_pack.pack(late))
    # The checks use the packed tables, because the app does.
    ending, *endings = endgame_pack.unpack((OUT / "endgame.bin.gz").read_bytes())
    rows = check_states()
    some = {str(i): answers(drawn[i], rows[:120], endings[i]) for i in (0, count - 1)}
    checks = {
        "season": SEASON,
        "states": rows,
        "shipped": answers(shipped, rows, ending),
        "draws": some,
        **kick_answers(wp.MODEL, rows[:120], ending),
        "overtime": overtime_checks(shipped, {str(i): drawn[i] for i in (0, count - 1)}),
    }
    (OUT / "checks.json").write_text(json.dumps(checks, separators=(",", ":")) + "\n")
    for path in sorted(OUT.iterdir()):
        print(f"{path.name}: {path.stat().st_size:,} bytes")
