"""Model bake-off (docs/evals/model-bakeoff.md): every model the trade hub uses against OLS, ridge,
GLM, random forest and XGBoost challengers, all scored out of sample on the same rows.

    uv run python -m models.bakeoff

writes data/nba/model_bakeoff.json, which the app's /lab/bakeoff page renders.
"""

from __future__ import annotations

import json
import time
from datetime import UTC, datetime

import numpy as np
import pandas as pd

from models import draft, players, teams
from models.data import ROOT, source
from models.harness import Result, paired, summary

ALPHA = 0.05
#: Smallest gain worth shipping a change for: 1% of the app's miss.
PRACTICAL = 0.01


def verdict(r: Result, s: pd.DataFrame, production: str) -> dict:
    """Replace, keep or tie: the best challenger (not the app, an old app or a baseline) against
    the app, called on the 95% interval of the paired difference in miss. Replace needs the gain
    to be real (interval below zero) and worth shipping (at least 1% of the app's miss)."""
    challenger = next(
        m.model for m in s.itertuples() if m.family not in ("production", "baseline", "previous")
    )
    c = paired(r, challenger, production)
    d, lo, hi = c["diff"], c["lo"], c["hi"]
    app_mae = float(s[s.model == production].mae.iloc[0])
    if hi < 0 and -d >= PRACTICAL * app_mae:
        call = "replace"
        text = (
            f"{challenger} beats the app by {-d:.2f} (95% interval {-hi:.2f} to {-lo:.2f}), "
            f"better in {c['seasons_won']} of {c['seasons']} seasons."
        )
    elif lo > 0:
        call = "keep"
        text = (
            f"The app beats the best challenger, {challenger}, by {d:.2f} "
            f"(95% interval {lo:.2f} to {hi:.2f})."
        )
    elif hi < 0:
        call = "tie"
        text = (
            f"{challenger} beats the app by {-d:.3f} (95% interval {-hi:.3f} to {-lo:.3f}): real, "
            f"but under 1% of the app's miss, not worth the change."
        )
    else:
        call = "tie"
        text = (
            f"{challenger} differs from the app by {d:+.2f}, but the 95% interval "
            f"({lo:+.2f} to {hi:+.2f}) includes zero: no better than noise."
        )
    return {"call": call, "challenger": challenger, "text": text, "comparison": brief(c)}


def brief(c: dict) -> dict:
    keep = ("diff", "lo", "hi", "p", "seasons_won", "seasons")
    return {k: round(c[k], 3) if isinstance(c[k], float) else c[k] for k in keep}


def pack(
    r: Result,
    *,
    id: str,
    title: str,
    question: str,
    unit: str,
    production: str,
    rows_note: str,
    extra: dict | None = None,
) -> dict:
    s = summary(r)
    notes = {m.name: m.note for m in r.models}
    return {
        "id": id,
        "title": title,
        "question": question,
        "unit": unit,
        "rows": int(len(r.rows)),
        "rowsNote": rows_note,
        "testSeasons": sorted(int(x) for x in r.rows[r.season].unique()),
        "production": production,
        "verdict": verdict(r, s, production),
        "models": [
            {
                "name": row.model,
                "family": row.family,
                "note": notes.get(row.model, ""),
                "mae": round(row.mae, 3),
                "rmse": round(row.rmse, 3),
                "bias": round(row.bias, 3),
                "bySeason": {str(k): round(v, 3) for k, v in row.by_season.items()},
                "vsApp": None
                if row.model == production
                else brief(paired(r, row.model, production)),
            }
            for row in s.itertuples()
        ],
        **(extra or {}),
    }


def by_checkpoint(r: Result) -> list[dict]:
    out = []
    for at, d in r.rows.groupby("checkpoint"):
        out.append(
            {
                "at": int(at),
                **{
                    m.name: round(float(np.mean(np.abs(d[m.name] - d.actual))), 2) for m in r.models
                },
            }
        )
    return out


