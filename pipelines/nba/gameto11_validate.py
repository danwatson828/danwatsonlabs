"""Game to 11: checks on the model that the app never shows (ADR-016).

Reads the snapshot and the player export (data/gameto11/players), and writes
data/gameto11/validation.json, which the engine's validation tests read. The app doesn't
copy it (apps/gameto11/scripts/copy-data.mjs copies players/ and index.json only).

- **Imputation.** Ridge vs the plain average of three models vs ridge with a nearest-neighbor
  and trees correction, on 5 folds grouped by player, overall and on the most extreme 2%. Then
  a held-out era: fit on 1991 on, predict 1983-1990, where every stat was recorded, and count
  how often the truth lands within ±1 sd (it should be about 68%).
- **Player types.** k-means on each player's peak: twelve era-relative ratings and size
  against his era. k is picked by silhouette, and refitting on 80% subsamples checks the
  types are stable (adjusted Rand index).
- **Comps.** Each player's 5 nearest neighbors in the same space. The engine checks that
  players with similar inputs get similar results, and flags the ones who don't.
- **Positions.** A classifier trained on the database's labels, with out-of-fold
  probabilities, flags labels it's confident are wrong (confident learning). It checks the
  height rule in infer_position without being told about it.
- **Hall of Fame baseline.** Each player's peak Game Score, the box-score measure the engine's
  Hall of Fame check is compared with.

Usage: uv run python -m nba.gameto11_validate <snapshot.duckdb> [--quick]
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

from nba.gameto11_export import (
    DATA,
    POSITION_FLAG,
    RATING_NAMES,
    TARGETS,
    Imputer,
    ResidualModel,
    features,
    imputation_models,
    infer_position,
    is_peer,
    load_seasons,
    peak_window,
    position_flags,
    qualifying,
    weight,
)

RATINGS = RATING_NAMES
COMPS = 5
SEED = 0


def _rmse(p, y, m=None) -> float:
    import numpy as np

    if m is None:
        m = np.ones(len(y), bool)
    return float(np.sqrt(np.mean((p[m] - y[m]) ** 2)))


def imputation_report(seasons: list[dict]) -> dict:
    """Held-out error of three candidate imputers, overall and on the tails."""
    import numpy as np
    from sklearn.ensemble import VotingRegressor
    from sklearn.linear_model import Ridge
    from sklearn.model_selection import GroupKFold

    makers = {
        "ridge": lambda: Ridge(alpha=1.0),
        "average": lambda: VotingRegressor(
            [("ridge", Ridge(alpha=1.0)), *imputation_models().items()]
        ),
        "ridgePlusCorrection": ResidualModel,
    }
    train = [s for s in seasons if s["season"] >= 1983 and is_peer(s)]
    out = {}
    for target in TARGETS:
        rows = [s for s in train if target in s["z"]]
        x = np.array([features(s, True, target) for s in rows])
        y = np.array([s["z"][target] for s in rows])
        groups = np.array([s["player_id"] for s in rows])
        pred = {k: np.zeros(len(y)) for k in makers}
        for tr, te in GroupKFold(n_splits=5).split(x, y, groups):
            for k, make in makers.items():
                pred[k][te] = make().fit(x[tr], y[tr]).predict(x[te])
        # The tail: the 2% of player-seasons ridge calls most extreme, chosen without y.
        lin = pred["ridge"]
        tail = np.abs(lin) >= np.quantile(np.abs(lin), 0.98)
        out[target] = {
            "n": len(y),
            **{
                k: {
                    "rmse": round(_rmse(p, y), 3),
                    "tailRmse": round(_rmse(p, y, tail), 3),
                    # > 0: more extreme than the truth; < 0: pulled toward the middle.
                    "tailBias": round(float(np.mean((p[tail] - y[tail]) * np.sign(lin[tail]))), 3),
                }
                for k, p in pred.items()
            },
        }
    return out


def held_out_era(seasons: list[dict]) -> dict:
    """Fit on 1991 on, impute 1983-1990 as if those stats were missing, compare with the truth."""
    import numpy as np

    imp = Imputer().fit(seasons, years=(1991, 9999))
    test = [s for s in seasons if 1983 <= s["season"] <= 1990 and is_peer(s)]
    imp.impute_all(test)
    out = {}
    for target in TARGETS:
        rows = [s for s in test if target in s["z"]]
        z = np.array([s["z"][target] for s in rows])
        got = [imp.predict(s, target) for s in rows]
        p = np.array([g[0] for g in got])
        sd = np.array([g[1] for g in got])
        out[target] = {
            "n": len(rows),
            "rmse": round(_rmse(p, z), 3),
            "sd": round(float(sd.mean()), 3),
            "within1sd": round(float(np.mean(np.abs(p - z) <= sd)), 3),
            "within2sd": round(float(np.mean(np.abs(p - z) <= 2 * sd)), 3),
        }
    return out


def peak_game_score(seasons: list[dict]) -> dict[int, float]:
    """Each player's peak-window Game Score z: the box-score baseline for the Hall of Fame check."""
    season_max: dict[int, int] = defaultdict(int)
    for s in seasons:
        season_max[s["season"]] = max(season_max[s["season"]], s["g"])
    by_player: dict[int, list[dict]] = defaultdict(list)
    for s in seasons:
        by_player[s["player_id"]].append(s)
    out = {}
    for pid, ss in by_player.items():
        window = [s for s in peak_window(qualifying(ss, season_max)) if "gmsc" in s["z"]]
        if window:
            total = sum(weight(s) for s in window)
            out[pid] = sum(s["z"]["gmsc"] * weight(s) for s in window) / total
    return out


