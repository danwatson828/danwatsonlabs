"""This season's teams for the Gamecall app: how strong the betting lines say each one is, and a
few facts to show beside them.

    uv run python -m nfl.teams

The model knows teams only through the point spread and the expected total. So a team's strength
and scoring here are the numbers that best explain this season's pregame lines, recent weeks
counting most. Season 2026 is sealed for fitting, choosing and scoring models. This does none of
those: the lines are set before kickoff, they become an input the reader can change, and the
records and rates are only displayed.
"""

import csv
import json
from pathlib import Path

import numpy as np
import polars as pl

from nfl.download import RAW, verify_inputs
from nfl.export_web import OUT, SEASON

HALF_LIFE = 6  # weeks
STEADY = 0.5  # pulls a team toward average, about as hard as half a game would


def strengths(games: pl.DataFrame) -> dict:
    """Least squares on `spread_line` (points the home team is favored by) and `total_line`."""
    codes = sorted(set(games["home_team"]) | set(games["away_team"]))
    at = {c: i for i, c in enumerate(codes)}
    n, k = games.height, len(codes)
    home = np.array([at[c] for c in games["home_team"]])
    away = np.array([at[c] for c in games["away_team"]])
    hosted = (games["location"] != "Neutral").cast(pl.Float64).to_numpy()
    weight = 0.5 ** ((games["week"].max() - games["week"].to_numpy()) / HALF_LIFE)

    def solve(other_side: int, shared: np.ndarray, y: np.ndarray) -> np.ndarray:
        x = np.zeros((n, k + 1))
        x[np.arange(n), home] = 1
        x[np.arange(n), away] = other_side
        x[:, k] = shared
        pull = np.diag([STEADY] * k + [0.0])
        return np.linalg.solve(x.T @ (x * weight[:, None]) + pull, x.T @ (y * weight))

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


def facts(games: pl.DataFrame, decisions: pl.DataFrame) -> dict[str, dict]:
    """Record, points a game, fourth downs and field goals, by team."""
    side = [
        games.select(
            team=f"{us}_team", scored=f"{us}_score", allowed=f"{them}_score", at_home=pl.lit(home)
        )
        for us, them, home in (("home", "away", True), ("away", "home", False))
    ]
    played = pl.concat(side).with_columns(margin=pl.col("scored") - pl.col("allowed"))
    out = {}
    for (team,), rows in played.group_by("team"):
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


if __name__ == "__main__":
    verify_inputs(RAW)
    games = pl.read_csv(RAW / "games.csv", infer_schema_length=20_000).filter(
        (pl.col("season") == SEASON) & (pl.col("game_type") == "REG")
    )
    lined = games.drop_nulls(["spread_line", "total_line"])
    played = games.drop_nulls("result")
    decisions = pl.read_parquet(OUT.parent / "decisions.parquet").filter(
        (pl.col("season") == SEASON) & (pl.col("season_type") == "REG")
    )
    lines, shown = strengths(lined), facts(played, decisions)
    roofs = {
        team: rows["roof"].drop_nulls().mode().sort()[0]
        for (team,), rows in games.filter(pl.col("location") != "Neutral").group_by("home_team")
    }
    with (Path(__file__).parent / "teams.csv").open() as f:
        teams = [
            {**row, **lines["teams"][row["code"]], "roof": roofs[row["code"]], **shown[row["code"]]}
            for row in csv.DictReader(f)
        ]
    body = {
        "season": SEASON,
        "through_week": int(played["week"].max()),
        "home_edge": lines["home_edge"],
        "total": lines["total"],
        "teams": teams,
    }
    (OUT / "teams.json").write_text(json.dumps(body, indent=1) + "\n")
    miss = lined.with_columns(
        guess=pl.Series(
            [lines["teams"][h]["strength"] - lines["teams"][a]["strength"]
             + (lines["home_edge"] if where != "Neutral" else 0)
             for h, a, where in lined.select("home_team", "away_team", "location").iter_rows()]
        )
    )  # fmt: skip
    print("home edge", lines["home_edge"], "total", lines["total"])
    print(
        "typical miss, points:",
        miss.select((pl.col("guess") - pl.col("spread_line")).abs().mean()).item(),
    )
    for t in sorted(teams, key=lambda t: -t["strength"]):
        print(
            t["code"],
            t["strength"],
            t["scoring"],
            t["roof"],
            t["record"],
            t["scored"],
            t["fourth"],
            t["kicks"],
        )
