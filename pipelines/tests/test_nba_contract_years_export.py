import pytest

from nba.contract_years_export import SEASONS, StopError, normalize, player, team_totals, validate


def sal(pid, team, amounts, name=None):
    r = {"Player": name or f"P{pid}", "nba_id": str(pid), "bref_id": f"b{pid}", "Team": team}
    r.update({s: str(float(a)) for s, a in zip(SEASONS, amounts, strict=False)})
    return r


def opt(pid, codes, team=None, name=None):
    r = {"nba_id": str(pid), "Team": team, "Player": name or f"P{pid}"}
    r.update(dict(zip(SEASONS, codes, strict=False)))
    return r


def test_reads_seasons_until_free_agency():
    p = player(sal(1, "BOS", [30e6, 32e6, 34e6, 0]), opt(1, ["0", "0", "P", "UFA"]))
    assert [y["salary"] for y in p["years"]] == [30_000_000, 32_000_000, 34_000_000]
    assert [y["status"] for y in p["years"]] == ["guaranteed", "guaranteed", "player"]
    assert p["freeAgency"] == {"season": "2029-30", "type": "UFA"}


def test_team_options_and_non_guaranteed_seasons():
    p = player(sal(2, "OKC", [5e6, 6e6, 7e6]), opt(2, ["0", "T", "NG"]))
    assert [y["status"] for y in p["years"]] == ["guaranteed", "team", "nonGuaranteed"]


def test_stops_at_zero_salary_without_a_free_agency_mark():
    p = player(sal(3, "MIA", [5e6, 0, 9e6]), opt(3, ["0", "0", "0"]))
    assert len(p["years"]) == 1 and p["freeAgency"] is None


def test_waived_player_is_dead_money_not_a_contract():
    p = player(sal(4, "CLE", [3e6, 3e6], name="X WAIVED"), opt(4, ["D", "D"]))
    assert p["years"] == [] and [d["amount"] for d in p["dead"]] == [3_000_000, 3_000_000]
    assert p["name"] == "X"


def test_unknown_code_stops():
    with pytest.raises(StopError):
        player(sal(5, "NYK", [5e6]), opt(5, ["ZZ"]))


def league(salary=12e6, per_team=12):
    s, o, pid = [], [], 0
    for t in range(30):
        for _ in range(per_team):
            pid += 1
            s.append(sal(pid, f"T{t:02d}", [salary]))
            o.append(opt(pid, ["0", "UFA"], f"T{t:02d}"))
    return s, o


def test_validate_accepts_a_normal_league():
    data = normalize(*league())
    validate(data)
    assert team_totals(data)["T00"] == 144_000_000


def test_validate_rejects_out_of_range_totals():
    with pytest.raises(StopError):
        validate(normalize(*league(salary=1e6)))


def test_validate_rejects_duplicates():
    s, o = league()
    s.append(dict(s[0]))
    with pytest.raises(StopError):
        validate(normalize(s, o))


def test_waived_player_keeps_dead_money_and_new_contract():
    s, o = league()
    s.append(sal(1, "T05", [2e6], name="P1 WAIVED"))
    o.append(opt(1, ["D"], "T05", name="P1 WAIVED"))
    data = normalize(s, o)
    validate(data)
    rows = [p for p in data["players"] if p["nbaId"] == "1"]
    assert sorted((p["team"], bool(p["years"]), bool(p["dead"])) for p in rows) == [
        ("T00", True, False),
        ("T05", False, True),
    ]


def test_a_partly_marked_buyout_is_all_dead_money():
    p = player(sal(6, "PHX", [19e6, 19e6, 19e6]), opt(6, ["P", "D", "D"]))
    assert p["years"] == [] and len(p["dead"]) == 3
