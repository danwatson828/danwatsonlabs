"""Pull NBA contracts from the BallDontLie API into data/nba/contracts.json.

Source and terms: docs/data/contracts-source.md. BallDontLie's terms (Section 6, read
2026-12-05) allow storing and showing the data; Section 7(f) bars presenting it as official
league data. The contracts endpoints need a plan that includes them; a 401 stops the run.

Run: BALLDONTLIE_API_KEY=... uv run python -m nba.contracts_bdl 2026
The key is read from the environment only. It is never printed, logged or written.
"""

from __future__ import annotations

import json
import os
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

BASE = "https://api.balldontlie.io/v1"
OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "contracts.json"
TEAM_IDS = range(1, 31)
#: Seconds between requests. The plan allows far more; this stays gentle.
PAUSE = 1.0
#: A team's cap-hit total outside this range means the pull is wrong, not the team.
TEAM_TOTAL_RANGE = (100_000_000, 280_000_000)
ROSTER_RANGE = (10, 25)


class StopError(RuntimeError):
    """The source said no (401/403/429) or the data failed a check. Nothing is written."""


def normalize(season: int, team_rows: dict[int, list[dict]], aggregates: dict[int, dict]) -> dict:
    teams = []
    for team_id in sorted(team_rows):
        rows = team_rows[team_id]
        abbr = rows[0]["team"]["abbreviation"] if rows else ""
        players = []
        for r in sorted(rows, key=lambda r: (-(r["cap_hit"] or 0), r["player_id"])):
            p = r["player"]
            agg = aggregates.get(r["player_id"]) or {}
            players.append(
                {
                    "id": r["player_id"],
                    "name": f"{p['first_name']} {p['last_name']}",
                    "position": p.get("position") or "",
                    "capHit": r["cap_hit"],
                    "baseSalary": r["base_salary"],
                    "totalCash": r["total_cash"],
                    "contract": {
                        "startYear": agg.get("start_year"),
                        "endYear": agg.get("end_year"),
                        "years": agg.get("contract_years"),
                        "type": agg.get("contract_type"),
                        "status": agg.get("contract_status"),
                        "totalValue": agg.get("total_value"),
                        "totalGuaranteed": agg.get("total_guaranteed"),
                        "signedUsing": agg.get("signed_using"),
                        "freeAgentYear": agg.get("free_agent_year"),
                        "freeAgentStatus": agg.get("free_agent_status"),
                        "notes": agg.get("contract_notes") or [],
                    }
                    if agg
                    else None,
                }
            )
        teams.append(
            {
                "id": team_id,
                "abbreviation": abbr,
                "capHitTotal": sum(p["capHit"] or 0 for p in players),
                "players": players,
            }
        )
    return {
        "source": "BallDontLie API contracts (not official league data)",
        "sourceUrl": f"{BASE}/contracts",
        "season": season,
        "seasonLabel": f"{season}-{str(season + 1)[2:]}",
        "asOf": datetime.now(UTC).date().isoformat(),
        "teams": teams,
    }


def validate(data: dict) -> list[str]:
    """Problems that mean the pull is wrong. Empty list = pass."""
    problems = []
    seen: dict[int, str] = {}
    if len(data["teams"]) != 30:
        problems.append(f"expected 30 teams, got {len(data['teams'])}")
    for t in data["teams"]:
        n = len(t["players"])
        if not ROSTER_RANGE[0] <= n <= ROSTER_RANGE[1]:
            problems.append(f"{t['abbreviation']}: {n} contracts")
        if not TEAM_TOTAL_RANGE[0] <= t["capHitTotal"] <= TEAM_TOTAL_RANGE[1]:
            problems.append(f"{t['abbreviation']}: cap hits total ${t['capHitTotal']:,}")
        for p in t["players"]:
            if p["capHit"] is None or p["capHit"] < 0:
                problems.append(f"{t['abbreviation']}: {p['name']} has cap hit {p['capHit']}")
            if p["id"] in seen:
                problems.append(f"{p['name']} is on {seen[p['id']]} and {t['abbreviation']}")
            seen[p["id"]] = t["abbreviation"]
    return problems


def _get(client, path: str, params: dict) -> list[dict]:
    r = client.get(f"{BASE}{path}", params=params)
    if r.status_code in (401, 403):
        raise StopError(
            f"{r.status_code} on {path}: this key's plan doesn't include contracts. Stopping."
        )
    if r.status_code == 429:
        raise StopError(f"429 on {path}: rate limited. Stopping; rerun later.")
    r.raise_for_status()
    return r.json()["data"]


def main(season: int) -> None:
    import httpx

    key = os.environ.get("BALLDONTLIE_API_KEY")
    if not key:
        raise StopError("BALLDONTLIE_API_KEY is not set.")
    with httpx.Client(headers={"Authorization": key}, timeout=30) as client:
        team_rows: dict[int, list[dict]] = {}
        for tid in TEAM_IDS:
            team_rows[tid] = _get(client, "/contracts/teams", {"team_id": tid, "season": season})
            time.sleep(PAUSE)
        aggregates: dict[int, dict] = {}
        for pid in sorted({r["player_id"] for rows in team_rows.values() for r in rows}):
            rows = _get(client, "/contracts/players/aggregate", {"player_id": pid})
            # Newest contract first (docs); keep the one covering this season if there is one.
            covering = [a for a in rows if (a["start_year"] or 0) <= season <= (a["end_year"] or 0)]
            aggregates[pid] = (covering or rows or [None])[0]
            time.sleep(PAUSE)

    data = normalize(season, team_rows, aggregates)
    problems = validate(data)
    if problems:
        raise StopError("Checks failed, nothing written:\n  " + "\n  ".join(problems))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    total = sum(len(t["players"]) for t in data["teams"])
    print(f"wrote {total} contracts for {data['seasonLabel']} to {OUT}")


if __name__ == "__main__":
    try:
        main(int(sys.argv[1]))
    except StopError as e:
        sys.exit(str(e))
