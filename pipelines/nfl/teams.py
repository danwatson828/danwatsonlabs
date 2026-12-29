"""Every team's seasons for the Gamecall app: how strong the betting lines say each one was, its
stadium, and a few facts to show beside it.

    uv run python -m nfl.teams

The model knows teams only through the point spread and the expected total. So a team's strength
and scoring here are the numbers that best explain that season's pregame lines, against an average
team of the same season. Season 2026 is sealed for fitting, choosing and scoring models. This does
none of those: the lines are set before kickoff, they become an input the reader can change, and
the records and rates are only displayed.
"""

import csv
import json
from pathlib import Path

import numpy as np
import polars as pl

from nfl.download import RAW, verify_inputs
from nfl.export_web import OUT, SEASON

STEADY = 0.5  # pulls a team toward average, about as hard as half a game would


def strengths(games: pl.DataFrame) -> dict:
    """Least squares on `spread_line` (points the home team is favored by) and `total_line`."""
    codes = sorted(set(games["home_team"]) | set(games["away_team"]))
    at = {c: i for i, c in enumerate(codes)}
    n, k = games.height, len(codes)
    home = np.array([at[c] for c in games["home_team"]])
    away = np.array([at[c] for c in games["away_team"]])
    hosted = (games["location"] != "Neutral").cast(pl.Float64).to_numpy()

    def solve(other_side: int, shared: np.ndarray, y: np.ndarray) -> np.ndarray:
        x = np.zeros((n, k + 1))
        x[np.arange(n), home] = 1
        x[np.arange(n), away] = other_side
        x[:, k] = shared
        pull = np.diag([STEADY] * k + [0.0])
        return np.linalg.solve(x.T @ x + pull, x.T @ y)

    margin = solve(-1, hosted, games["spread_line"].to_numpy())
    total = solve(1, np.ones(n), games["total_line"].to_numpy())
    return {
        "home_edge": round(float(margin[k]), 2),
        "total": round(float(total[k]), 2),
        "teams": {
            c: {"strength": round(float(margin[i]), 2), "scoring": round(float(total[i]), 2)}
            for c, i in at.items()
        },
    }


def facts(games: pl.DataFrame, decisions: pl.DataFrame, now: dict[str, str]) -> dict[str, dict]:
    """Record, points a game, fourth downs and field goals, by team."""
    side = [
        games.select(
            team=f"{us}_team", scored=f"{us}_score", allowed=f"{them}_score", at_home=pl.lit(home)
        )
        for us, them, home in (("home", "away", True), ("away", "home", False))
    ]
    played = pl.concat(side).with_columns(margin=pl.col("scored") - pl.col("allowed"))
    out = {}
    for (team,), rows in played.group_by(pl.col("team").replace(now)):
        calls = decisions.filter((pl.col("team") == team) & (pl.col("execution") == "normal"))
        goes, kicks = (calls.filter(choice=c, decision_type="fourth_down")["success"]
                       for c in ("go", "field_goal"))  # fmt: skip
        out[team] = {
            "record": [int((rows["margin"] > 0).sum()), int((rows["margin"] < 0).sum()),
                       int((rows["margin"] == 0).sum())],
            "scored": round(rows["scored"].mean(), 1),
            "allowed": round(rows["allowed"].mean(), 1),
            "fourth": [int(goes.sum()), len(goes)],
            "kicks": [int(kicks.sum()), len(kicks)],
        }  # fmt: skip
    return out


def stadium(home: pl.DataFrame) -> dict:
    """Where a team usually played, and which roofs that place can have, the usual one first."""
    name = home["stadium"].mode().sort()[0]
    roofs = home.filter(pl.col("stadium") == name)["roof"].drop_nulls()
    usual = roofs.mode().sort()[0]
    moves = {"open": "closed", "closed": "open"}
    return {"stadium": name, "roofs": [usual, moves[usual]] if usual in moves else [usual]}


def season(games: pl.DataFrame, decisions: pl.DataFrame, clubs: list[dict]) -> dict:
    """One season, by the names teams had then."""
    year = games["season"][0]
    now = {c["past_code"]: c["code"] for c in clubs if c["past_code"]}
    lines = strengths(games.drop_nulls(["spread_line", "total_line"]))
    shown = facts(games.drop_nulls("result"), decisions, now)
    teams = []
    for club in clubs:
        moved = club["until"] and year <= int(club["until"])
        code = club["past_code"] if moved else club["code"]
        if code not in lines["teams"]:
            continue  # Houston before 2002
        home = games.filter((pl.col("home_team") == code) & (pl.col("location") != "Neutral"))
        teams.append(
            {
                "code": code,
                "name": club["past_name"] if moved else club["name"],
                "club": club["code"],
                **lines["teams"][code],
                **stadium(home),
                **shown[club["code"]],
            }
        )
    return {"home_edge": lines["home_edge"], "total": lines["total"], "teams": teams}


if __name__ == "__main__":
    verify_inputs(RAW)
    with (Path(__file__).parent / "teams.csv").open() as f:
        clubs = list(csv.DictReader(f))
    games = pl.read_csv(RAW / "games.csv", infer_schema_length=20_000).filter(
        pl.col("game_type") == "REG"
    )
    decisions = pl.read_parquet(OUT.parent / "decisions.parquet").filter(
        pl.col("season_type") == "REG"
    )
    seasons = {
        str(year): season(
            games.filter(pl.col("season") == year),
            decisions.filter(pl.col("season") == year),
            clubs,
        )
        for year in sorted(games["season"].unique(), reverse=True)
    }
    played = games.filter(pl.col("season") == SEASON).drop_nulls("result")
    colors = {c["code"]: {"color": c["color"], "trim": c["trim"]} for c in clubs}
    # One team a line: small enough to ship, and a change reads well in a diff.
    body = ",\n".join(
        f'"{year}": {{"home_edge": {s["home_edge"]}, "total": {s["total"]}, "teams": [\n'
        + ",\n".join(json.dumps(t, separators=(",", ":")) for t in s["teams"])
        + "\n]}"
        for year, s in seasons.items()
    )
    (OUT / "teams.json").write_text(
        f'{{"season": {SEASON}, "through_week": {played["week"].max()},\n'
        f'"colors": {json.dumps(colors)},\n"seasons": {{\n{body}\n}}}}\n'
    )
    for year in (SEASON, 2007):
        s = seasons[str(year)]
        by = {t["code"]: t["strength"] for t in s["teams"]}
        real = games.filter(pl.col("season") == year).drop_nulls("spread_line")
        miss = [
            abs(by[h] - by[a] + (s["home_edge"] if where != "Neutral" else 0) - line)
            for h, a, where, line in real.select(
                "home_team", "away_team", "location", "spread_line"
            ).iter_rows()
        ]
        print(year, "typical miss, points:", round(sum(miss) / len(miss), 2))
        print(sorted(by.items(), key=lambda x: -x[1])[:4])