def read_players(players_dir: Path = DATA / "players") -> list[dict]:
    return [json.loads(f.read_text()) for f in sorted(players_dir.glob("*.json"))]


def style_matrix(players: list[dict]):
    """Peak ratings and size against the era's average body, standardized. Shot mix is left
    out: for the hand-curated players it's hand-set and for everyone else it follows from
    position and size, so with it in, every curated player's nearest neighbors were the other
    curated players (Russell's included Curry)."""
    import numpy as np
    from sklearn.preprocessing import StandardScaler

    rows = []
    for p in players:
        peak, body = p["peak"], p["body"]
        rows.append(
            [peak["ratings"][r]["z"] for r in RATINGS]
            + [
                (body["heightIn"]["v"] - peak["field"]["heightIn"]) / 3,
                (body["weightLb"]["v"] - peak["field"]["weightLb"]) / 25,
            ]
        )
    names = [*RATINGS, "height", "weight"]
    return StandardScaler().fit_transform(np.array(rows)), names


def player_types(x, names: list[str], ks=range(4, 11)) -> dict:
    """k-means types: k by silhouette, stability by refitting on 80% subsamples."""
    import numpy as np
    from sklearn.cluster import KMeans
    from sklearn.metrics import adjusted_rand_score, silhouette_score

    def fit(k, data):
        return KMeans(n_clusters=k, n_init=20, random_state=SEED).fit(data)

    rng = np.random.default_rng(SEED)
    scores = {}
    for k in ks:
        model = fit(k, x)
        ari = []
        for _ in range(20):
            idx = rng.choice(len(x), size=int(0.8 * len(x)), replace=False)
            ari.append(adjusted_rand_score(model.labels_[idx], fit(k, x[idx]).labels_))
        scores[k] = {
            "silhouette": round(float(silhouette_score(x, model.labels_)), 3),
            "stability": round(float(np.mean(ari)), 3),
        }
    k = max(ks, key=lambda k: (scores[k]["silhouette"], scores[k]["stability"]))
    model = fit(k, x)
    types = []
    for c in range(k):
        center = model.cluster_centers_[c]
        top = np.argsort(-np.abs(center))[:4]
        types.append(
            {
                "id": c,
                "size": int(np.sum(model.labels_ == c)),
                "traits": [f"{'+' if center[i] > 0 else '-'}{names[i]}" for i in top],
                "center": {n: round(float(v), 2) for n, v in zip(names, center, strict=True)},
            }
        )
    return {"k": k, "byK": scores, "types": types, "labels": model.labels_.tolist()}


