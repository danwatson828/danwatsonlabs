"""Draft pick terms from Spotrac's phrases (nba/picks_export.py)."""

from decimal import Decimal

from nba.draft_history_export import build as build_history
from nba.picks_export import (
    consolidate_pools,
    mirror_swaps,
    parse_pick,
    strip_via,
    tokens,
)


def own(note: str, cls: str = "is-conditional is-own") -> dict:
    return {"row": "X", "classes": cls.split(), "note": note}


def parse(note: str, cls: str = "is-conditional is-own", original: str = "DAL", others=()):
    return parse_pick(2027, 1, original, own(note, cls), [{"row": o} for o in others])


def test_owned_and_owed():
    assert parse("Owned", "is-owned is-own")["terms"] == {"type": "own"}
    t = parse("Owed to SAS", "is-elsewhere is-own")["terms"]
    assert t == {"type": "owed", "to": "SAS"}
    # Provenance doesn't change who gets it.
    t = parse("Owed to HOU\n(via BKN)", "is-elsewhere is-own")["terms"]
    assert t == {"type": "owed", "to": "HOU"}


def test_frozen_and_forfeited():
    assert parse("Owned\nFROZEN PICK", "is-owned is-own")["terms"] == {"type": "frozen"}
    assert parse("Conditional\nFORFEIT")["terms"] == {"type": "forfeited"}


def test_protected_pick_splits_by_slot():
    t = parse("Conditional\nRights: DAL, CHA\nIf 1-2\nIf 3-30")["terms"]
    assert t == {
        "type": "split",
        "split": [{"team": "DAL", "from": 1, "to": 2}, {"team": "CHA", "from": 3, "to": 30}],
    }


def test_owed_to_two_teams_by_range():
    t = parse("Owed to SAC, OKC\nIf 1-16\nIf 17-30 (via SAC)", "is-elsewhere is-own", "SAS")
    assert t["terms"]["split"] == [
        {"team": "SAC", "from": 1, "to": 16},
        {"team": "OKC", "from": 17, "to": 30},
    ]


def test_rolling_protection():
    note = (
        "Conditional\nRights: DEN, OKC\nIf 1-5 if not already settled with OKC\n"
        "If 6-30 if not already settled"
    )
    t = parse(note, original="DEN")["terms"]
    assert t["unlessSettled"] is True
    assert t["split"][1] == {"team": "OKC", "from": 6, "to": 30}


def test_rolling_protection_keeps_the_main_terms_and_flags_the_rest():
    note = (
        "Conditional\nRights: DEN, OKC\n"
        "If 1-5 if not already settled with OKC or 1-5 if DEN conveys 1st to OKC by 2027\n"
        "If 6-30 if not already settled or 6-30 if DEN conveys 1st to OKC by 2027"
    )
    t = parse(note, original="DEN")["terms"]
    assert t["type"] == "split" and t["simplified"] is True


def test_conditional_on_an_earlier_pick():
    t = parse(
        "Conditional\nRights: MIA, CHA\nIf MIA does not convey 1st to CHA in 2027", original="MIA"
    )["terms"]
    assert t == {
        "type": "conditional",
        "to": "CHA",
        "if": {"on": {"year": 2027, "original": "MIA", "to": "CHA"}, "conveyed": False},
    }


def test_swap_holder_from_via():
    t = parse(
        "Swap rights\nRights: BKN, HOU\nOr swap with HOU (via HOU swap for BKN)", original="BKN"
    )["terms"]
    assert t == {"type": "swap", "holder": "HOU", "with": "BKN"}


def test_protected_swap():
    t = parse(
        "Swap rights\nRights: BOS, SAS\nIf 1\nOr swap 2-30 with SAS (via SAS swap for BOS)",
        original="BOS",
    )["terms"]
    assert t == {"type": "swap", "holder": "SAS", "with": "BOS", "from": 2, "to": 30}


def test_right_to_swap_phrase():
    t = parse("Swap rights\nRights: TOR, LAC\nLAC right to swap", original="TOR")["terms"]
    assert t == {"type": "swap", "holder": "LAC", "with": "TOR"}


