"""Export player profiles for Game to 11 (docs/gameto11/model-spec.md, sections 2-4).

Source: the NBA Analytics database snapshot (box scores 1946-47 to 2025-26), read-only, plus
three hand-kept files: data/gameto11/curated.csv (featured players: wingspan, athletic ratings,
shot mix, signature moves, awards, a skill boost), data/gameto11/teams.csv (franchise names and
colors by season) and data/gameto11/mental.csv (competitiveness, clutch and aura for legends and
stars). Writes data/gameto11/players/<slug>.json for every player with 200+ regular-season games,
and data/gameto11/index.json for search. Run:

uv run python -m nba.gameto11_export /path/to/nba_snapshot.duckdb

How ratings are built:

- Each rate stat gets a z-score against that season's peers (500+ minutes, or 40+ games where
  minutes weren't recorded), computed only over games where the stat was recorded. A missing
  value is never read as zero. Per-36 rates where minutes were recorded, per game otherwise.
- Stats with gaps are blended with an estimate from what every era recorded (points, FT%,
  size, position, and rebounds and assists where recorded): ridge, corrected by nearest
  neighbors and boosted trees. z = w × measured + (1 − w) × imputed, w = n / (n + k). The
  model's 5-fold held-out error, grouped by player, is the imputed part's uncertainty.
- Two windows: peak (best three consecutive qualifying seasons by era-relative Game Score) and
  career (every qualifying season), each weighted by minutes, or games where minutes are thin.
- Bodies are absolute. Wingspan, reach and athletic ratings are curated for featured players
  and estimated for everyone else, with wide ranges and a source tag on every field.

Stand-ins, until the next pass: usage is shooting possessions per 36 ((FGA + 0.44 FTA) per
minute), and the rebound split is offensive and defensive rebounds per 36 (the z within the
season absorbs pace).
"""

from __future__ import annotations

import csv
import hashlib
import json
import math
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "gameto11"
SOURCE = "NBA Analytics database (box scores 1946-47 to 2025-26), via Dan Watson's snapshot"

#: Players need this many regular-season games to be in the pool.
POOL_GAMES = 200
#: Peers for a season's average and spread.
PEER_MINUTES = 500
PEER_GAMES = 40
#: A season counts toward a window with this many games (or half the season's most).
QUALIFY_GAMES = 40
PEAK_SEASONS = 3
#: Evidence at which a measured stat is half signal (model spec, section 4; start values).
#: Rates count games, shooting percentages count attempts.
K = {
    "two_pct": 300,
    "ft_pct": 150,
    "ft_rate": 30,
    "usage": 30,
    "tov_ratio": 30,
    "oreb": 15,
    "dreb": 15,
    "stl": 25,
    "blk": 15,
    "pf": 30,
    "three": 300,
}
#: Uncertainty of a fully measured z (sampling error at the evidence the K values describe).
MEASURED_SD = 0.15
#: The three-point line's first season.
THREE_POINT_LINE = 1979
ERAS = (
    (1953, "before-the-shot-clock"),
    (1978, "shot-clock"),
    (2003, "three-point-line"),
    (9999, "freedom-of-movement"),
)
MOVES = ("drive", "post", "floater", "pullup", "fadeaway", "three")
ATHLETIC = ("firstStep", "lateralQuickness", "vertical", "strength", "handle")


# ---------------------------------------------------------------------------------------------
# Seasons and season rates


def season_rates(s: dict) -> dict:
    """Rate stats for one player-season from its sums. Each value is (rate, evidence) or None.

    `s` has, for each stat X, `X` (sum over games where recorded) and `g_X` (those games), plus
    `X_m` and `min_X` (the stat and minutes over games where both were recorded).
    """
    out: dict[str, tuple[float, float] | None] = {}

    def ratio(num, den, n):
        return (num / den, n) if den and den > 0 and n > 0 else None

    three_att = s.get("fg3a_fga") or 0
    three_made = s.get("fg3m_fga") or 0
    out["two_pct"] = ratio(
        (s["fgm_fga"] or 0) - three_made, (s["fga"] or 0) - three_att, (s["fga"] or 0) - three_att
    )
    out["ft_pct"] = ratio(s["ftm_fta"] or 0, s["fta"] or 0, s["fta"] or 0)
    out["ft_rate"] = ratio(s["fta_fga"] or 0, s["fga"] or 0, s["g_fga"] or 0)
    out["three"] = (
        ((s["fg3m"] or 0), (s["fg3a"] or 0))
        if s["season"] >= THREE_POINT_LINE and s["fg3a"]
        else None
    )
    out["tov_ratio"] = ratio(s["tov"] or 0, s["tov_den"] or 0, s["g_tov"] or 0)
    for stat in ("usage", "oreb", "dreb", "stl", "blk", "pf", "ast"):
        g = s[f"g_{stat}"] or 0
        if not g:
            out[stat] = None
            continue
        if (s[f"g_m_{stat}"] or 0) >= 0.5 * g and s[f"min_{stat}"]:
            out[stat] = (36 * s[f"{stat}_m"] / s[f"min_{stat}"], g)
        else:
            out[stat] = (s[stat] / g, g)
    return out


def per36_basis(s: dict, stat: str) -> str:
    g = s[f"g_{stat}"] or 0
    return "m" if g and (s[f"g_m_{stat}"] or 0) >= 0.5 * g and s[f"min_{stat}"] else "g"


def game_score(s: dict) -> float:
    """Hollinger's Game Score from season sums; terms not recorded are left out (as zeros)."""
    v = lambda k: s.get(k) or 0  # noqa: E731
    return (
        v("pts")
        + 0.4 * v("fgm_fga")
        - 0.7 * v("fga")
        - 0.4 * (v("fta") - v("ftm_fta"))
        + 0.7 * v("oreb")
        + 0.3 * v("dreb")
        + v("stl")
        + 0.7 * v("ast")
        + 0.7 * v("blk")
        - 0.4 * v("pf")
        - v("tov")
    )


def is_peer(s: dict) -> bool:
    if s["min"] and s["g_min"] >= 0.5 * s["g"]:
        return s["min"] >= PEER_MINUTES
    return s["g"] >= PEER_GAMES


def weighted_mean_sd(values: list[tuple[float, float]]) -> tuple[float, float] | None:
    """Weighted mean and standard deviation of (value, weight) pairs."""
    total = sum(w for _, w in values)
    if total <= 0 or len(values) < 5:
        return None
    mean = sum(v * w for v, w in values) / total
    var = sum(w * (v - mean) ** 2 for v, w in values) / total
    return (mean, math.sqrt(var)) if var > 0 else None


