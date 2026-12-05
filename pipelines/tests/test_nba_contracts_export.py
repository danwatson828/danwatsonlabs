import pytest

from nba.contracts_export import StopError, check_hash, normalize, team_code, validate


def row(pid, team, salary, kind="Standard", name=None):
    return {
        "player_id": str(pid),
        "player_name": name or f"Player {pid}",
        "date_of_birth": "2000-01-01",
        "position": "G",
        "current_team_abbr": team,
        "current_salary_usd": "" if salary is None else str(salary),
        "salary_contract_type": kind,
    }


def league(per_team=14, salary=12_000_000):
    rows, pid = [], 0
    for t in range(30):
        for _ in range(per_team):
            pid += 1
            rows.append(row(pid, f"T{t:02d}", salary))
        pid += 1
        rows.append(row(pid, f"T{t:02d}", None, "Two-Way / Undisclosed"))
    return rows


def test_espn_codes_map_to_three_letters():
    assert [team_code(c) for c in ["GS", "NY", "UTAH", "WSH", "BOS"]] == [
        "GSW",
        "NYK",
        "UTA",
        "WAS",
        "BOS",
    ]


def test_normalize_totals_standard_contracts_only():
    data = normalize(league())
    t = data["teams"][0]
    assert t["standardCount"] == 14
    assert t["salaryTotal"] == 14 * 12_000_000
    assert len(t["players"]) == 15  # the two-way player is kept, with no salary
    assert t["players"][-1]["salary"] is None


def test_valid_league_passes():
    validate(normalize(league()))


def test_stops_on_missing_team():
    rows = [r for r in league() if r["current_team_abbr"] != "T00"]
    with pytest.raises(StopError, match="30 teams"):
        validate(normalize(rows))


def test_stops_on_player_on_two_teams():
    rows = league()
    rows.append(row(1, "T05", 1_000_000))
    with pytest.raises(StopError):
        validate(normalize(rows))


def test_stops_on_implausible_total():
    with pytest.raises(StopError, match="out of range"):
        validate(normalize(league(salary=30_000_000)))


def test_stops_on_standard_contract_without_salary():
    rows = league()
    rows[0]["current_salary_usd"] = ""
    with pytest.raises(StopError, match="no salary"):
        validate(normalize(rows))


def test_stops_when_file_changes():
    with pytest.raises(StopError, match="hash"):
        check_hash(b"not the pinned file")
