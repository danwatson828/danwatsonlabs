"""Who owns every NBA draft pick, 2027-2033, and on what terms: from Spotrac's future picks page.

Why Spotrac: it lists all 420 picks (30 teams x 7 drafts x 2 rounds) on one public page, each
with its current holder and the terms in a short, regular phrase ("Owed to SAS", "Rights: DAL,
CHA | If 1-2 | If 3-30", "More favorable of BKN and DAL to WAS then other to DET"). RealGM
refuses automated requests (HTTP 403, 2026-12-07), and Tankathon's team pages cover only the
next draft. See docs/data/draft-picks-source.md.

The page is fetched once, with a generic User-Agent, and cached under
pipelines/nba/.cache/picks (git-ignored). Pass --refresh to fetch it again.

Each pick's phrase is parsed into terms the rules engine can resolve once the draft order is
known (packages/cba-rules/src/draft.ts):

- own: the original team keeps it;
- owed: it goes to another team outright;
- split: by slot, e.g. DAL keeps 1-2 and CHA gets 3-30 (a protected pick);
- swap: a team may swap its pick for another's, sometimes only when that pick is in a range;
- pool: several teams' picks are ranked and handed out by rank ("more favorable of ...");
- frozen: kept, and can't be traded (second apron, CBA Art. VII §2(f));
- forfeited: taken away by the league;
- complex: terms this parser doesn't model. They keep the source text and a best-guess holder
  (the team it is owed to, else the original), flagged so the app says the value is rough.

Run: uv run python -m nba.picks_export [--refresh]
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import sys
from collections import defaultdict
from datetime import UTC, date, datetime
from pathlib import Path

URL = "https://www.spotrac.com/nba/draft/future"
SOURCE = "Spotrac, NBA future draft picks"
CACHE = Path(__file__).resolve().parent / ".cache" / "picks" / "spotrac_future.html"
OUT = Path(__file__).resolve().parents[2] / "data" / "nba" / "draft_picks.json"
USER_AGENT = "Mozilla/5.0 (compatible; nba-pipeline/1.0)"

TEAMS = [
    "ATL",
    "BOS",
    "BKN",
    "CHA",
    "CHI",
    "CLE",
    "DAL",
    "DEN",
    "DET",
    "GSW",
    "HOU",
    "IND",
    "LAC",
    "LAL",
    "MEM",
    "MIA",
    "MIL",
    "MIN",
    "NOP",
    "NYK",
    "OKC",
    "ORL",
    "PHI",
    "PHX",
    "POR",
    "SAC",
    "SAS",
    "TOR",
    "UTA",
    "WAS",
]
#: Misspellings in the source's phrases.
ALIASES = {"UTH": "UTA", "SAN": "SAS"}
TEAM = r"[A-Z]{3}"

ROW = re.compile(r'<tr>\s*<th scope="row" class="fp-team">.*?</tr>', re.S)
TOKEN = re.compile(
    r'<button type="button" class="fp-token ([^"]*)" data-dt-tip="([^"]*)" '
    r'data-dt-tip-note="([^"]*)"'
)
TIP = re.compile(r"^(\d{4}) ([A-Z]{3}) (1st|2nd)( \(own\))?$")


def fetch(refresh: bool = False) -> str:
    if CACHE.exists() and not refresh:
        return CACHE.read_text()
    import httpx

    r = httpx.get(URL, headers={"User-Agent": USER_AGENT}, follow_redirects=True, timeout=30)
    r.raise_for_status()
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(r.text)
    return r.text


def tokens(page: str) -> list[dict]:
    """Every pick token on the page: the team row it sits in, its classes, title and note."""
    out = []
    for row in ROW.findall(page):
        team = re.search(r"<span>([A-Z]{2,4})</span>", row).group(1)
        for cls, tip, note in TOKEN.findall(row):
            m = TIP.match(html.unescape(tip))
            if not m:
                raise ValueError(f"Unreadable pick title: {tip!r}")
            year, original, rnd, own = m.groups()
            out.append(
                {
                    "row": team,
                    "classes": cls.split(),
                    "year": int(year),
                    "round": 1 if rnd == "1st" else 2,
                    "original": original,
                    "own": bool(own),
                    "note": html.unescape(note),
                }
            )
    return out


def fix(team: str) -> str:
    return ALIASES.get(team, team)


VIA = re.compile(r"\s*\((?:via|or)\b[^()]*(?:\([^()]*\)[^()]*)*\)?\s*$")


def strip_via(s: str) -> str:
    """Drop trailing '(via ...)' provenance, which doesn't change who gets the pick."""
    prev = None
    while prev != s:
        prev = s
        s = VIA.sub("", s).strip()
    return s


