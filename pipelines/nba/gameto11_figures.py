"""Game to 11: the figures in the case study and the eval write-ups.

Every figure is an SVG drawn from data in the repo, 400 px wide so it reads on a phone, in the
site's colors (packages/ui/src/styles/globals.css). They live in apps/web/public/projects/gameto11/,
where the site serves them and the docs link to them.

Inputs:
- data/gameto11/validation.json and sensitivity.json (committed);
- data/gameto11/players/*.json (committed);
- the per-player report the validation test writes (not committed, it's 2,000 simulations):
  cd packages/gameto11-engine && VALIDATION_REPORT=<file> npx vitest run src/validation.test.ts

Usage: uv run python -m nba.gameto11_figures <report.json>
"""

from __future__ import annotations

import json
import math
import sys
from html import escape
from pathlib import Path

from nba.gameto11_export import DATA

OUT = DATA.parent.parent / "apps" / "web" / "public" / "projects" / "gameto11"

# Site tokens.
BG, LINE, INK, BODY, SUBTLE = "#ffffff", "#e5e7eb", "#111827", "#374151", "#6b7280"
SLOT, ACCENT, ACCENT_SOFT, LOW = "#f3f4f6", "#2f4bff", "#eef0ff", "#c2410c"
GRAY = "#c4c8cf"  # de-emphasis (slot border)
TIERS = {"pinned": "#2f4bff", "nudged": "#6377ff", "free": "#9aa8ff"}  # validated ordinal ramp
W = 400
FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"

TYPE_NAMES = ["Shot-makers", "Rim bigs", "Attacking guards", "All-around frontcourt"]
TYPE_SHORT = ["Shooters", "Rim bigs", "Guards", "Frontcourt"]
COLS = ["Shoot", "Rim", "Guard", "Front"]


def text_width(s: str, size: float) -> float:
    return 0.52 * size * len(s)


def wrap(s: str, size: float, width: float) -> list[str]:
    out, line = [], ""
    for word in s.split():
        trial = f"{line} {word}".strip()
        if line and text_width(trial, size) > width:
            out.append(line)
            line = word
        else:
            line = trial
    return [*out, line] if line else out


class Svg:
    def __init__(self, height: float, title: str, subtitle: str = "", alt: str = ""):
        self.h = height
        self.alt = alt or title
        self.parts: list[str] = []
        self.y = 26
        self.text(14, self.y, title, 15, INK, weight=650)
        for line in wrap(subtitle, 11.5, W - 28):
            self.y += 16
            self.text(14, self.y, line, 11.5, SUBTLE)
        self.y += 18

    def text(
        self, x, y, s, size=12, color=BODY, anchor="start", weight=None, italic=False, halo=False
    ):
        w = f' font-weight="{weight}"' if weight else ""
        it = ' font-style="italic"' if italic else ""
        h = f' stroke="{BG}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"'
        self.parts.append(
            f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{color}" '
            f'text-anchor="{anchor}"{w}{it}{h if halo else ""}>{escape(str(s))}</text>'
        )

    def rect(self, x, y, w, h, fill, stroke="none", rx=0, tip="", dash=False, sw=1):
        d = ' stroke-dasharray="4 3"' if dash else ""
        t = f"<title>{escape(tip)}</title>" if tip else ""
        self.parts.append(
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{max(w, 0):.1f}" height="{max(h, 0):.1f}" '
            f'rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}>{t}</rect>'
        )

    def line(self, x1, y1, x2, y2, color=LINE, width=1, dash=False):
        d = ' stroke-dasharray="3 3"' if dash else ""
        self.parts.append(
            f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" '
            f'stroke-width="{width}"{d}/>'
        )

    def circle(self, x, y, r, fill, stroke=BG, sw=1, tip="", opacity=1.0):
        t = f"<title>{escape(tip)}</title>" if tip else ""
        o = f' fill-opacity="{opacity}"' if opacity < 1 else ""
        self.parts.append(
            f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}"{o} stroke="{stroke}" '
            f'stroke-width="{sw}">{t}</circle>'
        )

    def path(self, d, color, width=2, fill="none", dash=False):
        ds = ' stroke-dasharray="5 4"' if dash else ""
        self.parts.append(
            f'<path d="{d}" fill="{fill}" stroke="{color}" stroke-width="{width}" '
            f'stroke-linejoin="round" stroke-linecap="round"{ds}/>'
        )

    def arrow(self, x1, y1, x2, y2, color=SUBTLE, dash=False):
        self.line(x1, y1, x2, y2 - 6, color, 1.5, dash)
        self.parts.append(
            f'<path d="M{x2 - 4.5:.1f},{y2 - 7:.1f} L{x2:.1f},{y2:.1f} '
            f'L{x2 + 4.5:.1f},{y2 - 7:.1f}" '
            f'fill="none" stroke="{color}" stroke-width="1.5" stroke-linecap="round"/>'
        )

    def note(self, s: str, size=10.5):
        self.text(14, self.h - 12, s, size, SUBTLE)

    def save(self, name: str) -> Path:
        body = "\n".join(self.parts)
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {self.h:.0f}" '
            f'width="{W}" height="{self.h:.0f}" font-family="{FONT}" role="img" '
            f'aria-label="{escape(self.alt)}">\n<title>{escape(self.alt)}</title>\n'
            f'<rect x="0.5" y="0.5" width="{W - 1}" height="{self.h - 1:.0f}" rx="10" '
            f'fill="{BG}" stroke="{LINE}"/>\n{body}\n</svg>\n'
        )
        OUT.mkdir(parents=True, exist_ok=True)
        path = OUT / f"{name}.svg"
        path.write_text(svg)
        return path


