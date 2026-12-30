"""Collects the published scores behind Gamecall's "How good is this model?" page.

    uv run python -m nfl.scores

Reads the results tables in docs/evals/nfl-*.md and writes docs/evals/nfl-scores.json. Nothing is
scored again: the test seasons have had their two looks, and 2026 is sealed. A test fails when a
note changes and this wasn't rerun, so the page can't drift from the notes.
"""

import json
import re
from pathlib import Path

REPO = Path(__file__).parents[2]
EVALS = REPO / "docs/evals"
OUT = EVALS / "nfl-scores.json"

NUMBER = r"[−+-]?\d[\d,]*(?:\.\d+)?"
RANGE = re.compile(rf"({NUMBER})%?\s*(?:to|–)\s*({NUMBER})")


def number(text: str) -> float:
    text = text.replace("−", "-").replace(",", "")
    return float(text) if "." in text else int(text)


def cell(text: str) -> dict | float | str:
    """ "1.1 (1.1 to 2.8)" is a value with its range, "31,220" a number, anything else text."""
    text = text.replace("**", "").strip()
    whole = re.fullmatch(rf"({NUMBER})%?(?:\s*\((.*)\))?", text)
    if not whole:
        return text
    if whole[2] is None:
        return number(whole[1])
    span = RANGE.search(whole[2])
    if not span:
        return text
    return {"value": number(whole[1]), "low": number(span[1]), "high": number(span[2])}


class Note:
    def __init__(self, name: str):
        self.name = name
        self.text = (EVALS / f"nfl-{name}-v0.md").read_text()

    def row(self, *has: str) -> list:
        """The one table row with these cells, in order from its first."""
        found = []
        for line in self.text.splitlines():
            if line.startswith("|"):
                cells = [cell(c) for c in line.strip("|").split("|")]
                if [str(c) for c in cells[: len(has)]] == list(has):
                    found.append(cells)
        if len(found) != 1:
            raise LookupError(f"nfl-{self.name}-v0.md: {len(found)} rows start with {has}")
        return found[0]

    def table(self, heading: str) -> list[list]:
        """The first table under a heading, without its header."""
        lines = iter(self.text.split(f"\n{heading}\n", 1)[1].splitlines())
        rows = []
        for line in lines:
            if line.startswith("|"):
                rows.append([cell(c) for c in line.strip("|").split("|")])
            elif rows:
                break
        return rows[2:]

    def said(self, pattern: str) -> float:
        """A number from a sentence."""
        found = re.findall(pattern, self.text)
        if len(found) != 1:
            raise LookupError(f"nfl-{self.name}-v0.md: {len(found)} matches for {pattern}")
        return number(found[0])


def collect() -> dict:
    win, agree = Note("win-probability"), Note("agreement")
    fourth, whole = Note("fourth-down-outcomes"), Note("whole-engine")
    strength, late = Note("team-strength"), Note("late-scores")

    every = win.row("Every first down")
    overtime = win.row("Overtime starts")
    against = {str(r[0]): r for r in win.table("### Against nflfastR")}
    test = {
        "first_downs": every[1],
        "games": every[2],
        "calibration": every[5],
        "calibration_by_chance": every[6],
        "models": {
            key: {"log_loss": against[name][1], "calibration": against[name][3]}
            for key, name in [("ours", "Ours"), ("vegas_wp", "`vegas_wp`"), ("wp", "`wp`")]
        },
        "behind_vegas_wp": against["`vegas_wp`"][4],
        "behind_wp": against["`wp`"][4],
        "overtime": {"games": overtime[2], "calibration": overtime[5], "by_chance": overtime[6]},
    }
    head_start = {
        "games": win.said(r"Log loss on 2022–23, ([\d,]+) games:"),
        "seeing_the_answers": win.row(
            "The recipe trained on 2022–23 as well, minus without",
        )[1],
        "even_terms": win.row("Our first model minus the recipe, both through 2021")[1],
    }

    def matched(r: list) -> dict:
        return {"calls": r[1], "same": r[2]}

    clear = agree.row("Clear")
    long = [agree.row("11 to 15"), agree.row("16 or more")]
    agreement = {
        "all": matched(agree.row("All")),
        "clear": {**matched(clear), "highest_cost": clear[4]},
        "close": matched(agree.row("Close")),
        "late_clear": agree.said(r"Only (\d+) calls between five and two minutes"),
        "long_gap": agree.said(r"nfl4th does,\*\* by about ([\d.]+) points"),
        "long": [
            {"to_go": r[0], "attempts": r[1], "model": r[2], "actual": r[3], "gap": r[4]}
            for r in long
        ],
        "apart": [
            {"spot": r[0], "plays": r[1], "ours": r[2], "nfl4th": r[3], "cost": r[4]}
            for r in agree.table("## The 25 clear disagreements")
        ],
    }

    go = fourth.row("Fourth downs", "1763")
    far = fourth.row("60 or more")
    chosen = whole.row("Every choice")
    outcomes = {
        "go": {
            "plays": go[1],
            "predicted_minus_actual": go[-1],
            "worth": fourth.said(r"of conversion is about ([\d.]+) points of value"),
        },
        "field_goal_60": {"kicks": far[1], "predicted": far[2], "actual": far[3]},
        "choices": {"fourth_downs": chosen[1], "said": chosen[2], "won": chosen[3]},
        "clear_share": whole.row("Clear")[1],
        "go_calls_that_flip": {"at_10_points_less": whole.said(r"At 10 points less, (\d+)% would")},
    }

    def step(note: Note, name: str, *has: str, at: int, what: str) -> dict:
        return {"tried": name, "note": f"nfl-{note.name}-v0.md", "scored_on": what} | {
            "change": note.row(*has)[at]
        }

    convert = "Conversions, 2010–23"
    winning = "Chance of winning, 2010–23"
    kicks = "Field goals, 2010–23"
    dropped = []
    form = strength.table("**Chance of winning, at first downs**")
    third = strength.table("**Converting on third and fourth down**")
    for rows, what in [(form, winning), (third, convert)]:
        for name, label in [("Ratings", "Team ratings"), ("Today's form", "Today's form")]:
            dropped.append(
                {
                    "tried": label,
                    "scored_on": what,
                    "change": next(r for r in rows if r[0] == name)[1],
                    "note": "nfl-team-strength-v0.md",
                }
            )
    dropped += [
        step(late, "A fix for late one-score games", "Both halves", at=1, what=winning),
        step(win, "The game total", "The game total", at=1, what=winning),
        step(win, "nfl4th's recipe instead of ours", "nfl4th's recipe alone", at=1, what=winning),
        step(fourth, "The individual kicker", "Plus the individual kicker", at=1, what=kicks),
        step(fourth, "Temperature", "Plus temperature", at=1, what=kicks),
        step(fourth, "Wind", "Plus wind", at=1, what=kicks),
    ]
    return {
        "test_2024_25": test,
        "head_start_2022_23": head_start,
        "agreement_2022_23": agreement,
        "outcomes": outcomes,
        "tried": dropped,
    }


def written() -> str:
    return json.dumps(collect(), indent=2, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    OUT.write_text(written())
    print(f"Wrote {OUT.relative_to(REPO)}")
