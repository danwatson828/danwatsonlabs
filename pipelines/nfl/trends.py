"""Team grades by season, and how the whole league's decisions changed.

    uv run python -m nfl.trends    # under a minute, from the committed files alone

Rerun it after `nfl.coaches grade` and `nfl.games export`. It reads their files in
`data/nfl/gamecall` and writes `data/nfl/gamecall/trends.json` and `docs/evals/nfl-trends.json`.

**Teams.** A team's season is the sum of its coaches' seasons, so the two always agree. A coach's
season is stored after shrinking, so the shrinking is undone, the parts are added, and the sum is
shrunk again by the same rule (`nfl.coaches.scoring`). The score is centred on each season's league.
That makes it blind to the league getting better, so the league trend uses counts and costs instead.
"""

import gzip
import json
from collections import defaultdict
from itertools import groupby, pairwise

import numpy as np

from nfl.coaches import scoring
from nfl.coaches.report import EVAL as GRADES
from nfl.coaches.report import OUT as COACHES
from nfl.coaches.report import POINTS, write
from nfl.coaches.states import FITTED_THROUGH, LAST_SEASON
from nfl.games.export import LABELS, TRY
from nfl.games.export import OUT as GAMES

OUT = COACHES.parent / "trends.json"
EVAL = GRADES.with_name("nfl-trends.json")
Z = 1.6449  # half of a 90% range, in standard deviations
# Added up across a team's coaches.
SUMS = [
    "n", "tries", "luck", "clear", "clear_right", "clear_go", "clear_go_right", "wins", "losses",
    "draws", "fourths", "went", "went_usual",
]  # fmt: skip
DISTANCES = {"1 yard": (1, 1), "2 or 3 yards": (2, 3), "4 to 6 yards": (4, 6), "7 or more": (7, 99)}
RESAMPLES = 1000


def read(name: str):
    return json.loads((COACHES / name).read_text())


# --- Teams ---------------------------------------------------------------------------------------


def unshrunk(s: dict, spread: scoring.Spread) -> dict:
    """A coach's season before shrinking, in points, with how far the refits of the models move it:
    the middle of that movement and its spread."""
    weight = float(spread.weight(s["fourths"]))
    doubt = POINTS * s["fourths"] * float(spread.doubt(s["fourths"]))
    half = (s["high"] - s["low"]) / 2 / Z
    return {
        "raw": s["fourth"] / weight if weight else 0.0,
        "shift": ((s["high"] + s["low"]) / 2 - s["score"]) / weight if weight else 0.0,
        "moves": max(half**2 - doubt**2, 0) ** 0.5 / weight if weight else 0.0,
    }


def together(seasons: list[dict], spread: scoring.Spread, rate: bool = False) -> dict:
    """Several coach's seasons as one record. `rate` puts the score per 160 decisions, as careers
    are shown. The refits are taken to move each season
    on its own: that gives ranges as wide as the published careers' (`career_gap` checks it)."""
    parts = [unshrunk(s, spread) for s in seasons]
    out = {k: sum(s[k] for s in seasons) for k in SUMS}
    n = out["fourths"]
    weight, doubt = float(spread.weight(n)), POINTS * n * float(spread.doubt(n))
    scale = scoring.SEASON / out["n"] if rate else 1
    fourth = weight * sum(p["raw"] for p in parts)
    score = fourth + out["tries"]
    middle = score + weight * sum(p["shift"] for p in parts)
    half = Z * (doubt**2 + weight**2 * sum(p["moves"] ** 2 for p in parts)) ** 0.5
    if len(seasons) == 1:  # as published, with nothing lost to rounding
        only = seasons[0]
        score, low, high = only["score"], only["low"], only["high"]
    else:
        low, high = middle - half, middle + half
    each = lambda key, end: sum(s[end] - s[key] for s in seasons)  # noqa: E731
    return out | {
        "score": score * scale, "low": low * scale, "high": high * scale,
        "raw": sum(p["raw"] for p in parts) / n if n else 0.0,
        "luck_low": out["luck"] + each("luck", "luck_low"),
        "luck_high": out["luck"] + each("luck", "luck_high"),
        "luck_chance": sum(s["luck_chance"] ** 2 for s in seasons) ** 0.5,
    }  # fmt: skip