def shrink_three(made: float, att: float, predicted: float, k: float = K["three"]) -> float:
    """3P% pulled toward the FT%-predicted 3P% by k attempts' worth (model spec, section 4)."""
    return (made + k * predicted) / (att + k)


def blend_weight(n: float, k: float) -> float:
    return n / (n + k) if n > 0 else 0.0


# ---------------------------------------------------------------------------------------------
# Era-relative z-scores


RATE_STATS = (
    "two_pct",
    "ft_pct",
    "ft_rate",
    "usage",
    "tov_ratio",
    "oreb",
    "dreb",
    "stl",
    "blk",
    "pf",
    "ast",
)


def fit_three_from_ft(seasons: list[dict]) -> tuple[float, float, float]:
    """3P% = a + b × FT% over 1983+ seasons with 100+ attempts. Returns (a, b, r)."""
    xs, ys = [], []
    for s in seasons:
        r = s["rates"]
        if s["season"] >= 1983 and r["three"] and r["three"][1] >= 100 and r["ft_pct"]:
            xs.append(r["ft_pct"][0])
            ys.append(r["three"][0] / r["three"][1])
    n = len(xs)
    if n < 10:
        return (0.35, 0.0, 0.0)
    mx, my = sum(xs) / n, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True))
    syy = sum((y - my) ** 2 for y in ys)
    b = sxy / sxx if sxx else 0.0
    r = sxy / math.sqrt(sxx * syy) if sxx and syy else 0.0
    return (my - b * mx, b, r)


def add_z_scores(seasons: list[dict]) -> tuple[float, float, float]:
    """Fills each season's `z` (stat -> z) and `n` (stat -> evidence) in place.

    Returns the FT% → 3P% fit (a, b, r)."""
    a, b, r = fit_three_from_ft(seasons)
    for s in seasons:
        r3 = s["rates"]["three"]
        ft = s["rates"]["ft_pct"]
        s["three_pct"] = (shrink_three(r3[0], r3[1], a + b * ft[0]), r3[1]) if r3 and ft else None
    by_season: dict[int, list[dict]] = defaultdict(list)
    for s in seasons:
        by_season[s["season"]].append(s)
    for group in by_season.values():
        peers = [s for s in group if is_peer(s)]
        pw = lambda s: s["min"] if s["min"] and s["g_min"] >= 0.5 * s["g"] else s["g"] * 30  # noqa: E731
        for stat in (*RATE_STATS, "three_pct", "gmsc", "pts"):
            for basis in ("m", "g"):

                def value(s, stat=stat, basis=basis):
                    if stat == "three_pct":
                        return s["three_pct"] if basis == "m" else None
                    if stat == "gmsc":
                        return (s["gmsc"], s["g"]) if s["gmsc_basis"] == basis else None
                    if stat == "pts":
                        return (s["pts"] / s["g"], s["g"]) if basis == "g" else None
                    if stat in ("usage", "oreb", "dreb", "stl", "blk", "pf", "ast"):
                        if per36_basis(s, stat) != basis:
                            return None
                    elif basis == "g":
                        return None
                    return s["rates"][stat]

                pairs = [(value(p)[0], pw(p)) for p in peers if value(p)]
                ms = weighted_mean_sd(pairs)
                if not ms:
                    continue
                mean, sd = ms
                for s in group:
                    v = value(s)
                    if v:
                        s["z"][stat] = (v[0] - mean) / sd
                        s["n"][stat] = v[1]
    for s in seasons:
        # Before the line: no attempts, so the three rating is FT% scaled by how well it predicts.
        if "three_pct" not in s["z"] and "ft_pct" in s["z"]:
            s["z_three_imputed"] = r * s["z"]["ft_pct"]
    return (a, b, r)


# ---------------------------------------------------------------------------------------------
# Imputation


TARGETS = ("two_pct", "ft_rate", "usage", "tov_ratio", "oreb", "dreb", "stl", "blk", "pf", "ft_pct")


def features(s: dict, rich: bool, target: str = "") -> list[float]:
    pos = s["position"] or ""
    base = [
        s["z"].get("pts", 0.0),
        0.0 if target == "ft_pct" else s["z"].get("ft_pct", 0.0),
        (s["height"] - 78) / 3,
        (s["weight"] - 215) / 25,
        1.0 if "G" in pos else 0.0,
        1.0 if "C" in pos else 0.0,
    ]
    if rich:
        base += [s.get("z_reb", 0.0), s.get("z_ast", 0.0)]
    return base


IMPUTE_FROM = 1983  # the first season every target is recorded


def imputation_models() -> dict:
    """The models behind the imputer (ADR-016): nearest neighbors copies similar
    player-seasons, boosted trees find interactions. Both learn what ridge gets wrong."""
    from sklearn.ensemble import HistGradientBoostingRegressor
    from sklearn.neighbors import KNeighborsRegressor
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    return {
        "knn": make_pipeline(StandardScaler(), KNeighborsRegressor(30, weights="distance")),
        "trees": HistGradientBoostingRegressor(
            max_iter=200, learning_rate=0.05, early_stopping=False, random_state=0
        ),
    }


@dataclass
class ResidualModel:
    """Ridge, plus the average of nearest neighbors and boosted trees fitted to ridge's
    residuals. Neighbors and trees can't predict past the most extreme player they trained on,
    so on their own they pull legends toward the middle; on residuals they only correct the
    line. And only where there's data to correct it with: the correction fades out as a
    player-season's distance to its 30 nearest training neighbors goes from the training
    rows' 90th percentile to their 99th. Russell and Wilt sit past it, so they keep the line
    (ADR-016)."""

    linear: object = None
    correctors: list = field(default_factory=list)
    trusted: float = 0.0  # mean neighbor distance up to which the correction counts in full
    untrusted: float = 0.0  # ... and past which it doesn't count at all

    def fit(self, x, y) -> ResidualModel:
        import numpy as np
        from sklearn.linear_model import Ridge

        self.linear = Ridge(alpha=1.0).fit(x, y)
        r = y - self.linear.predict(x)
        self.correctors = [m.fit(x, r) for m in imputation_models().values()]
        own = self.neighbor_distance(x, extra=1)  # each row's first neighbor is itself
        self.trusted, self.untrusted = (float(v) for v in np.percentile(own, [90, 99]))
        return self

    def neighbor_distance(self, x, extra: int = 0):
        scaler, knn = self.correctors[0][0], self.correctors[0][1]
        d, _ = knn.kneighbors(scaler.transform(x), n_neighbors=knn.n_neighbors + extra)
        return d[:, extra:].mean(axis=1)

    def trust(self, x):
        import numpy as np

        d = self.neighbor_distance(x)
        return np.clip((self.untrusted - d) / (self.untrusted - self.trusted), 0.0, 1.0)

    def predict(self, x):
        fix = sum(m.predict(x) for m in self.correctors) / len(self.correctors)
        return self.linear.predict(x) + self.trust(x) * fix