RANGE = re.compile(r"^(\d+)(?:-(\d+))?$")


def parse_range(s: str) -> tuple[int, int] | None:
    m = RANGE.match(s.strip())
    if not m:
        return None
    lo = int(m.group(1))
    return lo, int(m.group(2) or lo)


POOL = re.compile(
    r"^(?P<q>most and least|most|more|least|less|second most|third most|two most|two least)"
    r" favorable (?:picks? )?of (?P<list>.+?)"
    r"(?: to (?P<to>[A-Z]{3}))?;?"
    r"(?: then (?:the )?(?:others?|the other) to (?P<rest>[A-Z]{3}(?:(?:,| and) [A-Z]{3})*))?$",
    re.I,
)
#: Which places in the ranked pool a phrase hands out: ("top", i) is the i-th most favorable
#: (0 = best pick), ("bottom", i) the i-th least favorable.
SELECTORS = {
    "most": [("top", 0)],
    "more": [("top", 0)],
    "least": [("bottom", 0)],
    "less": [("bottom", 0)],
    "second most": [("top", 1)],
    "third most": [("top", 2)],
    "two most": [("top", 0), ("top", 1)],
    "two least": [("bottom", 0), ("bottom", 1)],
    "most and least": [("top", 0), ("bottom", 0)],
}


def parse_members(s: str) -> list[dict] | None:
    parts = [p.strip() for p in re.split(r",\s*|\s+and\s+|\s+or\s+", s) if p.strip()]
    out = []
    for p in parts:
        m = re.fullmatch(rf"({TEAM})(?: (\d+-\d+))?", p)
        if not m:
            # "DAL HOU" (a missing comma) is two members.
            if re.fullmatch(rf"{TEAM}(?: {TEAM})+", p):
                out += [{"team": fix(t)} for t in p.split()]
                continue
            return None
        member = {"team": fix(m.group(1))}
        if m.group(2):
            lo, hi = parse_range(m.group(2))
            member["from"], member["to"] = lo, hi
        out.append(member)
    return out


def parse_pool(s: str) -> dict | None:
    m = POOL.match(strip_via(s))
    if not m:
        return None
    members = parse_members(m.group("list"))
    if not members or len(members) < 2:
        return None
    rest = re.split(r",\s*|\s+and\s+", m.group("rest")) if m.group("rest") else []
    return {
        "members": members,
        "selectors": SELECTORS[m.group("q").lower()],
        "to": fix(m.group("to")) if m.group("to") else None,
        "rest": [fix(t) for t in rest],
    }


SETTLED = re.compile(r"\s+if not already settled(?: with [A-Z]{3})?$")
CONVEYS = re.compile(
    rf"^If ({TEAM}) (does not convey|conveys) (?:1st|2nd) to ({TEAM}) (in|by) (\d{{4}})$"
)
SWAP = re.compile(rf"^(?:Or swap|or swap)(?: (\d+-\d+))? (?:with|for) ({TEAM})(?: (\d+-\d+))?$")
SWAP_HOLDER = re.compile(rf"\(via ({TEAM}) swap (?:for|with) ({TEAM})\)")
RIGHT_TO_SWAP = re.compile(rf"^({TEAM}) right to swap$")