def mix(a: str, b: str, t: float) -> str:
    """Linear blend of two hex colors."""
    t = min(max(t, 0.0), 1.0)
    ca = [int(a[i : i + 2], 16) for i in (1, 3, 5)]
    cb = [int(b[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(ca, cb, strict=True))


# ---------------------------------------------------------------------------------------------
# Diagrams


def box_height(w, lines, size=11) -> float:
    wrapped = [w2 for line in lines for w2 in wrap(line, size, w - 20)]
    return 26 + 15 * len(wrapped) + (4 if wrapped else -6)


def box(s: Svg, x, y, w, title, lines, fill=SLOT, stroke=LINE, title_color=INK, size=11, h=None):
    """A rounded box with a bold title and wrapped lines; returns its height."""
    wrapped = [w2 for line in lines for w2 in wrap(line, size, w - 20)]
    h = h or box_height(w, lines, size)
    s.rect(x, y, w, h, fill, stroke, rx=8)
    s.text(x + 10, y + 18, title, 12, title_color, weight=650)
    for i, line in enumerate(wrapped):
        s.text(x + 10, y + 35 + 15 * i, line, size, BODY)
    return h


def data_flow() -> Path:
    s = Svg(
        585,
        "From box scores to a game",
        "Where the data comes from and what happens to it. Nothing in the app calls a server.",
    )
    top = s.y
    left = ["Every game, 1946-47 to 2025-26", "BallDontLie API, kept in my NBA database"]
    right = ["Wingspan, speed, strength, signature moves", "17 players, a source on every row"]
    h1 = max(box_height(180, left), box_height(180, right))
    box(s, 14, top, 180, "NBA box scores", left, h=h1)
    box(s, 206, top, 180, "Scouting file", right, h=h1)
    y = top + h1 + 22
    s.arrow(104, top + h1, 104, y)
    s.arrow(296, top + h1, 296, y)
    h2 = box(
        s,
        14,
        y,
        372,
        "Pipeline · Python",
        [
            "1. Rate every skill against the player's own era (z-scores)",
            "2. Fill stats old box scores skipped: ridge + nearest neighbors + boosted trees",
            "3. Check position labels with a classifier",
            "→ one JSON file per player, 2,121 players with 200+ games",
        ],
        fill=ACCENT_SOFT,
        stroke="#c7ceff",
    )
    y2 = y + h2 + 22
    s.arrow(200, y + h2, 200, y2)
    h3 = box(
        s,
        14,
        y2,
        372,
        "Engine · TypeScript",
        [
            "Play a possession step by step, one seeded roll each (next figure)",
            "Play 10,000 games → the win probability",
            "Even out one trait at a time and replay → the reason",
        ],
        fill=ACCENT_SOFT,
        stroke="#c7ceff",
    )
    y3 = y2 + h3 + 22
    s.arrow(200, y2 + h3, 200, y3)
    h4 = box(
        s, 14, y3, 372, "App · Next.js", ["Animates one game from its log. Same link, same game."]
    )
    y4 = y3 + h4 + 16
    h5 = box(
        s,
        14,
        y4,
        372,
        "Held out for checking only",
        ["Hall of Fame list · 1983–90 stats hidden and refilled · random settings"],
        fill=BG,
        stroke=GRAY,
        title_color=SUBTLE,
    )
    s.h = y4 + h5 + 14
    return s.save("data-flow")


def possession() -> Path:
    steps = [
        ("Check", "Ball at the top of the key. Every move starts off the dribble."),
        ("Turnover?", "About 8% for an average pair. A weak handle loses more."),
        ("Pick a move", "From his real shot mix, leaning toward what works on this defender."),
        ("How open?", "Open, contested or smothered. Quickness, handle and length shift it."),
        ("Block?", "Mostly at the rim: rim protection and leap."),
        (
            "Make?",
            "Base rate for the move + skill vs his era + openness + size edge"
            " + game-day form + intangibles",
        ),
        ("Foul?", "No free throws: the offense keeps the ball."),
        ("Rebound", "On a miss. The offense gets about a quarter of them."),
    ]
    s = Svg(
        640,
        "What the model is: one possession",
        "After the check, each step is one seeded roll, logged with the odds behind it. A game"
        " is possessions until someone reaches 11, winning by 2.",
    )
    y = s.y
    for i, (name, detail) in enumerate(steps):
        lines = wrap(detail, 11, 238)
        h = 18 + 15 * len(lines)
        key = name in ("Make?",)
        s.rect(14, y, 372, h, ACCENT_SOFT if key else SLOT, "#c7ceff" if key else LINE, rx=8)
        s.circle(31, y + h / 2, 10, ACCENT if key else INK, BG, 0)
        s.text(31, y + h / 2 + 4, str(i + 1), 11, BG, "middle", 700)
        s.text(50, y + h / 2 + 4, name, 12, INK, weight=650)
        for j, line in enumerate(lines):
            s.text(138, y + 15 + 15 * j + (h - 18 - 15 * len(lines)) / 2 + 2, line, 11, BODY)
        y += h
        if i < len(steps) - 1:
            s.arrow(31, y, 31, y + 12)
            y += 12
    y += 26
    s.text(14, y, "Exits", 12, INK, weight=650)
    exits = [
        "Turnover, block or defensive rebound → the other player clears it and attacks.",
        "Make → points (1 inside the arc, 2 from three), then the scorer checks it again.",
    ]
    for line in exits:
        for w2 in wrap(line, 11, 360):
            y += 15
            s.text(14, y, w2, 11, BODY)
    y += 26
    s.rect(14, y - 16, 372, 46, BG, GRAY, rx=8, dash=True)
    s.text(24, y + 1, "10,000 games, half with each player starting →", 11, BODY)
    s.text(24, y + 17, "the win probability, and the game you watch is one of them", 11, BODY)
    s.h = y + 46
    return s.save("possession")


# ---------------------------------------------------------------------------------------------
# Data


COVERAGE = {  # model spec section 4: share of player-games with each stat, NBA Analytics snapshot
    "eras": ["1946–51", "1951–62", "1962–73", "1973–79", "1979–83", "1983 on"],
    "rows": [
        ("Free throws tried", [92, 100, 100, 100, 100, 100]),
        ("Shots tried", [9, 44, 89, 97, 99, 100]),
        ("Minutes", [0, 20, 73, 94, 99, 100]),
        ("Rebounds", [1, 40, 90, 98, 99, 100]),
        ("Assists", [6, 31, 82, 97, 99, 100]),
        ("Off./def. boards", [0, 0, 0, 50, 56, 100]),
        ("Steals", [0, 0, 0, 59, 69, 100]),
        ("Blocks", [0, 0, 0, 62, 83, 100]),
        ("Turnovers", [0, 0, 0, 21, 68, 100]),
        ("Threes tried", [None, None, None, None, 88, 100]),
    ],
}


def coverage() -> Path:
    rows = COVERAGE["rows"]
    s = Svg(
        0,
        "What box scores recorded, by era",
        "Share of player-games with each stat. Points and made shots are there in every era."
        " The gaps get filled by a model.",
    )
    left, cw, ch = 118, 44, 24
    top = s.y + 14
    for j, era in enumerate(COVERAGE["eras"]):
        s.text(left + cw * j + cw / 2, top - 6, era, 10, SUBTLE, "middle")
    for i, (name, vals) in enumerate(rows):
        y = top + ch * i
        s.text(left - 8, y + 16, name, 11.5, BODY, "end")
        for j, v in enumerate(vals):
            x = left + cw * j
            if v is None:
                s.rect(x + 1, y + 1, cw - 2, ch - 2, BG, LINE, rx=3)
                s.text(x + cw / 2, y + 16, "no line", 9, SUBTLE, "middle")
                continue
            fill = mix(SLOT, ACCENT, v / 100)
            s.rect(
                x + 1, y + 1, cw - 2, ch - 2, fill, rx=3, tip=f"{name}, {COVERAGE['eras'][j]}: {v}%"
            )
            s.text(x + cw / 2, y + 16, f"{v}%", 10.5, BG if v >= 55 else BODY, "middle", 600)
    s.h = top + ch * len(rows) + 30
    s.note("Source: my NBA database, regular season, checked 2026-12-08.")
    return s.save("coverage")


# ---------------------------------------------------------------------------------------------
# Validation


STAT_NAMES = {
    "oreb": "Off. rebounds",
    "dreb": "Def. rebounds",
    "usage": "Usage",
    "blk": "Blocks",
    "pf": "Fouls",
    "tov_ratio": "Turnovers",
    "ft_pct": "FT %",
    "stl": "Steals",
    "two_pct": "2-point %",
    "ft_rate": "FT rate",
}


def imputation(v: dict) -> Path:
    imp = v["imputation"]
    stats = sorted(
        imp, key=lambda k: imp[k]["ridge"]["rmse"] - imp[k]["ridgePlusCorrection"]["rmse"]
    )
    stats.reverse()
    s = Svg(
        0,
        "Filling in missing stats",
        "Held-out error, 5 folds by player, 12,660 seasons since 1983. Left: all players."
        " Right: the 2% most extreme, where a plain average drags stars toward the middle.",
    )
    left, row = 86, 22
    ax, aw = 92, 136  # panel A: rmse 0.3 .. 1.0
    bx, bw = 248, 140  # panel B: bias -0.25 .. +0.2
    top = s.y + 26
    s.text(ax, top - 14, "Error (sd)", 11, INK, weight=650)
    s.text(bx, top - 14, "Bias on the extremes", 11, INK, weight=650)
    xa = lambda r: ax + aw * (r - 0.3) / 0.7  # noqa: E731
    xb = lambda b: bx + bw * (b + 0.25) / 0.45  # noqa: E731
    n = len(stats)
    for t in (0.4, 0.6, 0.8, 1.0):
        s.line(xa(t), top - 4, xa(t), top + row * n, LINE)
        s.text(xa(t), top + row * n + 13, f"{t:.1f}", 10, SUBTLE, "middle")
    for t in (-0.2, -0.1, 0, 0.1, 0.2):
        s.line(xb(t), top - 4, xb(t), top + row * n, INK if t == 0 else LINE)
        s.text(xb(t), top + row * n + 13, f"{t:+.1f}" if t else "0", 10, SUBTLE, "middle")
    for i, k in enumerate(stats):
        y = top + row * i + row / 2
        s.text(left, y + 4, STAT_NAMES[k], 11, BODY, "end")
        r0, r1 = imp[k]["ridge"]["rmse"], imp[k]["ridgePlusCorrection"]["rmse"]
        s.line(xa(r0), y, xa(r1), y, GRAY, 2)
        s.circle(xa(r0), y, 4, SUBTLE, tip=f"{STAT_NAMES[k]}: ridge {r0}")
        s.circle(xa(r1), y, 4.5, ACCENT, tip=f"{STAT_NAMES[k]}: corrected {r1}")
        b0, b1 = imp[k]["average"]["tailBias"], imp[k]["ridgePlusCorrection"]["tailBias"]
        s.circle(xb(b0), y, 4, LOW, tip=f"{STAT_NAMES[k]}: plain average {b0}")
        s.circle(xb(b1), y, 4.5, ACCENT, tip=f"{STAT_NAMES[k]}: corrected {b1}")
    s.text(xb(0) - 4, top + row * n + 27, "← toward average", 9.5, SUBTLE, "end")
    s.text(xb(0) + 4, top + row * n + 27, "past it →", 9.5, SUBTLE)
    y = top + row * n + 48
    s.circle(20, y - 4, 4, SUBTLE)
    s.text(28, y, "Ridge alone", 11, BODY)
    s.circle(108, y - 4, 4, LOW)
    s.text(116, y, "Plain average of 3 models", 11, BODY)
    s.circle(276, y - 4, 4.5, ACCENT)
    s.text(284, y, "Ridge + correction", 11, BODY)
    s.h = y + 14
    return s.save("imputation")


def held_out(v: dict) -> Path:
    h = v["heldOutEra"]
    stats = sorted(h, key=lambda k: h[k]["within1sd"])
    s = Svg(
        0,
        "Are the error bars honest? A hidden era",
        "1983–90 stats hidden, refilled from a model fit on 1991 on. Share of true values"
        " inside the stated ±1 sd. A normal error puts 68% there.",
    )
    left, row = 96, 21
    x0, x1 = 104, 370
    lo, hi = 0.5, 0.9
    x = lambda p: x0 + (x1 - x0) * (p - lo) / (hi - lo)  # noqa: E731
    top = s.y + 10
    n = len(stats)
    for t in (0.5, 0.6, 0.7, 0.8, 0.9):
        s.line(x(t), top - 2, x(t), top + row * n, LINE)
        s.text(x(t), top + row * n + 13, f"{t:.0%}", 10, SUBTLE, "middle")
    s.line(x(0.68), top - 8, x(0.68), top + row * n, INK, 1.5, dash=True)
    s.text(x(0.68) + 4, top - 2, "68% target", 10, INK)
    for i, k in enumerate(stats):
        y = top + row * i + row / 2 + 4
        p = h[k]["within1sd"]
        s.text(left, y + 4, STAT_NAMES[k], 11, BODY, "end")
        s.line(x(lo), y, x(p), y, LINE, 1)
        s.circle(x(p), y, 5, ACCENT, tip=f"{STAT_NAMES[k]}: {p:.0%} inside, n {h[k]['n']}")
        s.text(x(p) + 9, y + 4, f"{p:.0%}", 10.5, BODY)
    s.h = top + row * n + 40
    s.note("Above 68%: the ranges are a little wide, which is the safe side.")
    return s.save("held-out-era")


def _style_points(v: dict):
    """PCA of the space the types were clustered in (gameto11_validate.style_matrix)."""
    import numpy as np
    from sklearn.decomposition import PCA

    from nba.gameto11_validate import style_matrix

    slugs = sorted(s for s, p in v["players"].items() if p.get("type") is not None)
    players = [json.loads((DATA / "players" / f"{s}.json").read_text()) for s in slugs]
    x, names = style_matrix(players)
    pca = PCA(n_components=2, random_state=0).fit(x)
    xy = pca.transform(x)
    # Point the axes the readable way: bigs to the right, defenders up.
    load = dict(zip(names, pca.components_[0], strict=True))
    if load["height"] < 0:
        xy[:, 0] *= -1
        pca.components_[0] *= -1
    load2 = dict(zip(names, pca.components_[1], strict=True))
    if load2["onBallDefense"] < 0:
        xy[:, 1] *= -1
        pca.components_[1] *= -1
    types = np.array([v["players"][s]["type"] for s in slugs])
    return slugs, xy, types, pca, names


# Hand placement for names that would collide: (anchor, dx, dy).
PLACE = {
    "bird": ("end", -6, 4),
    "durant": ("start", 6, 8),
    "lebron": ("end", -6, -4),
    "hakeem": ("start", 6, -5),
    "jokic": ("start", 6, 12),
}


def player_types(v: dict) -> Path:
    slugs, xy, types, pca, names = _style_points(v)
    sizes = {t["id"]: t["size"] for t in v["types"]["types"]}
    stars = {
        0: ["curry", "bird", "durant"],
        1: ["shaq", "giannis", "bill-russell"],
        2: ["jordan", "allen-iverson", "john-stockton"],
        3: ["lebron", "hakeem", "jokic"],
    }
    display = {
        "curry": "Curry",
        "bird": "Bird",
        "durant": "Durant",
        "shaq": "Shaq",
        "giannis": "Giannis",
        "bill-russell": "Russell",
        "jordan": "Jordan",
        "allen-iverson": "Iverson",
        "john-stockton": "Stockton",
        "lebron": "LeBron",
        "hakeem": "Hakeem",
        "jokic": "Jokić",
    }
    ev = pca.explained_variance_ratio_
    s = Svg(
        0,
        "Four player types, found by k-means",
        f"{len(slugs):,} players by era-relative skills and size, flattened to two axes"
        f" (PCA, {ev[0]:.0%} and {ev[1]:.0%} of the spread). Each panel shows one type.",
    )
    pw, ph, gap = 180, 150, 12
    lo_x, hi_x = float(xy[:, 0].min()), float(xy[:, 0].max())
    lo_y, hi_y = float(xy[:, 1].min()), float(xy[:, 1].max())
    top = s.y + 4
    idx = {sl: i for i, sl in enumerate(slugs)}
    for t in range(4):
        px = 14 + (pw + gap) * (t % 2)
        py = top + (ph + 34) * (t // 2)
        s.text(px, py + 12, f"{TYPE_NAMES[t]} · {sizes[t]}", 12, INK, weight=650)
        oy = py + 20
        s.rect(px, oy, pw, ph, BG, LINE, rx=4)

        def to(p, px=px, oy=oy):
            return (
                px + 6 + (pw - 12) * (p[0] - lo_x) / (hi_x - lo_x),
                oy + ph - 6 - (ph - 12) * (p[1] - lo_y) / (hi_y - lo_y),
            )

        for i in range(len(slugs)):
            if types[i] != t:
                cx, cy = to(xy[i])
                s.circle(cx, cy, 1.4, GRAY, "none", 0, opacity=0.6)
        for i in range(len(slugs)):
            if types[i] == t:
                cx, cy = to(xy[i])
                s.circle(cx, cy, 1.8, ACCENT, "none", 0, opacity=0.55)
        for sl in stars[t]:
            cx, cy = to(xy[idx[sl]])
            s.circle(cx, cy, 3.6, INK, BG, 1.2)
            name = display[sl]
            anchor = "end" if cx > px + pw * 0.62 else "start"
            dx, dy = (-6 if anchor == "end" else 6), 4
            anchor, dx, dy = PLACE.get(sl, (anchor, dx, dy))
            s.text(cx + dx, cy + dy, name, 10.5, INK, anchor, 650, halo=True)
    y = top + 2 * (ph + 34) + 6
    s.text(14, y, "→ bigger, more boards and rim protection", 10.5, SUBTLE)
    s.text(14, y + 15, "↑ more hands and on-ball defense", 10.5, SUBTLE)
    s.h = y + 30
    return s.save("player-types")


def type_matrix(report: dict) -> Path:
    t = report["types"]
    s = Svg(
        0,
        "Who wins by style?",
        "Row type's win rate against the column type, 60 pairs a cell. Random pairs mix"
        " quality into style. Matched within 0.25 logits of strength, style alone is left.",
    )
    labels = TYPE_SHORT
    cell, left = 38, 78
    top = s.y + 34
    for k, (grid, name) in enumerate([(t["random"], "Random pairs"), (t["matched"], "Matched")]):
        ox = left + k * (cell * 4 + 12)
        s.text(ox + cell * 2, top - 26, name, 12, INK, "middle", 650)
        for j, col in enumerate(COLS):
            s.text(ox + cell * j + cell / 2, top - 8, col, 10, SUBTLE, "middle")
        for i, row in enumerate(grid):
            if k == 0:
                s.text(left - 6, top + cell * i + cell / 2 + 4, labels[i], 11, BODY, "end")
            for j, p in enumerate(row):
                x, y = ox + cell * j, top + cell * i
                if i == j:
                    s.rect(x + 1, y + 1, cell - 2, cell - 2, BG, LINE, rx=3)
                    continue
                d = (p - 0.5) / 0.2
                fill = mix(SLOT, ACCENT, d) if d >= 0 else mix(SLOT, LOW, -d)
                s.rect(
                    x + 1,
                    y + 1,
                    cell - 2,
                    cell - 2,
                    fill,
                    rx=3,
                    tip=f"{labels[i]} vs {labels[j]}: {p:.0%}",
                )
                s.text(
                    x + cell / 2,
                    y + cell / 2 + 4,
                    f"{p:.0%}",
                    11,
                    BG if abs(d) > 0.55 else INK,
                    "middle",
                    600,
                )
    y = top + cell * 4 + 22
    s.rect(14, y - 10, 12, 12, mix(SLOT, ACCENT, 1), rx=2)
    s.text(30, y, "row type wins more", 11, BODY)
    s.rect(160, y - 10, 12, 12, mix(SLOT, LOW, 1), rx=2)
    s.text(176, y, "row type wins less", 11, BODY)
    s.h = y + 18
    return s.save("type-matrix")


def _roc(scores, labels):
    order = sorted(range(len(scores)), key=lambda i: -scores[i])
    pos = sum(labels)
    neg = len(labels) - pos
    tp = fp = 0
    pts = [(0.0, 0.0)]
    for i in order:
        if labels[i]:
            tp += 1
        else:
            fp += 1
        pts.append((fp / neg, tp / pos))
    return pts


def hall_of_fame(v: dict, report: dict) -> Path:
    hof = report["hallOfFame"]
    elig = [
        (sl, p)
        for sl, p in report["players"].items()
        if p["years"][1] <= 2019 and v["players"].get(sl, {}).get("peakGameScoreZ") is not None
    ]
    labels = [p["hallOfFame"] for _, p in elig]
    sim = _roc([p["strength"] for _, p in elig], labels)
    box_ = _roc([v["players"][sl]["peakGameScoreZ"] for sl, _ in elig], labels)
    s = Svg(
        0,
        "Does 1-on-1 strength find the Hall of Fame?",
        f"{hof['players']:,} players done by 2019, {hof['hallOfFamers']} in the Hall. Nobody told"
        " the model who's in. The curve ranks players by strength and counts who it finds.",
    )
    ox, oy, size = 46, s.y + 8, 196
    X = lambda f: ox + size * f  # noqa: E731
    Y = lambda t: oy + size * (1 - t)  # noqa: E731
    s.rect(ox, oy, size, size, BG, LINE)
    for t in (0.25, 0.5, 0.75):
        s.line(X(t), oy, X(t), oy + size, LINE)
        s.line(ox, Y(t), ox + size, Y(t), LINE)
    s.line(X(0), Y(0), X(1), Y(1), GRAY, 1, dash=True)
    s.text(X(0.62), Y(0.5), "coin flip", 10, SUBTLE, italic=True)

    def d(pts):
        step = max(1, len(pts) // 400)
        keep = pts[::step] + [pts[-1]]
        return "M" + " L".join(f"{X(a):.1f},{Y(b):.1f}" for a, b in keep)

    s.path(d(box_), SUBTLE, 1.8, dash=True)
    s.path(d(sim), ACCENT, 2.2)
    for t in (0, 0.5, 1):
        s.text(X(t), oy + size + 14, f"{t:.0%}", 10, SUBTLE, "middle")
        s.text(ox - 6, Y(t) + 4, f"{t:.0%}", 10, SUBTLE, "end")
    s.text(ox + size / 2, oy + size + 28, "non-members ranked above the cut", 10.5, BODY, "middle")
    s.parts.append(
        f'<text transform="translate({ox - 34},{oy + size / 2}) rotate(-90)" font-size="10.5" '
        f'fill="{BODY}" text-anchor="middle">Hall of Famers found</text>'
    )
    rx = 262
    s.text(rx, oy + 10, "Area under the curve", 11.5, INK, weight=650)
    s.rect(rx, oy + 20, 14, 3, ACCENT)
    s.text(rx + 20, oy + 26, f"1-on-1 sim {hof['sim']:.2f}", 11, BODY)
    s.line(rx, oy + 40, rx + 14, oy + 40, SUBTLE, 1.8, dash=True)
    s.text(rx + 20, oy + 44, f"Game Score {hof['gameScore']:.2f}", 11, BODY)
    s.text(rx, oy + 76, "By debut era", 11.5, INK, weight=650)
    s.text(rx + 88, oy + 94, "sim", 10, SUBTLE, "end")
    s.text(rx + 128, oy + 94, "GS", 10, SUBTLE, "end")
    eras = {"1946-1973": "1946–73", "1974-1995": "1974–95", "1996-2019": "1996–2019"}
    for i, (era, e) in enumerate(hof["byEra"].items()):
        y = oy + 112 + 18 * i
        s.text(rx, y, eras[era], 10.5, BODY)
        bold = 650 if e["sim"] >= e["gameScore"] else None
        s.text(rx + 88, y, f"{e['sim']:.2f}", 10.5, INK, "end", bold)
        s.text(rx + 128, y, f"{e['gameScore']:.2f}", 10.5, BODY, "end")
    s.text(rx, oy + 178, "GS: Game Score, the", 10, SUBTLE)
    s.text(rx, oy + 191, "box-score summary", 10, SUBTLE)
    s.h = oy + size + 44
    return s.save("hall-of-fame")


COMP_PLACE = {"jordan": ("start", 7, 4), "curry": ("end", -7, 4), "shaq": ("end", -7, -3)}


def comps(v: dict, report: dict) -> Path:
    strength = {sl: p["strength"] for sl, p in report["players"].items()}
    pts = []
    for sl, p in v["players"].items():
        if sl not in strength:
            continue
        c = [strength[x] for x in p["comps"] if x in strength]
        if c:
            pts.append((sl, sum(c) / len(c), strength[sl]))
    s = Svg(
        0,
        "Similar players, similar results",
        "Each dot is a player: his own strength against the average of his 5 nearest"
        " neighbors by era-relative skills and size."
        f" Rank correlation {report['comps']['rho']:.2f}.",
    )
    ox, oy, size = 50, s.y + 6, 300
    lo, hi = -4.0, 4.0
    P = lambda z: 1 / (1 + math.exp(-z))  # noqa: E731
    X = lambda z: ox + size * (min(max(z, lo), hi) - lo) / (hi - lo)  # noqa: E731
    Y = lambda z: oy + size * (1 - (min(max(z, lo), hi) - lo) / (hi - lo))  # noqa: E731
    s.rect(ox, oy, size, size, BG, LINE)
    for pct in (0.02, 0.1, 0.5, 0.9, 0.98):
        z = math.log(pct / (1 - pct))
        s.line(X(z), oy, X(z), oy + size, LINE)
        s.line(ox, Y(z), ox + size, Y(z), LINE)
        s.text(X(z), oy + size + 14, f"{pct:.0%}", 10, SUBTLE, "middle")
        s.text(ox - 6, Y(z) + 4, f"{pct:.0%}", 10, SUBTLE, "end")
    s.line(X(lo), Y(lo), X(hi), Y(hi), GRAY, 1, dash=True)
    for _, c, own in pts:
        s.circle(X(c), Y(own), 1.7, ACCENT, "none", 0, opacity=0.35)
    named = {
        "jordan": "Jordan",
        "curry": "Curry",
        "shaq": "Shaq",
        "hakeem": "Hakeem",
        "john-stockton": "Stockton",
        "dennis-rodman": "Rodman",
    }
    for sl, name in named.items():
        c = next(((c, own) for x, c, own in pts if x == sl), None)
        if c:
            s.circle(X(c[0]), Y(c[1]), 3.6, INK, BG, 1.2, tip=f"{name}: {P(c[1]):.0%}")
            anchor, dx, dy = COMP_PLACE.get(sl, ("end", -6, -5))
            s.text(X(c[0]) + dx, Y(c[1]) + dy, name, 10.5, INK, anchor, 650, halo=True)
    s.text(
        ox + size / 2, oy + size + 30, "his comps' chance vs a typical player", 10.5, BODY, "middle"
    )
    s.parts.append(
        f'<text transform="translate({ox - 36},{oy + size / 2}) rotate(-90)" font-size="10.5" '
        f'fill="{BODY}" text-anchor="middle">his own chance vs a typical player</text>'
    )
    s.h = oy + size + 44
    return s.save("comps")


# ---------------------------------------------------------------------------------------------
# Sensitivity


def sensitivity_weights(sens: dict) -> Path:
    from nba.gameto11_sensitivity import LABELS, TARGETS, tier

    by_w = sens["morris"]["byWeight"]
    rows = sorted(
        ((max(v["muStar"] for t, v in bt.items() if t in TARGETS), w) for w, bt in by_w.items()),
        reverse=True,
    )
    s = Svg(
        0,
        "How far each setting moves the test it moves most",
        "Each of 30 hand-set weights, moved alone by two thirds of its value (Morris screen,"
        " 310 runs). Bars are the average change, in that test's own scale.",
    )
    left, right, row = 190, 36, 16
    top = s.y + 26
    lx = 14
    for name, label in (
        ("pinned", "Pinned (0.5+)"),
        ("nudged", "Nudged"),
        ("free", "Free (< 0.2)"),
    ):
        s.rect(lx, top - 22, 10, 10, TIERS[name], rx=2)
        s.text(lx + 14, top - 13, label, 11, BODY)
        lx += 14 + text_width(label, 11) + 16
    top_mu = 3.0
    x = lambda m: left + (W - left - right) * min(m, top_mu) / top_mu  # noqa: E731
    bottom = top + row * len(rows)
    for t in (0, 1, 2, 3):
        s.line(x(t), top - 4, x(t), bottom, LINE)
        s.text(x(t), bottom + 13, str(t), 10, SUBTLE, "middle")
    for t in (0.2, 0.5):
        s.line(x(t), top - 4, x(t), bottom, GRAY, 1, dash=True)
    for i, (mu, w) in enumerate(rows):
        y = top + i * row
        s.text(left - 8, y + 11.5, LABELS[w], 11, BODY, "end")
        s.rect(
            left, y + 3, max(x(mu) - left, 2), row - 5, TIERS[tier(mu)], rx=2, tip=f"{w}: {mu:.2f}"
        )
        s.text(x(mu) + 4, y + 11.5, f"{mu:.2f}", 10, SUBTLE)
    s.h = bottom + 32
    return s.save("sensitivity-weights")


PLAIN = {
    "C1 average scoring rate": "C1 · Average vs average scores 42–48%",
    "C2 shooting rank, featured": "C2 · Stars' shooting ranks like real",
    "C2 shooting rank, all": "C2 · Everyone's shooting ranks like real",
    "C2 shooting slope": "C2 · Shooting spread like real",
    "C2 worst overshoot": "C2 · Nobody shoots far above real",
    "C3 shot mix gap": "C3 · Shot mix matches real",
    "C4 blocks per inch, ratio": "C4 · Blocks rise with size like real",
    "C5 turnover rank, featured": "C5 · Stars' turnovers rank like real",
    "C5 turnover rank, all": "C5 · Everyone's turnovers rank like real",
    "C7 Scalabrine's worst": "C7 · Every star beats Scalabrine 90%+",
    "C8 Shaq vs Tatum": "C8 · Shaq beats Tatum 65–80%",
    "C9 worst underdog": "C9 · Every underdog wins 1 in 7",
    "C10 shutouts vs a fighter, ratio": "C10 · Fighters get shut out less",
    "C10 better vs fighter": "C10 · Better shooter still beats a fighter",
    "C11 much better vs legend mind": "C11 · Much better player beats a legend mind",
    "C11 legend mind vs twin": "C11 · Legend mind beats his twin 58–72%",
    "C12 LeBron vs Garnett": "C12 · LeBron beats Garnett 60%+",
    "C12 LeBron's shutouts": "C12 · LeBron rarely shuts Garnett out",
    "C13 SGA vs Towns": "C13 · SGA beats Towns 52–65%",
    "C14 guard body vs center body": "C14 · Guard's body beats center's 1/3–1/2",
}


def sensitivity_pass(sens: dict) -> Path:
    rate = sens["feasibility"]["passRate"]
    f = sens["feasibility"]
    rows = sorted(rate.items(), key=lambda kv: kv[1])
    s = Svg(
        0,
        "Which tests fail when every weight moves at once",
        f"512 random settings, each weight 0.75× to 1.25× its value. Only {f['passEvery']} pass"
        " every test. Share of settings that pass each one:",
    )
    left, row = 238, 17
    top = s.y + 8
    x = lambda p: left + (W - left - 34) * p  # noqa: E731
    bottom = top + row * len(rows)
    for t in (0, 0.5, 1):
        s.line(x(t), top - 2, x(t), bottom, LINE)
        s.text(x(t), bottom + 13, f"{t:.0%}", 10, SUBTLE, "middle")
    for i, (t, p) in enumerate(rows):
        y = top + i * row
        s.text(left - 8, y + 12, PLAIN[t], 10.5, BODY, "end")
        s.rect(
            left,
            y + 3,
            x(p) - left,
            row - 5,
            ACCENT if p < 0.9 else GRAY,
            rx=2,
            tip=f"{t}: {p:.0%}",
        )
        s.text(x(p) + 4, y + 12, f"{p:.0%}", 10, SUBTLE)
    s.h = bottom + 30
    return s.save("sensitivity-pass")


def main(report_path: str) -> None:
    v = json.loads((DATA / "validation.json").read_text())
    sens = json.loads((DATA / "sensitivity.json").read_text())
    report = json.loads(Path(report_path).read_text())
    for p in (
        data_flow(),
        possession(),
        coverage(),
        imputation(v),
        held_out(v),
        player_types(v),
        type_matrix(report),
        hall_of_fame(v, report),
        comps(v, report),
        sensitivity_weights(sens),
        sensitivity_pass(sens),
    ):
        print(p.relative_to(DATA.parent.parent))


if __name__ == "__main__":
    main(sys.argv[1])