def test_pool_statement_takes_its_team_from_owed_to():
    t = parse(
        "Owed to PHX\nLeast favorable of CLE, MIN and UTA then others to MEM and UTA (via UTA)",
        "is-elsewhere is-own",
        "CLE",
    )["terms"]
    assert t["type"] == "pool"
    assert t["statement"] == {"selectors": [["bottom", 0]], "team": "PHX", "rest": ["MEM", "UTA"]}


def test_pool_that_names_other_teams_is_complex():
    t = parse("Conditional\nMore favorable of BOS and UTA then other to CHA", original="ORL")
    assert t["terms"]["type"] == "complex"


def pick(original, terms, text="", year=2027, rnd=1):
    return {"year": year, "round": rnd, "original": original, "text": text, "terms": terms}


def test_pool_statements_merge_into_places():
    members = [{"team": "CLE"}, {"team": "MIN"}, {"team": "UTA"}]
    picks = [
        pick(
            "CLE",
            {
                "type": "pool",
                "members": members,
                "statement": {"selectors": [["bottom", 0]], "team": "PHX", "rest": ["MEM", "UTA"]},
            },
        ),
        pick(
            "MIN",
            {
                "type": "pool",
                "members": members,
                "statement": {"selectors": [["top", 1]], "team": "UTA", "rest": ["MEM", "PHX"]},
            },
        ),
        pick(
            "UTA",
            {
                "type": "pool",
                "members": members,
                "statement": {"selectors": [["top", 0]], "team": "MEM", "rest": ["PHX", "UTA"]},
            },
        ),
    ]
    consolidate_pools(picks)
    assert picks[0]["terms"]["assign"] == [
        {"place": 1, "team": "MEM"},
        {"place": 2, "team": "UTA"},
        {"place": 3, "team": "PHX"},
    ]


def test_pool_with_a_conflict_is_complex():
    members = [{"team": "A"}, {"team": "B"}]
    picks = [
        pick(
            "A",
            {
                "type": "pool",
                "members": members,
                "statement": {"selectors": [["top", 0]], "team": "X", "rest": []},
            },
        ),
        pick(
            "B",
            {
                "type": "pool",
                "members": members,
                "statement": {"selectors": [["top", 0]], "team": "Y", "rest": []},
            },
        ),
    ]
    consolidate_pools(picks)
    assert {p["terms"]["type"] for p in picks} == {"complex"}


def test_a_swap_names_its_holder_on_both_sides():
    picks = [
        pick("POR", {"type": "complex", "holder": "POR", "why": "swap without a clear holder"}),
        pick("MIL", {"type": "swap", "holder": "POR", "with": "MIL"}),
    ]
    mirror_swaps(picks)
    assert picks[0]["terms"]["type"] == "swap"
    assert picks[0]["terms"]["holder"] == "POR"


def test_strip_via():
    assert strip_via("If 5-30 (via UTA to MEM)") == "If 5-30"
    assert strip_via("Owned") == "Owned"


def test_tokens_from_the_page():
    page = (
        '<tr> <th scope="row" class="fp-team"><a href="#"><span>BKN</span></a></th>'
        '<td><button type="button" class="fp-token is-owned" data-dt-tip="2027&#x20;NYK&#x20;1st" '
        'data-dt-tip-note="Owned"></button></td></tr>'
    )
    [t] = tokens(page)
    assert t == {
        "row": "BKN",
        "classes": ["is-owned"],
        "year": 2027,
        "round": 1,
        "original": "NYK",
        "own": False,
        "note": "Owned",
    }


def test_draft_history_counts_picks_who_never_played():
    rows = [
        (2010, 1, 7, "A", 2010, 70, Decimal("700")),
        (2010, 1, 7, "A", 2011, 80, Decimal("960")),
    ]
    out = build_history(rows, {2010: 2})
    assert len([p for p in out if p["year"] == 2010]) == 2
    first = [p for p in out if p["year"] == 2010 and p["pick"] == 1][0]
    assert first["seasons"][:2] == [[70, 10.0], [80, 12.0]]
    assert first["seasons"][2] == [0, 0.0]
    never = [p for p in out if p["year"] == 2010 and p["pick"] == 2][0]
    assert never["id"] is None and never["seasons"] == [[0, 0.0]] * 4