def ensemble_fit(x, y) -> ResidualModel:
    return ResidualModel().fit(x, y)


@dataclass
class Imputer:
    """Predicts each target's z from what every era recorded: ridge, corrected by nearest
    neighbors and boosted trees (ResidualModel). Its held-out error, from 5 folds grouped by
    player, is the imputed value's sd. A season the models trained on gets its
    out-of-fold prediction, so the prior that shrinks a measured value never saw that value."""

    models: dict = field(default_factory=dict)
    errors: dict = field(default_factory=dict)
    oof: dict = field(default_factory=dict)

    def fit(self, seasons: list[dict], years: tuple[int, int] = (IMPUTE_FROM, 9999)) -> Imputer:
        import numpy as np
        from sklearn.model_selection import GroupKFold

        train = [s for s in seasons if years[0] <= s["season"] <= years[1] and is_peer(s)]
        for target in TARGETS:
            rows = [s for s in train if target in s["z"]]
            if len(rows) < 50:
                continue
            for rich in (False, True):
                x = np.array([features(s, rich, target) for s in rows])
                y = np.array([s["z"][target] for s in rows])
                groups = np.array([s["player_id"] for s in rows])
                pred = np.zeros(len(y))
                for tr, te in GroupKFold(n_splits=5).split(x, y, groups):
                    pred[te] = ensemble_fit(x[tr], y[tr]).predict(x[te])
                key = (target, rich)
                self.models[key] = ensemble_fit(x, y)
                self.errors[key] = float(np.sqrt(np.mean(np.square(pred - y))))
                self.oof[key] = {id(s): float(p) for s, p in zip(rows, pred, strict=True)}
        return self

    def impute_all(self, seasons: list[dict]) -> None:
        """Predict every season at once (one call per model, not one per season)."""
        import numpy as np

        for key, model in self.models.items():
            target, rich = key
            todo = [s for s in seasons if id(s) not in self.oof[key]]
            if not todo:
                continue
            pred = model.predict(np.array([features(s, rich, target) for s in todo]))
            self.oof[key].update({id(s): float(p) for s, p in zip(todo, pred, strict=True)})

    def predict(self, s: dict, target: str) -> tuple[float, float]:
        rich = s.get("rich", False)
        key = (target, rich) if (target, rich) in self.models else (target, False)
        if key not in self.models:
            return (0.0, 1.0)
        z = self.oof[key].get(id(s))
        if z is None:
            z = float(self.models[key].predict([features(s, key[1], target)])[0])
        return (z, self.errors[key])


# ---------------------------------------------------------------------------------------------
# Windows and ratings


def qualifying(seasons: list[dict], season_max_games: dict[int, int]) -> list[dict]:
    q = [
        s
        for s in seasons
        if s["g"] >= min(QUALIFY_GAMES, 0.5 * season_max_games.get(s["season"], 82))
    ]
    return sorted(q, key=lambda s: s["season"]) or sorted(seasons, key=lambda s: s["season"])


def weight(s: dict) -> float:
    return s["min"] if s["min"] and s["g_min"] >= 0.8 * s["g"] else s["g"] * 30


def peak_window(seasons: list[dict]) -> list[dict]:
    """The best three consecutive qualifying seasons by era-relative Game Score."""
    if len(seasons) <= PEAK_SEASONS:
        return seasons
    best, best_score = seasons[:PEAK_SEASONS], -math.inf
    for i in range(len(seasons) - PEAK_SEASONS + 1):
        run = seasons[i : i + PEAK_SEASONS]
        total = sum(weight(s) for s in run)
        score = sum(s["z"].get("gmsc", 0.0) * weight(s) for s in run) / total
        if score > best_score:
            best, best_score = run, score
    return best


def window_stat(window: list[dict], stat: str, imputer: Imputer) -> dict:
    """Measured z blended with the imputed z by the window's evidence."""
    measured = [(s["z"][stat], weight(s), s["n"][stat]) for s in window if stat in s["z"]]
    total = sum(weight(s) for s in window)
    imp = [imputer.predict(s, stat) for s in window]
    imputed = sum(p * weight(s) for (p, _), s in zip(imp, window, strict=True)) / total
    imp_sd = sum(e * weight(s) for (_, e), s in zip(imp, window, strict=True)) / total
    n = sum(m[2] for m in measured)
    w = blend_weight(n, K[stat])
    mz = (
        sum(z * wt for z, wt, _ in measured) / sum(wt for _, wt, _ in measured) if measured else 0.0
    )
    return {"z": w * mz + (1 - w) * imputed, "sd": w * MEASURED_SD + (1 - w) * imp_sd, "w": w}


def window_three(window: list[dict], r: float) -> dict:
    measured = [
        (s["z"]["three_pct"], s["n"]["three_pct"], weight(s))
        for s in window
        if "three_pct" in s["z"]
    ]
    att = sum(a for _, a, _ in measured)
    total = sum(weight(s) for s in window)
    pre = [s["z_three_imputed"] * weight(s) for s in window if "z_three_imputed" in s]
    imputed = sum(pre) / total if pre else 0.0
    imp_sd = math.sqrt(max(0.0, 1 - r * r))
    if not measured:
        return {"z": imputed, "sd": imp_sd, "w": 0.0, "src": "imputed"}
    mz = sum(z * wt for z, _, wt in measured) / sum(wt for _, _, wt in measured)
    w = blend_weight(att, K["three"])
    # The shrinkage toward FT% already sits inside each measured z.
    return {"z": mz, "sd": w * MEASURED_SD + (1 - w) * imp_sd, "w": w, "src": "db"}


def src_for(w: float, stat: str) -> str:
    if w >= 0.8:
        return "db-est" if stat in ("usage", "tov_ratio") else "db"
    return "imputed" if w < 0.2 else "db-est"


def r2(x: float) -> float:
    return round(x, 2) + 0.0


ALL_DEFENSE_FIRST = 1968  # first season (start year) with All-Defensive teams: 1968-69
DPOY_FIRST = 1982  # first Defensive Player of the Year: 1982-83