def parse_pick(year: int, rnd: int, original: str, own_row: dict, others: list[dict]) -> dict:
    """The terms of one pick, from the original team's token and any other team's token."""
    note = own_row["note"]
    lines = [ln.strip() for ln in note.split("\n") if ln.strip()]
    head, body = lines[0], lines[1:]
    cls = own_row["classes"]
    holders = sorted({o["row"] for o in others})
    text = " · ".join(body) if body else head
    base = {"year": year, "round": rnd, "original": original, "text": text}

    if any("FORFEIT" in ln for ln in body):
        return {**base, "terms": {"type": "forfeited"}}
    if any("FROZEN PICK" in ln for ln in body):
        return {**base, "terms": {"type": "frozen"}}

    owed_to: list[str] = []
    if head.startswith("Owed to "):
        owed_to = [fix(t) for t in head[len("Owed to ") :].split(", ")]
    rest = [strip_via(ln) for ln in body if strip_via(ln)]

    def complex_(why: str) -> dict:
        guess = owed_to[0] if len(owed_to) == 1 else original
        return {**base, "terms": {"type": "complex", "holder": guess, "why": why}}

    # Owned outright, by its own team or another.
    if head == "Owned" and not rest:
        return {**base, "terms": {"type": "own"}}
    if "is-elsewhere" in cls and len(owed_to) == 1 and not rest:
        return {**base, "terms": {"type": "owed", "to": owed_to[0]}}

    rights: list[str] = []
    if rest and rest[0].startswith("Rights: "):
        rights = [fix(t) for t in rest[0][len("Rights: ") :].split(", ")]
        rest = rest[1:]
    elif len(owed_to) > 1:
        rights = owed_to

    # A pick split by slot: "Rights: DAL, CHA | If 1-2 | If 3-30".
    ifs = [r for r in rest if r.startswith("If ")]
    if ifs and len(ifs) == len(rest):
        ranges, condition = [], None
        simplified = False
        for ln in ifs:
            # "If 1-5 if not already settled with OKC or 1-5 if DEN conveys 1st to OKC by 2027":
            # keep the rolling protection, drop the alternative about another obligation.
            alt = re.match(r"^(If .+? if not already settled(?: with [A-Z]{3})?) or .+$", ln)
            if alt:
                ln, simplified = alt.group(1), True
            cond = CONVEYS.match(ln)
            if cond:
                if condition:
                    return complex_("two conditions")
                who, verb, to, _, yr = cond.groups()
                condition = {
                    "on": {"year": int(yr), "original": fix(who), "to": fix(to)},
                    "conveyed": verb == "conveys",
                }
                continue
            settled = bool(SETTLED.search(ln))
            r = parse_range(SETTLED.sub("", ln)[3:])
            if not r:
                return complex_(f"unread condition: {ln}")
            ranges.append({"from": r[0], "to": r[1], "rollover": settled})
        if condition and not ranges:
            # Unprotected, but only if an earlier pick did (not) convey.
            if len(rights) != 2:
                return complex_("conditional pick without two rights holders")
            return {
                **base,
                "terms": {
                    "type": "conditional",
                    "to": rights[1],
                    "if": condition,
                },
            }
        if condition:
            return complex_("range and condition")
        if len(rights) == len(ranges) and rights:
            split = [
                {"team": t, "from": r["from"], "to": r["to"]}
                for t, r in zip(rights, ranges, strict=True)
            ]
            out = {"type": "split", "split": split}
            if any(r["rollover"] for r in ranges):
                out["unlessSettled"] = True
            if simplified:
                out["simplified"] = True
            return {**base, "terms": out}
        if len(ranges) == 1 and len(owed_to) == 1:
            r = ranges[0]
            split = [{"team": owed_to[0], "from": r["from"], "to": r["to"]}]
            return {**base, "terms": {"type": "split", "split": split}}
        return complex_("ranges don't match the rights holders")

    # A swap: "Swap rights | Rights: BKN, HOU | Or swap with HOU (via HOU swap for BKN)".
    raw = " ".join(body)
    who = SWAP_HOLDER.search(raw)
    swap_lines = [r for r in rest if SWAP.match(r) or RIGHT_TO_SWAP.match(r)]
    protect = [r for r in rest if parse_range(r[3:] if r.startswith("If ") else "x")]
    if swap_lines and len(swap_lines) + len(protect) == len(rest) and len(rights) == 2:
        sm = SWAP.match(swap_lines[0])
        holder = None
        if who:
            holder = fix(who.group(1))
        elif RIGHT_TO_SWAP.match(swap_lines[0]):
            holder = fix(RIGHT_TO_SWAP.match(swap_lines[0]).group(1))
        if holder not in rights:
            return complex_("swap without a clear holder")
        other = rights[1] if holder == rights[0] else rights[0]
        rng = None
        if sm:
            rng = parse_range(sm.group(1) or sm.group(3) or "x")
        if protect:
            # "If 1 | Or swap 2-30 with SAS": the protected range is the complement.
            p = parse_range(protect[0][3:])
            if p and p[0] == 1:
                rng = (p[1] + 1, 60 if rnd == 2 else 30)
        terms = {"type": "swap", "holder": holder, "with": other}
        if rng:
            # The range limits the pick the holder swaps *for*.
            terms["from"], terms["to"] = rng
        return {**base, "terms": terms}

    # A pool: "Least favorable of MIL and NOP then other to NOP".
    if len(rest) == 1:
        pool = parse_pool(rest[0])
        if pool and original not in {m["team"] for m in pool["members"]}:
            return complex_("terms name other teams' picks")
        if pool:
            if pool["to"]:
                gets = pool["to"]
            elif len(owed_to) == 1:
                gets = owed_to[0]
            elif "is-own" in cls and not holders:
                gets = original
            elif len(holders) == 1 and "is-own" in cls and "is-conditional" in cls:
                gets = None
            else:
                gets = None
            return {
                **base,
                "terms": {
                    "type": "pool",
                    "members": pool["members"],
                    "statement": {
                        "selectors": [list(s) for s in pool["selectors"]],
                        "team": gets,
                        "rest": pool["rest"],
                    },
                },
            }
    return complex_("terms not modeled")


