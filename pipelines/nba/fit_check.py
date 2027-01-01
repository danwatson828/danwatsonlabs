"""Does roster fit forecast team results beyond talent?

Each season's rosters are described using only earlier seasons: the eight best players by a
3-2-1 weighted Game Score, and what those eight do per 36 minutes. Models are fitted on earlier
seasons and scored on the next one (walk-forward), against net rating.

Run: cd pipelines && uv run python -m nba.fit_check
"""

import json
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[2] / "data" / "nba"
OUT = DATA / "fit_check.json"
TOP = 8
FIRST_TEST = 2012
SKILLS = ["fg3m", "ast", "oreb", "dreb", "blk", "stl", "tov", "use", "eff"]
RIDGE = 10.0


def game_score(s: dict) -> float:
    """Hollinger's Game Score, season total."""
    return (
        s["pts"]
        + 0.4 * s["fgm"]
        - 0.7 * s["fga"]
        - 0.4 * (s["fta"] - s["ftm"])
        + 0.7 * s["oreb"]
        + 0.3 * s["dreb"]
        + s["stl"]
        + 0.7 * s["ast"]
        + 0.7 * s["blk"]
        - 0.4 * s["pf"]
        - s["tov"]
    )


def before(player: dict, season: int) -> dict | None:
    """A player's 3-2-1 line from the three seasons before `season`."""
    total: dict[str, float] = {}
    for s in player["seasons"]:
        w = {1: 3, 2: 2, 3: 1}.get(season - s["season"])
        if not w or s["gp"] == 0:
            continue
        for k in ("min", "gp", "pts", "fga", "fta", "fg3m", "ast", "oreb", "dreb", "blk", "stl"):
            total[k] = total.get(k, 0) + w * s[k]
        total["tov"] = total.get("tov", 0) + w * s["tov"]
        total["gs"] = total.get("gs", 0) + w * game_score(s)
    if total.get("min", 0) < 300:
        return None
    shots = total["fga"] + 0.44 * total["fta"]
    per36 = 36 / total["min"]
    return {
        "gs": total["gs"] / total["gp"],
        "mpg": total["min"] / total["gp"],
        **{k: total[k] * per36 for k in ("fg3m", "ast", "oreb", "dreb", "blk", "stl", "tov")},
        "use": (shots + total["tov"]) * per36,
        "eff": total["pts"] / (2 * shots) if shots else 0.5,
    }


def rows() -> list[dict]:
    players = json.loads((DATA / "player_seasons.json").read_text())["players"]
    teams = json.loads((DATA / "team_seasons.json").read_text())["teams"]
    net = {(t["season"], t["abbreviation"]): t["netRating"] for t in teams}
    rosters: dict[tuple[int, str], list[dict]] = {}
    for p in players:
        for s in p["seasons"]:
            key = (s["season"], s["team"])
            if key in net and (line := before(p, s["season"])):
                rosters.setdefault(key, []).append({**line, "pos": p["position"] or ""})
    out = []
    for (season, team), roster in rosters.items():
        best = sorted(roster, key=lambda r: -r["gs"])[:TOP]
        if len(best) < TOP:
            continue
        mpg = np.array([r["mpg"] for r in best])
        out.append(
            {
                "season": season,
                "team": team,
                "net": net[season, team],
                "talent": sum(r["gs"] for r in best),
                "last": net.get((season - 1, team), 0.0),
                **{k: float(np.average([r[k] for r in best], weights=mpg)) for k in SKILLS},
            }
        )
    for season in {r["season"] for r in out}:
        year = [r for r in out if r["season"] == season]
        for k in ["talent", *SKILLS]:
            xs = np.array([r[k] for r in year])
            for r in year:
                r[k] = float((r[k] - xs.mean()) / xs.std())
    for r in out:
        good = [r[k] * (-1 if k == "tov" else 1) for k in SKILLS if k != "use"]
        r["weakest"] = min(good)
        r["holes"] = float(sum(min(g, 0) ** 2 for g in good))
        r["talent2"] = r["talent"] ** 2
        r["crowded"] = max(r["use"], 0) ** 2
        r["shoot_x_use"] = r["fg3m"] * r["use"]
    return out


def score(data: list[dict], features: list[str]) -> dict[int, np.ndarray]:
    misses = {}
    for season in range(FIRST_TEST, max(r["season"] for r in data) + 1):
        train = [r for r in data if r["season"] < season]
        test = [r for r in data if r["season"] == season]
        x = np.array([[r[f] for f in features] for r in train])
        y = np.array([r["net"] for r in train])
        mu, sd = x.mean(0), x.std(0)
        z = (x - mu) / sd
        beta = np.linalg.solve(z.T @ z + RIDGE * np.eye(len(features)), z.T @ (y - y.mean()))
        zt = (np.array([[r[f] for f in features] for r in test]) - mu) / sd
        misses[season] = np.abs(np.array([r["net"] for r in test]) - (y.mean() + zt @ beta))
    return misses


def main() -> None:
    data = rows()
    base = ["talent", "last"]
    models = {
        "Talent and last season": base,
        "Plus each skill": [*base, *SKILLS],
        "Plus balance (weakest skill, holes)": [*base, "weakest", "holes"],
        "Plus holes only": [*base, "holes"],
        "Plus talent squared (a control)": [*base, "talent2"],
        "Plus balance and talent squared": [*base, "talent2", "weakest", "holes"],
        "Plus usage overlap": [*base, "use", "crowded", "shoot_x_use"],
    }
    scores = {name: score(data, f) for name, f in models.items()}
    ref = scores["Talent and last season"]
    rng = np.random.default_rng(2026)
    out = []
    for name, misses in scores.items():
        gap = np.array([misses[s].mean() - ref[s].mean() for s in ref])
        draws = rng.choice(gap, (10_000, len(gap))).mean(1)
        out.append(
            {
                "model": name,
                "miss": round(float(np.concatenate(list(misses.values())).mean()), 3),
                "gap": round(float(gap.mean()), 3),
                "low": round(float(np.quantile(draws, 0.025)), 3),
                "high": round(float(np.quantile(draws, 0.975)), 3),
                "seasonsBetter": int((gap < 0).sum()),
                "seasons": len(gap),
            }
        )
    tested = sum(len(m) for m in ref.values())
    OUT.write_text(json.dumps({"teamSeasons": tested, "models": out}, indent=2) + "\n")
    for r in out:
        print(r)
    print(tested, "team-seasons")


if __name__ == "__main__":
    main()