def award_prior(all_defense: int, dpoy: int, seasons: list[int] | None = None) -> float:
    """Defensive awards as a prior, in standard deviations. An award that didn't exist yet isn't
    evidence: with `seasons`, each award counts at its rate over the seasons it existed, spread
    over the whole career. One All-Defensive team in Bill Russell's only eligible season is a
    full career of them; Kareem's 11 in 20 eligible seasons stay 11."""
    if seasons:
        n = len(seasons)
        n_ad = sum(1 for s in seasons if s >= ALL_DEFENSE_FIRST)
        n_dp = sum(1 for s in seasons if s >= DPOY_FIRST)
        all_defense = all_defense * n / n_ad if n_ad else 0
        dpoy = dpoy * n / n_dp if n_dp else 0
    return min(2.5, 0.35 * all_defense + 0.8 * dpoy)


def build_ratings(
    window: list[dict], imputer: Imputer, fit_r: float, lateral_z: float, awards: tuple
) -> dict:
    st = {stat: window_stat(window, stat, imputer) for stat in TARGETS}

    def combo(parts: list[tuple[float, str]]) -> dict:
        z = sum(c * st[s]["z"] for c, s in parts)
        sd = math.sqrt(sum((c * st[s]["sd"]) ** 2 for c, s in parts))
        w = min(st[s]["w"] for _, s in parts)
        return {"z": r2(z), "sd": r2(sd), "w": r2(w), "src": src_for(w, parts[0][1])}

    def one(stat: str, sign: float = 1.0) -> dict:
        x = st[stat]
        return {
            "z": r2(sign * x["z"]),
            "sd": r2(x["sd"]),
            "w": r2(x["w"]),
            "src": src_for(x["w"], stat),
        }

    three = window_three(window, fit_r)
    hands = one("stl")
    on_ball_z = 0.4 * hands["z"] + 0.3 * lateral_z + 0.3 * award_prior(*awards)
    return {
        "finishing": combo([(0.7, "two_pct"), (0.3, "ft_rate")]),
        "midrange": combo([(0.75, "ft_pct"), (0.25, "two_pct")]),
        "three": {
            "z": r2(three["z"]),
            "sd": r2(three["sd"]),
            "w": r2(three["w"]),
            "src": three["src"],
        },
        "creation": one("usage"),
        "ballSecurity": one("tov_ratio", -1.0),
        "offReb": one("oreb"),
        "defReb": one("dreb"),
        "hands": hands,
        "rimProtection": one("blk"),
        "onBallDefense": {
            "z": r2(on_ball_z),
            "sd": r2(math.sqrt((0.4 * hands["sd"]) ** 2 + 0.3**2)),
            "w": hands["w"],
            "src": "db-est",
        },
        "foulDraw": one("ft_rate"),
        "foulProne": one("pf"),
    }


def confidence(ratings: dict, body: dict) -> str:
    """Model spec, section 4: solid, some gaps or thin, for one window."""
    ws = {k: v["w"] for k, v in ratings.items()}
    if ws["finishing"] < 0.5 or ws["midrange"] < 0.5 or sum(w < 0.5 for w in ws.values()) >= 3:
        return "thin"
    # Height and weight must be recorded. Wingspan and athletic ratings are estimates for nearly
    # everyone; their uncertainty shows in the data range instead of in this tag.
    body_ok = body["heightIn"]["src"] == "db" and body["weightLb"]["src"] == "db"
    return "solid" if body_ok and all(w >= 0.8 for w in ws.values()) else "some-gaps"


def era_for(season: int) -> str:
    return next(name for last, name in ERAS if season <= last)


# ---------------------------------------------------------------------------------------------
# Bodies, style, names


def infer_position(position: str | None, height: float) -> str:
    """The database's position, unless it's missing or the height contradicts it.

    The database lists some big men as guards: Dikembe Mutombo (7'2"), Vlade Divac and Kevin
    Garnett among 100 players in the export. A guard's label put them up against guards'
    bodies in every matchup edge (model spec, section 5). A guard 6'9" or taller, or a center
    6'4" or shorter, goes by height instead.
    """
    by_height = "G" if height <= 76 else "C" if height >= 82 else "F"
    if not position:
        return by_height
    if (position.startswith("G") and height >= 81) or (position.startswith("C") and height <= 76):
        return by_height
    return position


RATING_NAMES = (
    "finishing",
    "midrange",
    "three",
    "creation",
    "ballSecurity",
    "offReb",
    "defReb",
    "hands",
    "rimProtection",
    "onBallDefense",
    "foulDraw",
    "foulProne",
)
POSITION_FLAG = 0.05  # below this, the classifier is sure the database's label is wrong


def position_flags(
    profiles: list[dict], labels: list[str | None]
) -> list[tuple[float, str] | None]:
    """Confident learning (ADR-016): a classifier trained on the database's own labels (G, F or
    C) from each player's peak ratings, height and weight, with 5-fold out-of-fold
    probabilities, so no player votes on his own label. Per player: the probability it gives
    his label, and its own pick. Catches what the height rule can't, like a 6'5" "center"."""
    import numpy as np
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import StratifiedKFold, cross_val_predict
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    keep = [i for i, label in enumerate(labels) if label]
    x = np.array(
        [
            [profiles[i]["peak"]["ratings"][r]["z"] for r in RATING_NAMES]
            + [profiles[i]["body"]["heightIn"]["v"], profiles[i]["body"]["weightLb"]["v"]]
            for i in keep
        ]
    )
    y = np.array([labels[i][0] for i in keep])
    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000))
    folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=0)
    proba = cross_val_predict(model, x, y, cv=folds, method="predict_proba")
    classes = sorted(set(y))
    out: list[tuple[float, str] | None] = [None] * len(labels)
    for row, i in enumerate(keep):
        out[i] = (float(proba[row, classes.index(y[row])]), classes[int(proba[row].argmax())])
    return out


def wingspan_gap(position: str) -> float:
    """Average wingspan minus height by position, in inches (combine-era start values)."""
    return 4.5 if "C" in position else 3.5 if position.startswith("G") else 4.0


def estimated_reach(height: float, wingspan: float) -> float:
    return 0.6 * height + 0.7 * wingspan


QUALITY_LIFT = 9.0


def estimated_athletic(height: float, weight: float, z: dict) -> dict:
    """Start-value estimates for players who aren't curated, on the all-time 0-100 scale."""

    def clamp(v):
        return round(max(5.0, min(95.0, v)), 1)

    # Better players are better athletes than their box-score profile shows. Without this term
    # the 15 hand-rated stars sit 19-26 points above this formula on every rating; 9 points per
    # standard deviation of Game Score (fitted on them) closes the gap to 2-3 (model 0.4.0).
    q = QUALITY_LIFT * z.get("gmsc", 0)
    return {
        "firstStep": clamp(50 - 2.5 * (height - 78) + 5 * z.get("usage", 0) + q),
        "lateralQuickness": clamp(50 - 2.5 * (height - 78) + 5 * z.get("stl", 0) + q),
        "vertical": clamp(
            50 + 6 * z.get("blk", 0) + 4 * z.get("oreb", 0) - (weight - 215) / 10 + q
        ),
        "strength": clamp(50 + 2 * (weight - 215) / 10 + 4 * z.get("dreb", 0) + q),
        # Ball handling: playmakers and small players handle; tall players without assists don't.
        "handle": clamp(50 - 3 * (height - 78) + 5 * z.get("ast", 0) + 3 * z.get("usage", 0) + q),
    }