def team_seasons(coached: list[dict], spread: scoring.Spread) -> dict[tuple, dict]:
    by = defaultdict(list)
    for s in coached:
        by[s["team"], s["season"]].append(s)
    return {
        key: together(some, spread)
        | {"coaches": [{"id": s["id"], "coach": s["coach"], "n": s["n"]}
                       for s in sorted(some, key=lambda s: -s["n"])]}
        for key, some in sorted(by.items())
    }  # fmt: skip


def repeat(teams: dict[tuple, dict]) -> dict:
    """Does a team's season say anything about its next? The rule is the coaches' one. Tested on
    fourth downs: tries add almost nothing to a score, and their unshrunk part isn't stored."""
    pairs = [
        (team, now, teams[team, season + 1])
        for (team, season), now in teams.items()
        if (team, season + 1) in teams
    ]
    pairs = [p for p in pairs if min(p[1]["fourths"], p[2]["fourths"]) >= 50]
    main = lambda t: t["coaches"][0]["id"]  # noqa: E731
    kept = [main(a) == main(b) for _, a, b in pairs]

    def test(rows, key) -> dict:
        first, second = (np.array([key(p[i]) for p in rows]) for i in (1, 2))
        r = scoring.repeats(first, second, np.array([p[0] for p in rows]))
        return {**vars(r), "passes": r.passes}

    raw = lambda t: t["raw"]  # noqa: E731
    return {
        "decisions": test(pairs, raw),
        "same_coach": test([p for p, k in zip(pairs, kept, strict=True) if k], raw),
        "new_coach": test([p for p, k in zip(pairs, kept, strict=True) if not k], raw),
        "luck": test(pairs, lambda t: t["luck"] / t["n"]),
    }


def with_ranks(teams: dict[tuple, dict]) -> None:
    """Each season's teams in order, with the 90% range of every place."""
    rng = np.random.default_rng(3)
    for season in sorted({s for _, s in teams}):
        some = [t for (_, s), t in teams.items() if s == season]
        middle = np.array([(t["high"] + t["low"]) / 2 for t in some])
        spread = np.array([(t["high"] - t["low"]) / 2 / Z for t in some])
        first, last = scoring.ends(
            scoring.ranks(middle + spread * rng.normal(size=(4000, len(some))))
        )
        place = scoring.ranks(np.array([t["score"] for t in some]))
        for t, r, a, b in zip(some, place, first, last, strict=True):
            t |= {"rank": int(r), "rank_low": int(np.floor(a)), "rank_high": int(np.ceil(b))}


def stretches(coached: list[dict], spread: scoring.Spread) -> dict[str, list[dict]]:
    """Who coached each team, newest first: a run of seasons in a row is one stretch."""
    out = defaultdict(list)
    key = lambda s: (s["team"], s["id"])  # noqa: E731
    for (team, _), some in groupby(sorted(coached, key=lambda s: (*key(s), s["season"])), key):
        runs: list[list[dict]] = []
        for s in some:
            if runs and runs[-1][-1]["season"] == s["season"] - 1:
                runs[-1].append(s)
            else:
                runs.append([s])
        for run in runs:
            out[team].append(
                {"id": run[0]["id"], "coach": run[0]["coach"],
                 "years": [run[0]["season"], run[-1]["season"]]} | together(run, spread, rate=True)
            )  # fmt: skip
    for some in out.values():
        some.sort(key=lambda s: (s["years"][1], s["years"][0]), reverse=True)
    return out


# --- The league ----------------------------------------------------------------------------------