def comps(x, slugs: list[str], n: int = COMPS) -> dict[str, list[str]]:
    from sklearn.neighbors import NearestNeighbors

    _, idx = NearestNeighbors(n_neighbors=n + 1).fit(x).kneighbors(x)
    return {slugs[i]: [slugs[j] for j in row if j != i][:n] for i, row in enumerate(idx)}


def position_check(players: list[dict], raw: dict[int, str | None]) -> dict:
    """How the position classifier's flags line up with the height rule (infer_position)."""
    labels = [raw.get(p["dbPlayerId"]) for p in players]
    flags = position_flags(players, labels)
    rows = [
        (p, label, flag)
        for p, label, flag in zip(players, labels, flags, strict=True)
        if label and flag
    ]
    flagged = [r for r in rows if r[2][0] < POSITION_FLAG]
    by_rule = [r for r in rows if infer_position(r[1], r[0]["body"]["heightIn"]["v"]) != r[1]]
    return {
        "players": len(rows),
        "accuracy": round(sum(r[2][1] == r[1][0] for r in rows) / len(rows), 3),
        "flagged": len(flagged),
        "relabeledByHeightRule": len(by_rule),
        "relabeledAndFlagged": sum(1 for r in by_rule if r[2][0] < POSITION_FLAG),
        "flaggedOnly": [
            {
                "slug": p["slug"],
                "label": label,
                "model": flag[1],
                "pLabel": round(flag[0], 3),
                "heightIn": p["body"]["heightIn"]["v"],
                "exported": p["position"],
            }
            for p, label, flag in sorted(flagged, key=lambda r: r[2][0])
            if infer_position(label, p["body"]["heightIn"]["v"]) == label
        ],
    }


def raw_positions(con) -> dict[int, str | None]:
    return dict(con.execute("SELECT player_id, position FROM v_players").fetchall())


def validate(con, out: Path = DATA / "validation.json", quick: bool = False) -> dict:
    """quick: keep the imputation results already in `out` (they take minutes)."""
    seasons, _, _ = load_seasons(con)
    players = read_players()
    slugs = [p["slug"] for p in players]
    x, names = style_matrix(players)
    types = player_types(x, names)
    gmsc = peak_game_score(seasons)
    report = {
        "about": "Validation data for Game to 11 (pipelines/nba/gameto11_validate.py, ADR-016).",
        **(
            {k: json.loads(out.read_text())[k] for k in ("imputation", "heldOutEra")}
            if quick
            else {"imputation": imputation_report(seasons), "heldOutEra": held_out_era(seasons)}
        ),
        "types": {k: v for k, v in types.items() if k != "labels"},
        "positions": position_check(players, raw_positions(con)),
        "players": {
            p["slug"]: {
                "type": types["labels"][i],
                "comps": c,
                "peakGameScoreZ": (
                    round(gmsc[p["dbPlayerId"]], 3) if p["dbPlayerId"] in gmsc else None
                ),
            }
            for i, (p, c) in enumerate(zip(players, comps(x, slugs).values(), strict=True))
        },
    }
    out.write_text(json.dumps(report, sort_keys=True, separators=(",", ":")) + "\n")
    return report


def main(snapshot: str, quick: bool = False) -> None:
    import duckdb

    con = duckdb.connect(snapshot, read_only=True)
    r = validate(con, quick=quick)
    print(json.dumps({k: v for k, v in r.items() if k != "players"}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], "--quick" in sys.argv)