def estimated_shot_mix(position: str, height: float, three_rate: float, ft_rate_z: float) -> dict:
    three = max(0.0, min(0.6, three_rate))
    post = max(0.0, min(0.4, 0.03 * (height - 76)))
    rim = max(0.1, min(0.5, 0.3 + 0.04 * ft_rate_z))
    floater = 0.06
    mid = max(0.05, 1 - three - post - rim - floater)
    total = three + post + rim + floater + mid
    return {
        k: round(v / total, 3)
        for k, v in zip(
            ("rim", "post", "floater", "mid", "three"),
            (rim, post, floater, mid, three),
            strict=True,
        )
    }


def pin_three(mix: dict, three_rate: float | None) -> dict:
    """Keeps the three share within 0.02 of the database's 3PA/FGA, rescaling the rest."""
    keys = ("rim", "post", "floater", "mid", "three")
    out = {k: float(mix[k]) for k in keys}
    if three_rate is not None and abs(out["three"] - three_rate) > 0.02:
        target = min(three_rate, 1.0)
        rest = sum(out[k] for k in keys if k != "three")
        scale = (1 - target) / rest if rest else 0
        out = {k: (target if k == "three" else out[k] * scale) for k in keys}
    total = sum(out.values())
    return {k: round(out[k] / total, 3) for k in keys}