def games(season: int) -> list[dict]:
    """One season's decisions, counted by game."""
    body = json.loads(gzip.decompress((GAMES / f"{season}.json.gz").read_bytes()))
    out = []
    for g in body["games"]:
        c: dict = defaultdict(float)
        sides = set()
        for at, (options, chosen, label, cost, *_) in g["decisions"].items():
            play = g["plays"][int(at)]
            c["n"] += 1
            sides.add(play[2])
            c["gave_up"] += cost / 10
            fourth, clear = play[5] != TRY, LABELS[label] == "clear"
            c["fourths"] += fourth
            c["went"] += fourth and chosen == 0
            if not clear:
                continue
            best = max((v, -i) for i, v in enumerate(options) if v is not None)
            right = -best[1] == chosen
            c["clear"] += 1
            c["clear_right"] += right
            c["gave_up_clear"] += cost / 10
            if fourth and best[1] == 0:
                c["clear_go"] += 1
                c["clear_go_right"] += right
                far = next(k for k, (a, b) in DISTANCES.items() if a <= play[6] <= b)
                c[far] += 1
                c[f"{far} went"] += right
        out.append(c | {"sides": len(sides)})
    return out


def rate(rows: list[dict], top: str, bottom: str, times: int = 100) -> list[float]:
    """A ratio over a season's games, with a 90% range from resampling the games."""
    a, b = (np.array([r.get(k, 0) for r in rows], float) for k in (top, bottom))
    picks = np.random.default_rng(4).integers(0, len(rows), (RESAMPLES, len(rows)))
    low, high = scoring.ends(a[picks].sum(1) / b[picks].sum(1))
    return [round(times * float(x), 2) for x in (a.sum() / b.sum(), low, high)]


def league_season(season: int, rows: list[dict]) -> dict:
    counts = ("n", "fourths", "went", "clear", "clear_right", "clear_go", "clear_go_right")
    return {
        "season": season,
        **{k: int(sum(r.get(k, 0) for r in rows)) for k in counts},
        "go": rate(rows, "clear_go_right", "clear_go"),
        "right": rate(rows, "clear_right", "clear"),
        "gave_up": rate(rows, "gave_up", "sides", 1),
        "gave_up_clear": rate(rows, "gave_up_clear", "sides", 1),
    }


def by_distance(seasons: dict[int, list[dict]]) -> list[dict]:
    """Going when the model clearly said go, by yards needed, in the first and last five seasons."""
    years = sorted(seasons)
    spans = [years[:5], years[-5:]]
    return [
        {"distance": far,
         "spans": [
             {"years": [s[0], s[-1]], "n": int(sum(g.get(far, 0) for y in s for g in seasons[y])),
              "went": rate([g for y in s for g in seasons[y]], f"{far} went", far)}
             for s in spans
         ]}
        for far in DISTANCES
    ]  # fmt: skip


def same_mix(seasons: dict[int, list[dict]]) -> dict[int, float]:
    """The share that went if every season had the same mix of distances. Shows whether the trend
    is about coaches or about the spots they faced."""
    total = lambda rows, k: sum(r.get(k, 0) for r in rows)  # noqa: E731
    everyone = [g for rows in seasons.values() for g in rows]
    mix = {k: total(everyone, k) / total(everyone, "clear_go") for k in DISTANCES}
    return {
        y: round(sum(100 * mix[k] * total(rows, f"{k} went") / total(rows, k) for k in mix), 1)
        for y, rows in seasons.items()
    }


# --- Everything ----------------------------------------------------------------------------------


def reconcile(board: dict, teams: dict, league: list[dict]) -> dict:
    """Stops if anything here disagrees with the coach files."""
    counts = ("n", "clear", "clear_right", "clear_go", "clear_go_right", "fourths", "went")
    worst = {}
    for t in board["teams"]:
        mine = [s for (team, _), s in teams.items() if team == t["team"]]
        for k in counts:
            if sum(s[k] for s in mine) != t[k]:
                raise ValueError(f"{t['team']} {k} doesn't match the coach files")
        worst["luck"] = max(worst.get("luck", 0), abs(sum(s["luck"] for s in mine) - t["luck"]))
    for mine, theirs in zip(league, board["league"], strict=True):
        for k in counts:
            if mine[k] != theirs[k]:
                raise ValueError(f"{mine['season']} {k}: {mine[k]} here, {theirs[k]} there")
        gap = abs(mine["gave_up"][0] - theirs["gave_up"])
        worst["gave_up"] = max(worst.get("gave_up", 0), gap)
    if worst["luck"] > 0.5 or worst["gave_up"] > 0.03:
        raise ValueError(f"totals are off by more than rounding: {worst}")
    return worst