def size_of(n_members: int, selectors: list[list]) -> list[int]:
    """Positions (0 = best) the selectors name in a pool of n members."""
    out = []
    for side, i in selectors:
        out.append(i if side == "top" else n_members - 1 - i)
    return out


def consolidate_pools(picks: list[dict]) -> None:
    """Merge each pool's statements into one assignment of ranked places to teams.

    Every pick in a pool describes what one team gets ("least favorable ... to PHX"). Together
    they should name a team for every place; if they don't, or two teams claim one place, every
    pick in the pool is marked complex.
    """
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for p in picks:
        t = p["terms"]
        if t["type"] == "pool":
            key = (p["year"], p["round"], tuple(sorted(m["team"] for m in t["members"])))
            groups[key].append(p)
    for (year, rnd, teams), group in groups.items():
        members: dict[str, dict] = {}
        for p in group:
            for m in p["terms"]["members"]:
                prev = members.get(m["team"])
                if prev is None or "from" in m:
                    members[m["team"]] = m
        n = len(members)
        place: dict[int, str] = {}
        conflict = None
        statements = [p["terms"]["statement"] for p in group]
        for s in statements:
            if s["team"] is None:
                continue
            for pos in size_of(n, s["selectors"]):
                if place.get(pos, s["team"]) != s["team"]:
                    conflict = f"place {pos + 1} claimed twice"
                place[pos] = s["team"]
        # Fill the rest from "then other(s) to ..." when it leaves one choice.
        for _ in range(n):
            for s in statements:
                left = [i for i in range(n) if i not in place]
                named = set(place.values())
                rest = [t for t in s["rest"] if t not in named or s["rest"].count(t) > 1]
                if s["team"] is not None and len(set(s["rest"])) == 1 and left:
                    for i in left:
                        place[i] = s["rest"][0]
                elif len(left) == 1 and len(rest) == 1:
                    place[left[0]] = rest[0]
        left = [i for i in range(n) if i not in place]
        unnamed = [t for t in members if t not in place.values()]
        if len(left) == 1 and len(unnamed) == 1:
            # Every other team's place is named, so the last team gets the last place.
            place[left[0]] = unnamed[0]
        missing = [i for i in range(n) if i not in place]
        pool_id = f"{year}-{rnd}-{'-'.join(teams)}"
        if conflict or missing:
            why = conflict or f"no team named for place {missing[0] + 1}"
            for p in group:
                owed = p["text"].startswith("Owed to")
                p["terms"] = {"type": "complex", "holder": p.get("_owed") or p["original"]}
                p["terms"]["why"] = f"pool: {why}"
                del owed
            continue
        assign = [{"place": i + 1, "team": place[i]} for i in range(n)]
        for p in group:
            p["terms"] = {
                "type": "pool",
                "pool": pool_id,
                "members": [members[t] for t in sorted(members)],
                "assign": assign,
            }