def main() -> dict:
    t0 = time.time()
    targets = []

    prows = players.build_rows()
    pr = players.run(prows)
    wide = players.build_rows(min_minutes=100)
    wr = players.run(wide)
    ws = summary(wr)
    targets.append(
        pack(
            pr,
            id="players",
            title="Player Game Score next season",
            question="How well does a player play next season, per game?",
            unit="Game Score per game",
            production=players.APP,
            rows_note="Players with 500+ minutes in the season and a season just before it, "
            "as the app scores them.",
            extra={
                "robustness": {
                    "note": "Same models on every player with 100+ minutes.",
                    "rows": int(len(wr.rows)),
                    "models": [{"name": x.model, "mae": round(x.mae, 3)} for x in ws.itertuples()],
                    "comparison": brief(
                        paired(wr, next(m for m in ws.model if m != players.APP), players.APP)
                    ),
                },
            },
        )
    )

    srows = teams.build_season_rows()
    pre = teams.run_preseason(srows)
    targets.append(
        pack(
            pre,
            id="preseason",
            title="Team wins, before the season",
            question="How many games will a team win, from what's known on opening night?",
            unit="wins",
            production="Production (roster + last rating, simulated)",
            rows_note="Every team in the full seasons the app replays "
            "(2018-19, 2021-22 to 2025-26).",
        )
    )
    ins = teams.run_in_season(srows)
    targets.append(
        pack(
            ins,
            id="in_season",
            title="Team wins, during the season",
            question="How many games will a team finish with, after 10, 20, 30, 41 or 60 games?",
            unit="wins",
            production="Production (prior + results, simulated)",
            rows_note="Every team at five points in each replayed season.",
            extra={"byCheckpoint": by_checkpoint(ins)},
        )
    )

    lrows = teams.build_later_rows()
    for k in (1, 2, 3):
        r = teams.run_later(lrows, k)
        targets.append(
            pack(
                r,
                id=f"later_{k}",
                title=f"Team record {k} season{'s' if k > 1 else ''} on",
                question=f"What will a team's record be {k} season{'s' if k > 1 else ''} from now? "
                "It sets where its later draft picks land.",
                unit="wins (win% × 82)",
                production=teams.LATER_APP,
                rows_note="Every team, scored only on seasons with three seasons of outcomes "
                "known at forecast time.",
            )
        )

    dr = draft.run()
    targets.append(
        pack(
            dr,
            id="draft",
            title="What a draft slot produces",
            question="How much will the player taken at a slot produce on his rookie deal?",
            unit="Game Score-seasons, first four seasons",
            production=draft.APP,
            rows_note="Every pick 1-60, each class from 2009 to 2022 predicted from the "
            "classes before it.",
        )
    )

    out = {
        "generatedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "seconds": round(time.time() - t0),
        "sources": {
            name: {k: v for k, v in source(f"{file}.json").items() if v is not None}
            for name, file in (
                ("players", "player_seasons"),
                ("games", "games"),
                ("teams", "team_seasons"),
            )
        },
        "method": {
            "split": "Rolling origin: each season is predicted by models fitted only on seasons "
            "whose outcome was known before it.",
            "tuning": "Penalties, tree depth and leaf size are tuned on the latest training "
            "season, then refitted on all training seasons.",
            "interval": "95% interval on the difference in mean absolute miss from 4,000 bootstrap "
            "draws that resample whole clusters (a player's seasons, a team-season).",
            "alpha": ALPHA,
        },
        "targets": targets,
    }
    (ROOT / "model_bakeoff.json").write_text(json.dumps(out, indent=1) + "\n")
    return out


if __name__ == "__main__":
    res = main()
    for t in res["targets"]:
        print(f"\n## {t['title']} ({t['rows']} rows, {t['unit']})")
        print(f"{'model':48s} {'MAE':>7s} {'RMSE':>7s}")
        for m in t["models"]:
            print(f"{m['name']:48s} {m['mae']:7.3f} {m['rmse']:7.3f}")
        print("->", t["verdict"]["text"])
    print(f"\n{res['seconds']}s")
