import pytest

from nba.contracts_bdl import StopError, _get, normalize, validate


def row(pid, team_id, cap_hit, abbr="AAA"):
    return {
        "player_id": pid,
        "team_id": team_id,
        "season": 2026,
        "cap_hit": cap_hit,
        "base_salary": cap_hit,
        "total_cash": cap_hit,
        "player": {"first_name": "P", "last_name": str(pid), "position": "G"},
        "team": {"abbreviation": abbr},
    }


def league(per_team=14, salary=11_000_000):
    rows = {
        t: [row(t * 100 + i, t, salary, f"T{t}") for i in range(per_team)] for t in range(1, 31)
    }
    return normalize(2026, rows, {})


def test_normalize_sorts_by_cap_hit_and_totals():
    data = normalize(2026, {1: [row(1, 1, 5), row(2, 1, 9)]}, {})
    [t] = data["teams"]
    assert [p["id"] for p in t["players"]] == [2, 1]
    assert t["capHitTotal"] == 14
    assert data["seasonLabel"] == "2026-27"
    assert "not official" in data["source"]


def test_normalize_keeps_contract_structure_from_aggregate():
    agg = {
        1: {"start_year": 2024, "end_year": 2027, "signed_using": "Bird", "contract_notes": None}
    }
    [t] = normalize(2026, {1: [row(1, 1, 5)]}, agg)["teams"]
    c = t["players"][0]["contract"]
    assert (c["startYear"], c["endYear"], c["signedUsing"], c["notes"]) == (2024, 2027, "Bird", [])


def test_a_clean_league_passes():
    assert validate(league()) == []


def test_flags_impossible_payrolls_and_rosters():
    assert any("cap hits total" in p for p in validate(league(salary=1_000_000)))
    assert any("contracts" in p for p in validate(league(per_team=5, salary=30_000_000)))


def test_flags_a_player_on_two_teams():
    data = league()
    data["teams"][1]["players"][0]["id"] = data["teams"][0]["players"][0]["id"]
    assert any("is on" in p for p in validate(data))


class _Resp:
    def __init__(self, code):
        self.status_code = code


class _Client:
    def __init__(self, code):
        self.code = code

    def get(self, *a, **k):
        return _Resp(self.code)


@pytest.mark.parametrize("code", [401, 403, 429])
def test_stops_when_the_source_says_no(code):
    with pytest.raises(StopError):
        _get(_Client(code), "/contracts/teams", {})
