"""Export each player's remaining contract seasons to data/nba/contract_years.json.

Source: gabriel1200/site_Data, `nba_salaries.csv` (salary by season) and `nba_options.csv` (what
each season is: guaranteed, player or team option, non-guaranteed, dead money, or free agency),
pinned to one commit and checked by SHA-256. That repo has no license; its docs say the data is
scraped from Spotrac and RealGM. See docs/adr/007-contract-years.md.

Run: cd pipelines && uv run python -m nba.contract_years_export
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

REPO = "gabriel1200/site_Data"
COMMIT = "c674cda3ec9b54b26417664f9e3d6c4112c6e0e2"
FILES = {
    "nba_salaries.csv": "e1421ea083c2049fff400bdf3bdad167ff95c8bee8c77fee54f643518dc0fea9",
    "nba_options.csv": "5f779d3b0dac88ccaba5653be2b5220ff3d7bc6361d013f69a64461efef42822",
}
AS_OF = "2026-11-18"  # last commit to nba_salaries.csv at the pinned commit
SOURCE = "gabriel1200/site_Data (no license); its docs say it's scraped from Spotrac and RealGM"
SEASONS = [f"{y}-{(y + 1) % 100:02d}" for y in range(2026, 2034)]
OUT = Path(__file__).parents[2] / "data" / "nba" / "contract_years.json"

STATUS = {"0": "guaranteed", "": "guaranteed", "T": "team", "P": "player", "NG": "nonGuaranteed"}
FREE_AGENCY = {"UFA", "RFA"}
DEAD = "D"

# Sanity bounds for one team's 2026-27 salaries of players under contract (dead money excluded).
MIN_TOTAL, MAX_TOTAL = 100_000_000, 280_000_000


class StopError(Exception):
    """The data doesn't look right; write nothing."""


def _money(v: str) -> int:
    return round(float(v)) if v.strip() else 0


def player(sal: dict[str, str], opt: dict[str, str]) -> dict:
    """One player's contract. Seasons run until the first free-agency mark or zero salary.

    A row with any dead-money season is a waived contract: all of its money is dead money
    (a stretched buyout can show its first season under the old option code)."""
    years, dead, free_agency = [], [], None
    codes = {s: (opt.get(s) or "").strip().removesuffix(".0") for s in SEASONS}
    waived = DEAD in codes.values() or "WAIVED" in sal["Player"]
    for s in SEASONS:
        code = codes[s]
        salary = _money(sal.get(s) or "")
        if code in FREE_AGENCY and not waived:
            free_agency = {"season": s, "type": code}
            break
        if waived:
            if salary:
                dead.append({"season": s, "amount": salary})
            continue
        if salary <= 0:
            break
        if code not in STATUS:
            raise StopError(f"{sal['Player']}: unknown code {code!r} in {s}")
        years.append({"season": s, "salary": salary, "status": STATUS[code]})
    return {
        "nbaId": sal["nba_id"],
        "bbrefId": sal["bref_id"] or None,
        "name": sal["Player"].replace(" WAIVED", "").strip(),
        "team": sal["Team"],
        "years": years,
        "dead": dead,
        "freeAgency": free_agency,
    }


def normalize(salaries: list[dict[str, str]], options: list[dict[str, str]]) -> dict:
    # A waived player has two rows: dead money on the old team, a contract on the new one.
    # Rows match on id, team and name (the name carries "WAIVED").
    key = lambda r: (r["nba_id"], r["Team"], r["Player"])  # noqa: E731
    opts = {key(r): r for r in options if r["nba_id"] not in ("", "0")}
    players = []
    for r in salaries:
        if r["nba_id"] in ("", "0"):
            continue
        p = player(r, opts.get(key(r), {}))
        if p["years"] or p["dead"]:
            players.append(p)
    players.sort(key=lambda p: (p["team"], -(p["years"][0]["salary"] if p["years"] else 0)))
    return {"seasons": SEASONS, "players": players}


def team_totals(data: dict, season: str = SEASONS[0]) -> dict[str, int]:
    totals: dict[str, int] = {}
    for p in data["players"]:
        for y in p["years"]:
            if y["season"] == season:
                totals[p["team"]] = totals.get(p["team"], 0) + y["salary"]
    return totals


def validate(data: dict) -> None:
    rows = [(p["nbaId"], p["team"], bool(p["years"])) for p in data["players"]]
    under_contract = [p["nbaId"] for p in data["players"] if p["years"]]
    if len(rows) != len(set(rows)) or len(under_contract) != len(set(under_contract)):
        raise StopError("a player appears twice")
    totals = team_totals(data)
    if len(totals) != 30:
        raise StopError(f"expected 30 teams, got {len(totals)}")
    for team, total in totals.items():
        if not MIN_TOTAL <= total <= MAX_TOTAL:
            raise StopError(f"{team}: 2026-27 total ${total:,} out of range")


def check_hash(name: str, body: bytes) -> None:
    got = hashlib.sha256(body).hexdigest()
    if got != FILES[name]:
        raise StopError(f"{name} hash changed: {got}")


def _rows(body: bytes) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(body.decode("utf-8"))))


def main(folder: str | None = None) -> int:
    bodies = {}
    for name in FILES:
        if folder:
            bodies[name] = (Path(folder) / name).read_bytes()
        else:
            url = f"https://raw.githubusercontent.com/{REPO}/{COMMIT}/{name}"
            bodies[name] = httpx.get(url, timeout=30).raise_for_status().content
    try:
        for name, body in bodies.items():
            check_hash(name, body)
        data = normalize(_rows(bodies["nba_salaries.csv"]), _rows(bodies["nba_options.csv"]))
        validate(data)
    except StopError as e:
        print(f"Stopped, nothing written: {e}", file=sys.stderr)
        return 1
    doc = {
        "source": SOURCE,
        "sourceUrl": f"https://github.com/{REPO}/tree/{COMMIT}",
        "license": "none stated",
        "asOf": AS_OF,
        "exportedAt": date.today().isoformat(),
        "files": FILES,
        **data,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, separators=(",", ":")) + "\n")
    print(f"Wrote {OUT} ({len(data['players'])} players)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1] if len(sys.argv) > 1 else None))
