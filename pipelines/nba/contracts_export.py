"""Export 2026-27 NBA salaries to data/nba/contracts.json.

Source: ruhickson/nba-sponsorships (MIT), `data/nba_players_2026_27.csv`, pinned to one commit and
checked by SHA-256. That repo's salaries come from Basketball-Reference, with ESPN as a fallback;
rosters and birth dates come from ESPN. See docs/data/contracts-source.md.

It has one season's salary per player. No future years, options, guarantees, or dead money.

Run: cd pipelines && uv run python -m nba.contracts_export
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import sys
from datetime import date
from pathlib import Path

import httpx

REPO = "ruhickson/nba-sponsorships"
COMMIT = "5d781a2dd8e8d0b35d8d4170683e87a46331cd48"
PATH = "data/nba_players_2026_27.csv"
URL = f"https://raw.githubusercontent.com/{REPO}/{COMMIT}/{PATH}"
SHA256 = "aab91aaec69264f1e3d2e58ca191fb3a339f5a485a1016def58a5ee4f8bb55f4"
AS_OF = "2026-11-25"
SOURCE = (
    "ruhickson/nba-sponsorships (MIT); its salaries come from Basketball-Reference, "
    "with ESPN as a fallback"
)
SEASON = "2026-27"
OUT = Path(__file__).parents[2] / "data" / "nba" / "contracts.json"

# ESPN abbreviations to the three-letter ones used elsewhere in this repo.
TEAM = {"GS": "GSW", "NY": "NYK", "NO": "NOP", "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}

# Sanity bounds for one team's salaries of rostered players (not Team Salary: no dead money).
MIN_TOTAL, MAX_TOTAL = 100_000_000, 280_000_000


class StopError(Exception):
    """The data doesn't look right; write nothing."""


def team_code(espn: str) -> str:
    return TEAM.get(espn, espn)


def normalize(rows: list[dict[str, str]]) -> dict:
    teams: dict[str, list[dict]] = {}
    for r in rows:
        salary = int(r["current_salary_usd"]) if r["current_salary_usd"].strip() else None
        teams.setdefault(team_code(r["current_team_abbr"]), []).append(
            {
                "espnId": r["player_id"],
                "name": r["player_name"],
                "birthDate": r["date_of_birth"] or None,
                "position": r["position"],
                "salary": salary,
                "standard": r["salary_contract_type"] == "Standard",
            }
        )
    out = []
    for code in sorted(teams):
        players = sorted(teams[code], key=lambda p: -(p["salary"] or 0))
        standard = [p for p in players if p["standard"]]
        out.append(
            {
                "team": code,
                "players": players,
                "standardCount": len(standard),
                "salaryTotal": sum(p["salary"] or 0 for p in standard),
            }
        )
    return {"season": SEASON, "teams": out}


def validate(data: dict) -> None:
    teams = data["teams"]
    if len(teams) != 30:
        raise StopError(f"expected 30 teams, got {len(teams)}")
    seen: set[str] = set()
    for t in teams:
        if not 10 <= t["standardCount"] <= 18:
            raise StopError(f"{t['team']}: {t['standardCount']} standard contracts")
        if not MIN_TOTAL <= t["salaryTotal"] <= MAX_TOTAL:
            raise StopError(f"{t['team']}: total ${t['salaryTotal']:,} out of range")
        for p in t["players"]:
            if p["espnId"] in seen:
                raise StopError(f"{p['name']} is on two teams")
            seen.add(p["espnId"])
            if p["standard"] and not p["salary"]:
                raise StopError(f"{p['name']}: standard contract with no salary")
            if p["salary"] is not None and p["salary"] <= 0:
                raise StopError(f"{p['name']}: salary {p['salary']}")


def check_hash(body: bytes) -> None:
    got = hashlib.sha256(body).hexdigest()
    if got != SHA256:
        raise StopError(f"file hash changed: {got}")


def main(path: str | None = None) -> int:
    if path:
        body = Path(path).read_bytes()
    else:
        body = httpx.get(URL, timeout=30).raise_for_status().content
    try:
        check_hash(body)
        data = normalize(list(csv.DictReader(io.StringIO(body.decode("utf-8")))))
        validate(data)
    except StopError as e:
        print(f"Stopped, nothing written: {e}", file=sys.stderr)
        return 1
    doc = {
        "source": SOURCE,
        "sourceUrl": f"https://github.com/{REPO}/blob/{COMMIT}/{PATH}",
        "license": "MIT, Copyright (c) 2026 Ru",
        "asOf": AS_OF,
        "exportedAt": date.today().isoformat(),
        "sha256": SHA256,
        **data,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, separators=(",", ":")) + "\n")
    n = sum(len(t["players"]) for t in data["teams"])
    print(f"Wrote {OUT} ({n} players, 30 teams)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1] if len(sys.argv) > 1 else None))