def mirror_swaps(picks: list[dict]) -> None:
    """A swap is one deal over two picks; if one side names who holds it, so does the other."""
    by_key = {(p["year"], p["round"], p["original"]): p for p in picks}
    for p in picks:
        t = p["terms"]
        if t["type"] != "swap":
            continue
        other = by_key[
            (p["year"], p["round"], t["with"] if t["holder"] == p["original"] else t["holder"])
        ]
        if other["terms"]["type"] == "complex":
            other["terms"] = {**t, "mirrored": True}


def absorb_members(picks: list[dict]) -> None:
    """A pick whose own phrase didn't parse joins a settled pool it belongs to.

    "If 6-30 then two most favorable of CLE, MIN 6-30 and UTA": MIN keeps 1-5 because a member
    with a range stays with its team outside the range.
    """
    pools: dict[tuple, dict] = {}
    for p in picks:
        t = p["terms"]
        if t["type"] == "pool":
            pools[(p["year"], p["round"], t["pool"])] = t
    for p in picks:
        if p["terms"]["type"] != "complex":
            continue
        for (year, rnd, _), t in pools.items():
            teams = {m["team"] for m in t["members"]}
            mentioned = set(re.findall(TEAM, p["text"].replace("Rights: ", "")))
            if (
                (year, rnd) == (p["year"], p["round"])
                and p["original"] in teams
                and teams <= mentioned
            ):
                p["terms"] = {**t, "absorbed": True}
                break


def build(page: str, as_of: str) -> dict:
    toks = tokens(page)
    by_pick: dict[tuple, list[dict]] = defaultdict(list)
    for t in toks:
        by_pick[(t["year"], t["round"], t["original"])].append(t)
    years = sorted({k[0] for k in by_pick})
    picks = []
    for year in years:
        for rnd in (1, 2):
            for team in TEAMS:
                group = by_pick.get((year, rnd, team), [])
                own = [t for t in group if t["own"]]
                if len(own) != 1:
                    raise ValueError(f"{year} {team} round {rnd}: {len(own)} own tokens")
                others = [t for t in group if not t["own"]]
                p = parse_pick(year, rnd, team, own[0], others)
                head = own[0]["note"].split("\n")[0]
                if head.startswith("Owed to ") and "," not in head:
                    p["_owed"] = fix(head[len("Owed to ") :])
                p["holders"] = sorted({team, *(o["row"] for o in others)})
                picks.append(p)
    consolidate_pools(picks)
    mirror_swaps(picks)
    absorb_members(picks)
    for p in picks:
        p.pop("_owed", None)
    return {
        "source": SOURCE,
        "sourceUrl": URL,
        "asOf": as_of,
        "exportedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sha256": hashlib.sha256(page.encode()).hexdigest(),
        "years": years,
        "picks": picks,
    }


def main(argv: list[str]) -> None:
    page = fetch(refresh="--refresh" in argv)
    as_of = date.fromtimestamp(CACHE.stat().st_mtime).isoformat()
    data = build(page, as_of)
    kinds: dict[str, int] = defaultdict(int)
    for p in data["picks"]:
        kinds[f"r{p['round']} {p['terms']['type']}"] += 1
    OUT.write_text(json.dumps(data, indent=1) + "\n")
    print(f"Wrote {len(data['picks'])} picks to {OUT}")
    for k in sorted(kinds):
        print(f"  {k}: {kinds[k]}")


if __name__ == "__main__":
    main(sys.argv[1:])