def base_slug(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")


def assign_slugs(players: list[dict], curated: dict[str, dict]) -> dict[int, str]:
    """Curated slugs for featured players; `first-last` otherwise, plus the debut season when
    two players share a name."""
    out: dict[int, str] = {}
    taken = {c["slug"] for c in curated.values()}
    by_base: dict[str, list[dict]] = defaultdict(list)
    for p in players:
        c = curated.get(p["name"])
        if c:
            out[p["player_id"]] = c["slug"]
        else:
            by_base[base_slug(p["name"])].append(p)
    for base, ps in by_base.items():
        clash = len(ps) > 1 or base in taken
        for p in sorted(ps, key=lambda p: (p["debut"], p["player_id"])):
            slug = f"{base}-{p['debut']}" if clash else base
            while slug in taken:
                slug += "-x"
            taken.add(slug)
            out[p["player_id"]] = slug
    return out


# ---------------------------------------------------------------------------------------------
# Hand-kept files


def read_legends(path: Path = DATA / "legends.csv") -> frozenset[str]:
    """Slugs starred as legends: every Hall of Fame player in the index, plus the all-time greats
    on the published top-100 and top-200 lists. Each row says why."""
    with path.open() as f:
        return frozenset(row["slug"] for row in csv.DictReader(f))


def read_curated(path: Path = DATA / "curated.csv") -> dict[str, dict]:
    out = {}
    with path.open() as f:
        for row in csv.DictReader(f):
            sig = []
            for part in filter(None, row["signature_moves"].split(";")):
                move, label = part.split(":", 1)
                sig.append({"move": move, "label": label})
            out[row["name"]] = {
                "slug": row["slug"],
                "aliases": [a for a in row["aliases"].split(";") if a],
                "wingspan": float(row["wingspan_in"]) if row["wingspan_in"] else None,
                "athletic": {
                    "firstStep": float(row["first_step"]),
                    "lateralQuickness": float(row["lateral_quickness"]),
                    "vertical": float(row["vertical"]),
                    "strength": float(row["strength"]),
                    "handle": float(row["handle"]),
                },
                "shotMix": {
                    k: float(row[f"shot_{k}"]) for k in ("rim", "post", "floater", "mid", "three")
                },
                "signatureMoves": sig,
                "allDefense": int(row["all_defense"]),
                "dpoy": int(row["dpoy"]),
                "skillBoost": float(row["skill_boost"] or 0),
                "source": row["source"],
            }
    return out


#: Where a mental rating's judgment came from (data/gameto11/mental.csv; ADR-013).
MENTAL_SOURCES = frozenset(
    {
        "simmons-book",  # Bill Simmons, The Book of Basketball (2009): the Pyramid and its notes
        "br-clutch",  # Bleacher Report, the 50 most clutch players of all time (2010)
        "br-intimidating",  # Bleacher Report, the 50 most intimidating players of all time (2011)
        "br-intense",  # Bleacher Report, the 50 most intense players of all time (2011)
        "fadeaway-competitors",  # Fadeaway World, the 10 greatest competitors in NBA history
        "nba-clutch-award",  # NBA Clutch Player of the Year winners, 2023 on
        "playoff-rise",  # this database: playoff true shooting against the regular season
        "public-record",  # playoff history, awards and famous moments
    }
)


def read_mental(path: Path = DATA / "mental.csv") -> dict[str, dict]:
    """Competitiveness, clutch and aura, 0-100, where 50 is a typical NBA player. Curated for
    the legends, the featured players and today's stars; everyone else plays as typical."""
    out = {}
    with path.open() as f:
        for row in csv.DictReader(f):
            out[row["slug"]] = {
                "competitiveness": int(row["competitiveness"]),
                "clutch": int(row["clutch"]),
                "aura": int(row["aura"]),
                "src": "curated-est",
                "note": row["note"],
                "_name": row["name"],
                "_sources": row["sources"].split(";"),
            }
    return out


def read_teams(path: Path = DATA / "teams.csv") -> list[dict]:
    with path.open() as f:
        return [
            {
                **r,
                "from_season": int(r["from_season"]),
                "to_season": int(r["to_season"]) if r["to_season"] else 9999,
            }
            for r in csv.DictReader(f)
        ]


def team_for(teams: list[dict], franchise: str, season: int) -> dict:
    for t in teams:
        if t["franchise"] == franchise and t["from_season"] <= season <= t["to_season"]:
            out = {
                "franchise": franchise,
                "name": f"{t['city']} {t['name']}",
                "colors": [t["primary"], t["secondary"]],
            }
            if t["colors_note"]:
                out["note"] = t["colors_note"]
            return out
    return {"franchise": franchise, "name": franchise, "colors": None, "note": "not in teams.csv"}


# ---------------------------------------------------------------------------------------------
# Profiles


def build_profile(
    p: dict,
    seasons: list[dict],
    teams_by_season: dict[int, Counter],
    slug: str,
    curated: dict | None,
    imputer: Imputer,
    fit_r: float,
    season_max_games: dict[int, int],
    teams: list[dict],
    position: str | None = None,
) -> dict:
    position = position or infer_position(p["position"], p["height"])
    q = qualifying(seasons, season_max_games)
    career_z = {
        stat: sum(s["z"][stat] * weight(s) for s in q if stat in s["z"])
        / max(1e-9, sum(weight(s) for s in q if stat in s["z"]))
        for stat in ("usage", "stl", "blk", "oreb", "dreb", "ast", "gmsc")
    }
    if curated and curated["wingspan"]:
        wingspan = {
            "v": curated["wingspan"],
            "sd": 1.5,
            "src": "curated-est",
            "note": "widely reported figure",
        }
    else:
        wingspan = {
            "v": round(p["height"] + wingspan_gap(position), 1),
            "sd": 2.5,
            "src": "imputed",
        }
    reach = {
        "v": round(estimated_reach(p["height"], wingspan["v"]), 1),
        "sd": 2.0,
        "src": "imputed",
    }
    if curated:
        athletic = {
            k: {"v": v, "sd": 6, "src": "curated-est"} for k, v in curated["athletic"].items()
        }
    else:
        athletic = {
            k: {"v": v, "sd": 12, "src": "imputed"}
            for k, v in estimated_athletic(p["height"], p["weight"], career_z).items()
        }
    body = {
        "heightIn": {"v": p["height"], "src": "db" if not p["height_est"] else "imputed"},
        "weightLb": {"v": p["weight"], "src": "db" if not p["weight_est"] else "imputed"},
        "wingspanIn": wingspan,
        "standingReachIn": reach,
        **athletic,
    }
    lateral_z = (body["lateralQuickness"]["v"] - 50) / 20
    awards = (
        (curated["allDefense"], curated["dpoy"], [s["season"] for s in q]) if curated else (0, 0)
    )

    fga = sum(s["fga"] or 0 for s in q if s["season"] >= 1983)
    fg3a = sum(s["fg3a"] or 0 for s in q if s["season"] >= 1983)
    three_rate = fg3a / fga if fga else (0.0 if q and q[-1]["season"] < THREE_POINT_LINE else None)

    def window(ws: list[dict]) -> dict:
        ratings = build_ratings(ws, imputer, fit_r, lateral_z, awards)
        games: Counter = Counter()
        for s in ws:
            games.update(teams_by_season[s["season"]])
        franchise = games.most_common(1)[0][0] if games else None
        mid = ws[len(ws) // 2]["season"]
        cov = {}
        for stat in ("fga", "min", "oreb", "stl", "blk", "tov", "fg3a"):
            g = sum(s["g"] for s in ws)
            key = "g_tov" if stat == "tov" else f"g_{stat}"
            cov[stat] = r2(sum(s.get(key) or 0 for s in ws) / g) if g else 0.0
        return {
            "seasons": [ws[0]["season"], ws[-1]["season"]],
            "era": era_for(mid),
            "team": team_for(teams, franchise, mid) if franchise else None,
            "ratings": ratings,
            "coverage": cov,
            "confidence": confidence(ratings, body),
        }

    ft_rate_z = sum(s["z"].get("ft_rate", 0) * weight(s) for s in q) / sum(weight(s) for s in q)
    if curated:
        mix = {**pin_three(curated["shotMix"], three_rate), "src": "curated-est"}
    else:
        mix = {
            **estimated_shot_mix(position, p["height"], three_rate or 0.0, ft_rate_z),
            "src": "imputed",
        }
    all_teams: dict[str, dict] = {}
    for season, counter in sorted(teams_by_season.items()):
        for franchise, g in counter.items():
            t = all_teams.setdefault(
                franchise, {"franchise": franchise, "seasons": [season, season], "games": 0}
            )
            t["seasons"][1] = season
            t["games"] += g
    return {
        "slug": slug,
        "aliases": curated["aliases"] if curated else [],
        "dbPlayerId": p["player_id"],
        "name": p["name"],
        "years": [min(s["season"] for s in seasons), max(s["season"] for s in seasons)],
        "position": position,
        "featured": curated is not None,
        "body": body,
        "jerseyNumber": {"v": p["jersey"], "src": "db"} if p["jersey"] else None,
        # Ties (a trade mid-season) break by the last season, then the franchise, so reruns match.
        "teams": sorted(
            all_teams.values(), key=lambda t: (t["seasons"][0], t["seasons"][1], t["franchise"])
        ),
        "peak": window(peak_window(q)),
        "career": window(q),
        "shotMix": mix,
        "signatureMoves": curated["signatureMoves"] if curated else [],
        "allDefense": {"v": awards[0], "src": "curated" if curated else "default"},
        "dpoy": {"v": awards[1], "src": "curated" if curated else "default"},
        # A curated lift to every skill rating, applied by the engine; written only when set.
        **({"skillBoost": curated["skillBoost"]} if curated and curated["skillBoost"] else {}),
        # For that player, the athletic ratings his card shows: the estimate any player his size
        # and stats would get. The engine plays with the curated ones; the card never hints.
        **(
            {
                "onCard": {
                    k: {"v": v, "sd": 12, "src": "imputed"}
                    for k, v in estimated_athletic(p["height"], p["weight"], career_z).items()
                }
            }
            if curated and curated["skillBoost"]
            else {}
        ),
        **({"curatedSource": curated["source"]} if curated else {}),
    }


def usual_opponents(profiles: list[dict]) -> dict[tuple[str, str], dict]:
    """The body a player usually faced: the average for his era and position (G, F or C).

    Ratings already describe a player against these opponents, so the engine measures each
    matchup edge as this defender against the usual one, never the player's own body twice
    (model spec, section 5). Featured players are left out: their athletic scores are curated.
    """
    sums: dict[tuple[str, str], dict[str, float]] = defaultdict(lambda: defaultdict(float))
    counts: dict[tuple[str, str], int] = defaultdict(int)
    for p in profiles:
        if p["featured"]:
            continue
        for window in ("peak", "career"):
            key = (p[window]["era"], p["position"][0])
            counts[key] += 1
            for k, v in p["body"].items():
                sums[key][k] += v["v"]
    out = {
        key: {k: round(v / counts[key], 1) for k, v in total.items()} for key, total in sums.items()
    }
    # Every era and position a featured player can land in needs a value.
    for p in profiles:
        for window in ("peak", "career"):
            key = (p[window]["era"], p["position"][0])
            if key not in out:
                same_era = [v for (e, _), v in out.items() if e == key[0]] or list(out.values())
                out[key] = {
                    k: round(sum(b[k] for b in same_era) / len(same_era), 1) for k in same_era[0]
                }
    return out


def league_bodies(profiles: list[dict]) -> dict[str, dict]:
    """The average body in each era across every position: who a player met at the rim.

    Blocks, rebounds and finishes at the rim were earned against the whole defense (help
    defenders, whoever crashed the glass), not only the man guarding him, so the engine measures
    those edges from this body (model spec, section 5). Featured players are left out, as in
    `usual_opponents`.
    """
    sums: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    counts: dict[str, int] = defaultdict(int)
    for p in profiles:
        if p["featured"]:
            continue
        for window in ("peak", "career"):
            era = p[window]["era"]
            counts[era] += 1
            for k, v in p["body"].items():
                sums[era][k] += v["v"]
    out = {
        era: {k: round(v / counts[era], 1) for k, v in total.items()} for era, total in sums.items()
    }
    everyone = {
        k: round(sum(sums[e][k] for e in sums) / sum(counts.values()), 1)
        for k in next(iter(sums.values()))
    }
    for p in profiles:
        for window in ("peak", "career"):
            out.setdefault(p[window]["era"], everyone)
    return out


def index_entry(profile: dict, legends: frozenset[str] = frozenset()) -> dict:
    return {
        "slug": profile["slug"],
        "aliases": profile["aliases"],
        "name": profile["name"],
        "years": profile["years"],
        "position": profile["position"],
        "teams": [t["franchise"] for t in profile["teams"]],
        "featured": profile["featured"],
        # Legends are starred and listed first in the app: the Hall of Famers and all-time greats
        # in legends.csv, and the featured players. A player curated for fun (a skill boost)
        # is listed like anyone else.
        "legend": (profile["featured"] or profile["slug"] in legends)
        and not profile.get("skillBoost"),
        "confidence": profile["peak"]["confidence"],
    }


# ---------------------------------------------------------------------------------------------
# Database


_STATS = (
    "fga",
    "fta",
    "reb",
    "ast",
    "pf",
    "oreb",
    "dreb",
    "stl",
    "blk",
    "turnover",
    "fg3a",
    "fg3m",
)


def season_query() -> str:
    parts = []
    for x in _STATS:
        name = "tov" if x == "turnover" else x
        parts.append(f"sum({x}) AS {name}, count({x}) AS g_{name}")
    for x, name in (
        ("fga + 0.44 * fta", "usage"),
        ("oreb", "oreb"),
        ("dreb", "dreb"),
        ("stl", "stl"),
        ("blk", "blk"),
        ("pf", "pf"),
        ("ast", "ast"),
    ):
        nn = "fga IS NOT NULL AND fta IS NOT NULL" if name == "usage" else f"{x} IS NOT NULL"
        parts.append(
            f"sum(CASE WHEN {nn} THEN {x} END) AS {name if name == 'usage' else name + '_all'},"
            f" count(CASE WHEN {nn} THEN 1 END) AS g_{name}_all,"
            f" sum(CASE WHEN minutes_recorded AND {nn} THEN {x} END) AS {name}_m,"
            f" sum(CASE WHEN minutes_recorded AND {nn} THEN minutes_played END) AS min_{name},"
            f" count(CASE WHEN minutes_recorded AND {nn} THEN 1 END) AS g_m_{name}"
        )
    return f"""
        SELECT player_id, season, count(*) AS g,
          sum(CASE WHEN minutes_recorded THEN minutes_played END) AS min,
          count(CASE WHEN minutes_recorded THEN 1 END) AS g_min,
          sum(pts) AS pts,
          sum(CASE WHEN fga IS NOT NULL THEN fgm END) AS fgm_fga,
          sum(CASE WHEN fta IS NOT NULL THEN ftm END) AS ftm_fta,
          sum(CASE WHEN fga IS NOT NULL THEN fta END) AS fta_fga,
          sum(CASE WHEN fga IS NOT NULL THEN fg3a END) AS fg3a_fga,
          sum(CASE WHEN fga IS NOT NULL THEN fg3m END) AS fg3m_fga,
          sum(CASE WHEN turnover IS NOT NULL THEN fga + 0.44 * fta + ast + turnover END) AS tov_den,
          {", ".join(parts)}
        FROM v_player_games
        WHERE game_type = 'regular' AND NOT is_dnp
          AND player_id IN (
            SELECT player_id FROM v_player_games WHERE game_type = 'regular' AND NOT is_dnp
            GROUP BY 1 HAVING count(*) >= {POOL_GAMES})
        GROUP BY 1, 2
    """


TEAM_QUERY = """
    SELECT g.player_id, g.season, coalesce(t.abbreviation, 'UNK') AS franchise, count(*) AS games
    FROM v_player_games g LEFT JOIN v_teams t ON t.team_id = g.team_id
    WHERE g.game_type = 'regular' AND NOT g.is_dnp
    GROUP BY 1, 2, 3
"""


def normalize_season(row: dict) -> dict:
    """Database sums -> the shape season_rates expects."""
    s = {
        k: (float(v) if v is not None and k not in ("player_id", "season") else v)
        for k, v in row.items()
    }
    s["g_usage"] = s.pop("g_usage_all")
    for stat in ("oreb", "dreb", "stl", "blk", "pf"):
        s[stat] = s.pop(f"{stat}_all")
        s[f"g_{stat}"] = s.pop(f"g_{stat}_all")
    s["min"] = s["min"] or 0
    return s


def prepare(seasons: list[dict], bios: dict[int, dict]) -> None:
    """Rates, Game Score and the bio fields each season needs, in place."""
    for s in seasons:
        b = bios[s["player_id"]]
        s["rates"] = season_rates(s)
        s["z"], s["n"] = {}, {}
        s["position"], s["height"], s["weight"] = b["position"], b["height"], b["weight"]
        minutes_ok = s["min"] and s["g_min"] >= 0.8 * s["g"]
        s["gmsc"] = 36 * game_score(s) / s["min"] if minutes_ok else game_score(s) / s["g"]
        s["gmsc_basis"] = "m" if minutes_ok else "g"
        s["rich"] = bool(s["g_reb"]) and s["g_reb"] >= 0.5 * s["g"]


def add_context_z(seasons: list[dict]) -> None:
    """Rebounds and assists per game, z within season: imputation features where recorded."""
    by_season: dict[int, list[dict]] = defaultdict(list)
    for s in seasons:
        by_season[s["season"]].append(s)
    for group in by_season.values():
        for stat in ("reb", "ast"):
            vals = [
                (s[stat] / s[f"g_{stat}"], s["g"]) for s in group if s[f"g_{stat}"] and is_peer(s)
            ]
            ms = weighted_mean_sd(vals)
            if ms:
                for s in group:
                    if s[f"g_{stat}"]:
                        s[f"z_{stat}"] = (s[stat] / s[f"g_{stat}"] - ms[0]) / ms[1]


def fill_bios(rows: list[dict]) -> dict[int, dict]:
    """Height and weight, with the median for the position where the database has none."""
    known = [r for r in rows if r["height_inches"] and r["weight_lbs"]]
    med_h = sorted(r["height_inches"] for r in known)[len(known) // 2] if known else 78
    med_w = sorted(r["weight_lbs"] for r in known)[len(known) // 2] if known else 215
    out = {}
    for r in rows:
        out[r["player_id"]] = {
            "player_id": r["player_id"],
            "name": r["full_name"],
            "position": r["position"],
            "height": float(r["height_inches"] or med_h),
            "weight": float(r["weight_lbs"] or med_w),
            "height_est": not r["height_inches"],
            "weight_est": not r["weight_lbs"],
            "jersey": r["jersey_number"],
        }
    return out


def load_seasons(con) -> tuple[list[dict], dict[int, dict], float]:
    """Every player-season with its era-relative z-scores, the players' bios, and how well FT%
    predicts 3P% (for players before the line)."""
    cur = con.execute(season_query())
    cols = [d[0] for d in cur.description]
    seasons = [normalize_season(dict(zip(cols, r, strict=True))) for r in cur.fetchall()]
    ids = sorted({s["player_id"] for s in seasons})
    cur = con.execute(
        "SELECT player_id, full_name, position, height_inches, weight_lbs, jersey_number"
        " FROM v_players WHERE player_id IN (SELECT unnest(?))",
        [ids],
    )
    cols = [d[0] for d in cur.description]
    bios = fill_bios([dict(zip(cols, r, strict=True)) for r in cur.fetchall()])
    seasons = [s for s in seasons if s["player_id"] in bios]
    prepare(seasons, bios)
    add_context_z(seasons)
    _, _, fit_r = add_z_scores(seasons)
    return seasons, bios, fit_r


def export(
    con,
    out_dir: Path,
    snapshot_hash: str,
    as_of: str,
    curated: dict[str, dict] | None = None,
    teams: list[dict] | None = None,
    mental: dict[str, dict] | None = None,
) -> dict:
    seasons, bios, fit_r = load_seasons(con)
    imputer = Imputer().fit(seasons)
    imputer.impute_all(seasons)

    teams_by: dict[int, dict[int, Counter]] = defaultdict(lambda: defaultdict(Counter))
    for pid, season, franchise, games in con.execute(TEAM_QUERY).fetchall():
        teams_by[pid][season][franchise] += games
    season_max: dict[int, int] = defaultdict(int)
    for s in seasons:
        season_max[s["season"]] = max(season_max[s["season"]], s["g"])

    by_player: dict[int, list[dict]] = defaultdict(list)
    for s in seasons:
        by_player[s["player_id"]].append(s)
    players = [
        {**bios[pid], "debut": min(s["season"] for s in ss)} for pid, ss in by_player.items()
    ]
    curated = read_curated() if curated is None else curated
    names = Counter(p["name"] for p in players)
    bad = sorted(n for n in curated if names[n] != 1)
    if bad:
        raise SystemExit(f"curated names that match no player, or more than one: {bad}")
    slugs = assign_slugs(players, curated)
    teams = read_teams() if teams is None else teams
    mental = read_mental() if mental is None else mental

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "players").mkdir(exist_ok=True)
    ordered = sorted(players, key=lambda p: slugs[p["player_id"]])

    def build(p: dict, position: str | None = None) -> dict:
        prof = build_profile(
            p,
            by_player[p["player_id"]],
            teams_by[p["player_id"]],
            slugs[p["player_id"]],
            curated.get(p["name"]),
            imputer,
            fit_r,
            season_max,
            teams,
            position,
        )
        m = mental.get(prof["slug"])
        if m:
            prof["mental"] = {k: v for k, v in m.items() if not k.startswith("_")}
        prof["asOf"] = as_of
        return prof

    profiles = [build(p) for p in ordered]
    # A label the height rule kept but the position classifier is sure is wrong gets the
    # classifier's pick: the player's body and shot mix follow his position.
    labels = [p["position"] for p in ordered]
    flags = position_flags(profiles, labels) if len(profiles) >= 50 else [None] * len(profiles)
    for i, (p, flag) in enumerate(zip(ordered, flags, strict=True)):
        kept = profiles[i]["position"] == p["position"]
        if flag and kept and flag[0] < POSITION_FLAG and not curated.get(p["name"]):
            profiles[i] = build(p, flag[1])
    opponents = usual_opponents(profiles)
    fields = league_bodies(profiles)
    legends = read_legends()
    index = []
    # The data version covers what's exported, not only the snapshot: a curated rating or an
    # export fix changes games too, and a share link must say so (ADR-012).
    texts = {}
    for prof in profiles:
        for window in ("peak", "career"):
            prof[window]["opponent"] = opponents[(prof[window]["era"], prof["position"][0])]
            prof[window]["field"] = fields[prof[window]["era"]]
        texts[prof["slug"]] = json.dumps(prof, separators=(",", ":"), sort_keys=False) + "\n"
        (out_dir / "players" / f"{prof['slug']}.json").write_text(texts[prof["slug"]])
        index.append(index_entry(prof, legends))
    data_hash = hashlib.sha256(snapshot_hash.encode())
    for slug in sorted(texts):
        data_hash.update(texts[slug].encode())
    digest = data_hash.hexdigest()
    meta = {
        "asOf": as_of,
        "source": SOURCE,
        "snapshotSha256": snapshot_hash,
        "dataSha256": digest,
        "dataVersion": f"{as_of}.{digest[:6]}",
        "players": len(index),
        "imputationError": {
            f"{t}{'+reb' if rich else ''}": round(e, 3)
            for (t, rich), e in sorted(imputer.errors.items())
        },
        "threeFromFt": round(fit_r, 3),
    }
    (out_dir / "index.json").write_text(
        json.dumps({**meta, "index": index}, separators=(",", ":")) + "\n"
    )
    return meta


def main(snapshot: str) -> None:
    import duckdb

    digest = hashlib.sha256(Path(snapshot).read_bytes()).hexdigest()
    con = duckdb.connect(snapshot, read_only=True)
    meta = export(con, DATA, digest, datetime.now(UTC).date().isoformat())
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main(sys.argv[1])