def career_gap(board: dict, coached: list[dict], spread: scoring.Spread) -> dict:
    """How well adding seasons up gives back the careers and team records already published, which
    were worked out from the decisions themselves."""
    out = {}
    for name, key in (("careers", "id"), ("teams", "team")):
        score, width = [], []
        for theirs in board[name]:
            if theirs["n"] < scoring.RANKED_FROM:
                continue
            mine = together([s for s in coached if s[key] == theirs[key]], spread, rate=True)
            score.append(abs(mine["score"] - theirs["score"]))
            width.append((mine["high"] - mine["low"]) / (theirs["high"] - theirs["low"]))
        out[name] = {"worst_score_gap": max(score), "range_width_ratio": [
            float(x) for x in np.quantile(width, [0, 0.5, 1])]}  # fmt: skip
    return out


KEEP = [
    "n", "score", "low", "high", "rank", "rank_low", "rank_high", "clear", "clear_right",
    "clear_go", "clear_go_right", "luck", "luck_low", "luck_high", "luck_chance", "wins", "losses",
    "draws", "fourths", "went", "went_usual",
]  # fmt: skip


def short(r: dict, names: list[str]) -> dict:
    return {k: round(r[k], 2) if isinstance(r[k], float) else r[k] for k in names if k in r}


def build() -> tuple[dict, dict]:
    """The app's file, and the checks."""
    board, coached = read("all.json"), read("all-seasons.json")
    if board["through"] != LAST_SEASON or max(s["season"] for s in coached) > LAST_SEASON:
        raise ValueError("the coach files are from another week, or a sealed season")
    spreads = json.loads(GRADES.read_text())["spreads"]
    spread = scoring.Spread(**spreads["fourth_down"])

    teams = team_seasons(coached, spread)
    study = LAST_SEASON == FITTED_THROUGH
    tests = repeat(teams) if study else json.loads(EVAL.read_text())["repeats"]
    if tests["decisions"]["passes"]:
        with_ranks(teams)
    seasons = {y: games(y) for y in range(board["league"][0]["season"], LAST_SEASON + 1)}
    league = [league_season(y, rows) for y, rows in seasons.items()]
    off = reconcile(board, teams, league)
    behind = stretches(coached, spread)
    ranks = tests["decisions"]["passes"]
    keep = [k for k in KEEP if ranks or not k.startswith("rank")]
    body = {
        "through": LAST_SEASON,
        "ranks": ranks,
        "repeats": tests,
        "teams": [
            {"team": t["team"], "all": short(t, keep),
             "seasons": [{"season": y, "coaches": s["coaches"], **short(s, KEEP)}
                         for (team, y), s in teams.items() if team == t["team"]],
             "coaches": [{"id": s["id"], "coach": s["coach"], "years": s["years"], **short(s, KEEP)}
                         for s in behind[t["team"]]]}
            for t in board["teams"]
        ],
        "league": league,
        "distance": by_distance(seasons),
    }  # fmt: skip
    checks = {
        "team_seasons": len(teams),
        "two_coaches": sum(len(t["coaches"]) > 1 for t in teams.values()),
        "repeats": tests,
        "clearly_apart": sum(t["low"] > 0 or t["high"] < 0 for t in teams.values()),
        "off_by_rounding": off,
        "seasons_added_up": career_gap(board, coached, spread),
        "same_mix_of_distances": same_mix(seasons),
        "pairs_of_seasons_up": sum(b["go"][0] > a["go"][0] for a, b in pairwise(league)),
    }
    return body, checks


def main() -> None:
    body, checks = build()
    write(OUT, body)
    if LAST_SEASON == FITTED_THROUGH:  # the study stands while a season is being played
        EVAL.write_text(json.dumps(checks, indent=1) + "\n")
        print(json.dumps(checks, indent=1))


if __name__ == "__main__":
    main()
