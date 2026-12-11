"""Front Office Hub: the figures in its case study (apps/web/content/projects/trades.mdx).

Same look as the Game to 11 figures: SVG, 400 px wide so it reads on a phone, in the site's
colors, with the drawing helpers from nba.gameto11_figures. They're written to
apps/web/public/projects/trades/.

Inputs:
- data/nba/model_bakeoff.json (committed), for the two bake-off figures;
- numbers from the eval write-ups, each table cited where it's typed in below
  (docs/evals/season-sim-v1.md, docs/cba/trade-rules.md). Those come out of
  `pnpm --filter @dwl/trades eval`, which replays finished seasons through the app's own code,
  so they don't move with the daily refresh.

Usage: cd pipelines && uv run python -m nba.frontoffice_figures
"""

from __future__ import annotations

import json
import math
from html import escape
from pathlib import Path

from nba.gameto11_export import DATA
from nba.gameto11_figures import (
    ACCENT,
    ACCENT_SOFT,
    BG,
    BODY,
    FONT,
    GRAY,
    INK,
    LINE,
    LOW,
    SLOT,
    SUBTLE,
    Svg,
    W,
    box,
    box_height,
    wrap,
)

ROOT = DATA.parent.parent
OUT = ROOT / "apps" / "web" / "public" / "projects" / "trades"
BAKEOFF = ROOT / "data" / "nba" / "model_bakeoff.json"
EDGE = "#c7ceff"  # border of an accent box, as in the Game to 11 diagrams


class Fig(Svg):
    """An Svg that saves into this project's folder."""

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

    def ylabel(self, x: float, y: float, s: str) -> None:
        self.parts.append(
            f'<text transform="translate({x:.1f},{y:.1f}) rotate(-90)" font-size="10.5" '
            f'fill="{BODY}" text-anchor="middle">{escape(s)}</text>'
        )


def money(x: float) -> str:
    if x == 0:
        return "$0"
    return f"${x / 1e6:.0f}M" if x >= 1e7 else f"${x / 1e6:.1f}M"


# ---------------------------------------------------------------------------------------------
# Diagrams


def data_flow() -> Path:
    s = Fig(
        0,
        "From four sources to one hub",
        "Where the data comes from and what happens to it. The app has no database: it builds"
        " from files in the repo, and a robot refreshes them every morning.",
    )
    top = s.y
    srcs = [
        ("Box scores", ["Every game since 2001-02", "BallDontLie, kept in my NBA database"]),
        ("Contracts", ["2026-27 salaries, plus every", "later season and option"]),
        ("This season", ["ESPN results, box scores", "and the injury report, daily"]),
        ("The CBA", ["The 2023 agreement, read", "article by article"]),
    ]
    w = 180
    h1 = max(box_height(w, lines, 10.5) for _, lines in srcs)
    for i, (title, lines) in enumerate(srcs):
        x = 14 + (i % 2) * (w + 12)
        y = top + (i // 2) * (h1 + 10)
        box(s, x, y, w, title, lines, size=10.5, h=h1)
    y = top + 2 * h1 + 10 + 22
    s.arrow(200, y - 22, 200, y)
    h2 = box(
        s,
        14,
        y,
        372,
        "Pipelines · Python",
        [
            "Pin each source file by its hash, so a changed file stops the run",
            "Check it: 30 teams, sane payroll totals, no player on two teams",
            "→ JSON with an as-of date on every file",
        ],
        fill=ACCENT_SOFT,
        stroke=EDGE,
    )
    y2 = y + h2 + 22
    s.arrow(104, y + h2, 104, y2)
    s.arrow(296, y + h2, 296, y2)
    left = [
        "Salary matching, aprons, exceptions, signings, the tax bill",
        "207 tests, each citing its article",
    ]
    right = [
        "Player projections, market value, the season and playoff sim, pick value",
        "198 tests",
    ]
    h3 = max(box_height(w, left, 10.5), box_height(w, right, 10.5))
    box(s, 14, y2, w, "Rules engine · TS", left, ACCENT_SOFT, EDGE, size=10.5, h=h3)
    box(s, 206, y2, w, "Models · TS", right, ACCENT_SOFT, EDGE, size=10.5, h=h3)
    y3 = y2 + h3 + 22
    s.arrow(104, y2 + h3, 104, y3)
    s.arrow(296, y2 + h3, 296, y3)
    h4 = box(
        s,
        14,
        y3,
        372,
        "App · Next.js",
        ["Shows verdicts and forecasts. It never computes a rule itself."],
    )
    y4 = y3 + h4 + 16
    h5 = box(
        s,
        14,
        y4,
        372,
        "Held out for checking only",
        [
            "17 finished seasons, replayed as if live",
            "The same targets raced against standard learners in Python",
        ],
        fill=BG,
        stroke=GRAY,
        title_color=SUBTLE,
    )
    s.h = y4 + h5 + 14
    return s.save("data-flow")


def rule_to_verdict() -> Path:
    """How a rule gets in, with trade-rules.md A4 as the worked example."""
    steps = [
        (
            "Write the rule down",
            "In plain words, with its article and a worked example. A4: over the first apron"
            " after a trade, a team can take back 100% of the salary it sends out, no more."
            " (Art. VII §6(j)(3))",
        ),
        (
            "Turn the example into a test",
            "Apron salary after the trade $210.0M, over the $209.0M line. Send out $10.0M, take"
            " in $10.1M: not legal. Take in $10.0M: legal. The test fails until the code exists.",
        ),
        (
            "Write the code",
            "A pure function in the rules engine. No database, no network: inputs in, a verdict"
            " out.",
        ),
        (
            "Return a verdict that explains itself",
            "Legal, not legal, or can't tell. With the numbers, the article, and what would fix"
            " it.",
        ),
    ]
    s = Fig(
        0,
        "How a CBA rule gets into the engine",
        "Every rule takes the same four steps. Anything I couldn't confirm in the CBA text"
        ' gets "can\'t tell", never a guess.',
    )
    y = s.y
    for i, (name, detail) in enumerate(steps):
        lines = wrap(detail, 11, 330)
        h = 40 + 15 * len(lines)
        key = i == 3
        s.rect(14, y, 372, h, ACCENT_SOFT if key else SLOT, EDGE if key else LINE, rx=8)
        s.circle(33, y + 20, 10, ACCENT if key else INK, BG, 0)
        s.text(33, y + 24, str(i + 1), 11, BG, "middle", 700)
        s.text(52, y + 24, name, 12, INK, weight=650)
        for j, line in enumerate(lines):
            s.text(52, y + 44 + 15 * j, line, 11, BODY)
        y += h
        if i < len(steps) - 1:
            s.arrow(33, y, 33, y + 12)
            y += 12
    y += 16
    s.rect(14, y, 372, 76, BG, LOW, rx=8)
    s.text(26, y + 20, "Not legal", 12, LOW, weight=650)
    out = (
        "Takes in $10,100,000, but the most it can take back is $10,000,000. It needs to send"
        " out more salary or take in $100,000 less."
    )
    for j, line in enumerate(wrap(out, 11, 340)):
        s.text(26, y + 38 + 15 * j, line, 11, BODY)
    s.text(374, y + 20, "Art. VII §6(j)(3)", 10.5, SUBTLE, "end")
    s.h = y + 76 + 14
    return s.save("rule-to-verdict")


def forecast_model() -> Path:
    steps = [
        ("The roster", "Each team's top 8 projected players, plus last season's rating."),
        (
            "The results",
            "The margin so far, adjusted for who they played and where.",
        ),
        (
            "Blend",
            "Weighted by how much each one knows. The record's share grows with every game"
            " (next figure).",
        ),
        (
            "Who's out",
            "A player on the injury report comes off his team's games until he's back.",
        ),
        (
            "Play the rest",
            "Each game left on the schedule, home edge included. Then seeds, the NBA's"
            " tiebreakers, the play-in and four rounds of best-of-seven.",
        ),
    ]
    s = Fig(
        0,
        "What the forecast is: one simulated season",
        "Wins already banked stay banked. Only the games left get played, 10,000 times, each"
        " run with its own draw of every team's strength.",
    )
    y = s.y
    for i, (name, detail) in enumerate(steps):
        lines = wrap(detail, 11, 238)
        h = 18 + 15 * len(lines)
        key = name == "Blend"
        s.rect(14, y, 372, h, ACCENT_SOFT if key else SLOT, EDGE if key else LINE, rx=8)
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
    s.rect(14, y - 16, 372, 62, BG, GRAY, rx=8, dash=True)
    s.text(24, y + 1, "10,000 seasons →", 11, INK, weight=650)
    s.text(24, y + 17, "title odds, playoff odds, a range of wins for every team,", 11, BODY)
    s.text(24, y + 33, "and the same dice for a trade, so the gap is the trade's", 11, BODY)
    s.h = y + 62
    return s.save("forecast")


# ---------------------------------------------------------------------------------------------
# Charts


def salary_matching() -> Path:
    """trade-rules.md A1 and A4, at the 2026-27 figures."""
    cap, cap_2023 = 164_961_000, 136_021_000
    addon = 7_500_000 * cap / cap_2023  # ≈ $9,095,709, Art. VII §6(j)(1)(iv)
    allow = 250_000

    def best(out: float) -> float:
        return max(min(2 * out + allow, out + addon), 1.25 * out + allow)

    s = Fig(
        0,
        "How much salary a team can take back",
        "The trade rule most fans know, in one picture. Below the first apron, three formulas"
        " apply and the team gets the most generous. Above it, only 100%.",
    )
    ox, oy, pw, ph = 52, s.y + 10, 300, 210
    xmax, ymax = 50e6, 65e6
    X = lambda v: ox + pw * v / xmax  # noqa: E731
    Y = lambda v: oy + ph * (1 - v / ymax)  # noqa: E731
    s.rect(ox, oy, pw, ph, BG, LINE)
    for v in (10e6, 20e6, 30e6, 40e6):
        s.line(X(v), oy, X(v), oy + ph, LINE)
    for v in (20e6, 40e6, 60e6):
        s.line(ox, Y(v), ox + pw, Y(v), LINE)
    k1, k2 = addon - allow, 4 * (addon - allow)  # where the bands hand over
    s.rect(X(0), oy, X(k1) - X(0), ph, "#f7f8ff")
    s.rect(X(k2), oy, X(xmax) - X(k2), ph, "#f7f8ff")
    s.path(f"M{X(0):.1f},{Y(0):.1f} L{X(xmax):.1f},{Y(xmax):.1f}", SUBTLE, 1.6, dash=True)
    pts = [i * xmax / 200 for i in range(201)]
    s.path("M" + " L".join(f"{X(v):.1f},{Y(best(v)):.1f}" for v in pts), ACCENT, 2.4)
    for v in (0, 10e6, 20e6, 30e6, 40e6, 50e6):
        s.text(X(v), oy + ph + 14, money(v), 10, SUBTLE, "middle")
    for v in (0, 20e6, 40e6, 60e6):
        s.text(ox - 6, Y(v) + 4, money(v), 10, SUBTLE, "end")
    s.text(ox + pw / 2, oy + ph + 30, "Salary sent out", 10.5, BODY, "middle")
    s.ylabel(ox - 38, oy + ph / 2, "Most it can take back")
    s.text(X(k1 / 2), oy + 14, "200%", 10.5, ACCENT, "middle", 650)
    s.text(X((k1 + k2) / 2), oy + 14, "+ $9.1M", 10.5, ACCENT, "middle", 650)
    s.text(X((k2 + xmax) / 2), oy + 14, "125%", 10.5, ACCENT, "middle", 650)
    s.text(X(31e6), Y(31e6) + 18, "100%: over the", 10, SUBTLE, italic=True)
    s.text(X(31e6), Y(31e6) + 30, "first apron", 10, SUBTLE, italic=True)
    y = oy + ph + 52
    lines = [
        f"Up to {money(k1)} out: double it, plus $250K.",
        f"{money(k1)} to {money(k2)}: add ${addon / 1e6:.1f}M ($7.5M in 2023, grown with the cap).",
        f"Over {money(k2)}: 125%, plus $250K.",
        "Over the first apron after the trade: no $250K and no bands, so 100%.",
    ]
    for line in lines:
        for w2 in wrap(line, 11, 370):
            s.text(14, y, w2, 11, BODY)
            y += 15
    s.text(14, y + 4, "CBA Art. VII §6(j). 2026-27 cap $164.961M.", 10, SUBTLE)
    s.h = y + 18
    return s.save("salary-matching")


def projections(bake: dict) -> Path:
    t = next(t for t in bake["targets"] if t["id"] == "players")
    keep = {
        "Ridge, 47 inputs (the app)": ("Ridge, 47 inputs: the app", ACCENT),
        "XGBoost": ("XGBoost", INK),
        "Random forest": ("Random forest", INK),
        "OLS, 8 features": ("Linear regression, 8 inputs", INK),
        "GLM, gamma log link": ("GLM (gamma, log link)", INK),
        "3-2-1 + prior (old app)": ("My first model: 3-2-1 average", SUBTLE),
        "Repeat last season": ("Repeat last season", SUBTLE),
    }
    models = {m["name"]: m for m in t["models"]}
    missing = [k for k in keep if k not in models]
    if missing:
        raise SystemExit(f"bake-off has no {missing}")
    rows = sorted(((models[k]["mae"], *keep[k]) for k in keep), key=lambda r: r[0])
    s = Fig(
        0,
        "Next season's Game Score: who misses least",
        f"Average miss per player, {t['rows']:,} player-seasons, 2016-17 to 2025-26. Each"
        " season predicted only from the seasons before it.",
    )
    left, right, top = 186, 360, s.y + 6
    lo, hi = 1.6, 2.1
    X = lambda v: left + (right - left) * (v - lo) / (hi - lo)  # noqa: E731
    for v in (1.7, 1.8, 1.9, 2.0):
        s.line(X(v), top, X(v), top + 26 * len(rows), LINE)
        s.text(X(v), top + 26 * len(rows) + 14, f"{v:.1f}", 10, SUBTLE, "middle")
    for i, (mae, label, color) in enumerate(rows):
        y = top + 26 * i
        app = color == ACCENT
        s.text(left - 8, y + 17, label, 11, INK if app else BODY, "end", 650 if app else None)
        s.rect(left, y + 6, X(mae) - left, 14, color if app else SLOT, rx=3)
        s.text(X(mae) + 5, y + 17, f"{mae:.2f}", 10.5, INK, weight=650 if app else None)
    y = top + 26 * len(rows) + 30
    s.text((left + right) / 2, y, "Game Score per game (lower is better)", 10.5, BODY, "middle")
    y += 22
    note = (
        "Game Score is a one-number summary of a box score. A regular starter averages about 14"
        " a game. The bars start at 1.6."
    )
    for w2 in wrap(note, 10.5, 370):
        s.text(14, y, w2, 10.5, SUBTLE)
        y += 14
    s.h = y + 6
    return s.save("projections")


def trust_in_results() -> Path:
    """season-sim-v1.md, step 2: weight on results = (g/s²) / (1/p² + g/s²)."""
    spread, prior = 13.7, 3.2
    w = lambda g: (g / spread**2) / (1 / prior**2 + g / spread**2)  # noqa: E731
    half = spread**2 / prior**2
    s = Fig(
        0,
        "How much the forecast trusts the record",
        "Early on, a team is mostly its roster. Each game shifts weight to what it has actually"
        " done. The two count the same after about 18 games.",
    )
    ox, oy, pw, ph = 46, s.y + 12, 320, 170
    X = lambda g: ox + pw * g / 82  # noqa: E731
    Y = lambda v: oy + ph * (1 - v)  # noqa: E731
    s.rect(ox, oy, pw, ph, BG, LINE)
    for v in (0.25, 0.5, 0.75):
        s.line(ox, Y(v), ox + pw, Y(v), LINE)
    for g in (20, 41, 60):
        s.line(X(g), oy, X(g), oy + ph, LINE)
    pts = [(g / 2, w(g / 2)) for g in range(0, 165)]
    area = (
        f"M{X(0):.1f},{Y(0):.1f} "
        + " ".join(f"L{X(g):.1f},{Y(v):.1f}" for g, v in pts)
        + f" L{X(82):.1f},{Y(0):.1f} Z"
    )
    s.path(area, "none", 0, fill=ACCENT_SOFT)
    s.path("M" + " L".join(f"{X(g):.1f},{Y(v):.1f}" for g, v in pts), ACCENT, 2.4)
    s.circle(X(half), Y(0.5), 4, ACCENT, BG, 1.5)
    s.text(X(half) + 8, Y(0.5) + 14, f"{half:.0f} games: half and half", 10.5, INK)
    s.text(X(70), Y(w(70)) - 10, "the record", 10.5, ACCENT, "middle", 650)
    s.text(X(70), Y(0.2), "the roster", 10.5, SUBTLE, "middle", 650)
    for g in (0, 20, 41, 60, 82):
        s.text(X(g), oy + ph + 14, str(g), 10, SUBTLE, "middle")
    for v in (0, 0.5, 1):
        s.text(ox - 6, Y(v) + 4, f"{v:.0%}", 10, SUBTLE, "end")
    s.text(ox + pw / 2, oy + ph + 30, "Games played", 10.5, BODY, "middle")
    s.ylabel(ox - 34, oy + ph / 2, "Weight on results")
    y = oy + ph + 50
    note = (
        f"One game's margin swings ±{spread} points. The roster's read on a team is good to"
        f" ±{prior}. Each is weighted by how sure it is (a normal-normal update)."
    )
    for w2 in wrap(note, 10.5, 370):
        s.text(14, y, w2, 10.5, SUBTLE)
        y += 14
    s.h = y + 6
    return s.save("trust-in-results")


# season-sim-v1.md, "Checks": 17 finished seasons replayed from fixed points, 510 team-seasons
# each, every parameter fitted only on seasons before the one replayed.
BACKTEST = {
    "games": [0, 10, 20, 30, 41, 60],
    "forecast": [7.4, 5.8, 5.0, 4.3, 3.5, 2.2],
    "roster": [7.4, 7.4, 7.4, 7.4, 7.4, 7.4],
    "pace": [None, 9.4, 6.4, 5.2, 4.0, 2.4],
    "held": [81, 83, 86, 84, 84, 86],
}


def backtest() -> Path:
    b = BACKTEST
    s = Fig(
        0,
        "The forecast beats the eye test, all season",
        "Average miss on a team's final wins, replaying 17 past seasons as if live. Record pace"
        " is today's win rate × 82, which is what most people eyeball.",
    )
    ox, oy, pw, ph = 40, s.y + 12, 262, 190
    X = lambda g: ox + pw * g / 60  # noqa: E731
    Y = lambda v: oy + ph * (1 - v / 10)  # noqa: E731
    s.rect(ox, oy, pw, ph, BG, LINE)
    for v in (2, 4, 6, 8):
        s.line(ox, Y(v), ox + pw, Y(v), LINE)
    series = [
        ("roster", f"Roster only, {b['roster'][0]}", GRAY, True),
        ("pace", "Record pace", LOW, False),
        ("forecast", "Forecast", ACCENT, False),
    ]
    for key, label, color, dash in series:
        pts = [(g, v) for g, v in zip(b["games"], b[key], strict=True) if v is not None]
        s.path(
            "M" + " L".join(f"{X(g):.1f},{Y(v):.1f}" for g, v in pts),
            color,
            2.4 if key == "forecast" else 1.8,
            dash=dash,
        )
        for g, v in pts:
            if key != "roster":
                s.circle(X(g), Y(v), 3, color, BG, 1)
        g, v = pts[-1]
        dy = {"forecast": 14, "pace": -4, "roster": -6}[key]
        s.text(X(g) + 6, Y(v) + dy, label, 10.5, color, weight=650)
    for g, v in zip(b["games"][:-1], b["forecast"][:-1], strict=True):
        if g:
            s.text(X(g), Y(v) + 16, f"{v}", 10, ACCENT, "middle")
    s.text(X(60) + 6, Y(b["forecast"][-1]) + 28, f"{b['forecast'][-1]}", 10, ACCENT)
    for g in b["games"]:
        s.text(X(g), oy + ph + 14, str(g), 10, SUBTLE, "middle")
    for v in (0, 2, 4, 6, 8, 10):
        s.text(ox - 6, Y(v) + 4, str(v), 10, SUBTLE, "end")
    s.text(ox + pw / 2, oy + ph + 30, "Games into the season", 10.5, BODY, "middle")
    s.ylabel(ox - 26, oy + ph / 2, "Miss, in wins")
    y = oy + ph + 52
    s.text(14, y, "How often the 80% range held the final wins", 11, INK, weight=650)
    y += 8
    cw = 372 / len(b["games"])
    for i, (g, h) in enumerate(zip(b["games"], b["held"], strict=True)):
        x = 14 + cw * i
        s.rect(x + 2, y + 4, cw - 4, 34, SLOT, rx=4)
        s.text(x + cw / 2, y + 19, f"{h}%", 11.5, INK, "middle", 650)
        s.text(x + cw / 2, y + 32, f"{g} games", 9.5, SUBTLE, "middle")
    s.h = y + 52
    return s.save("backtest")


# season-sim-v1.md, "Calibration": midseason (41 games), 510 team-seasons × 5 rounds.
# (odds band, calls, average odds given, share that happened, 90% Wilson interval)
CALIBRATION = [
    ("0–2%", 1079, 0, 0, (0, 1)),
    ("2–10%", 450, 5, 4, (3, 6)),
    ("10–25%", 319, 16, 16, (13, 20)),
    ("25–40%", 166, 31, 33, (27, 39)),
    ("40–60%", 172, 49, 49, (43, 56)),
    ("60–75%", 90, 67, 67, (58, 74)),
    ("75–90%", 104, 83, 83, (76, 88)),
    ("90–98%", 69, 95, 99, (94, 100)),
    ("98–100%", 101, 100, 100, (97, 100)),
]


def calibration() -> Path:
    s = Fig(
        0,
        "When it says 30%, it happens about 30% of the time",
        "Midseason odds of making each round, from the playoffs to the title, against how often"
        " teams got there. 2,550 calls in 17 replayed seasons.",
    )
    ox, oy, size = 56, s.y + 10, 220
    X = lambda v: ox + size * v / 100  # noqa: E731
    Y = lambda v: oy + size * (1 - v / 100)  # noqa: E731
    s.rect(ox, oy, size, size, BG, LINE)
    for v in (25, 50, 75):
        s.line(X(v), oy, X(v), oy + size, LINE)
        s.line(ox, Y(v), ox + size, Y(v), LINE)
    s.line(X(0), Y(0), X(100), Y(100), GRAY, 1, dash=True)
    s.text(X(56), Y(42), "perfect", 10, SUBTLE, italic=True)
    for _band, n, given, happened, (lo, hi) in CALIBRATION:
        s.line(X(given), Y(lo), X(given), Y(hi), ACCENT, 2)
        r = 2.5 + 3.5 * math.sqrt(n / 1079)
        s.circle(X(given), Y(happened), r, ACCENT, BG, 1.2, f"{n} calls: {given}% → {happened}%")
    for v in (0, 50, 100):
        s.text(X(v), oy + size + 14, f"{v}%", 10, SUBTLE, "middle")
        s.text(ox - 6, Y(v) + 4, f"{v}%", 10, SUBTLE, "end")
    s.text(ox + size / 2, oy + size + 30, "Odds the forecast gave", 10.5, BODY, "middle")
    s.ylabel(ox - 36, oy + size / 2, "How often it happened")
    rx = ox + size + 16
    s.text(rx, oy + 10, "Dot: one band", 10.5, INK, weight=650)
    s.text(rx, oy + 24, "of odds, sized by", 10.5, BODY)
    s.text(rx, oy + 38, "how many calls", 10.5, BODY)
    s.line(rx + 4, oy + 54, rx + 4, oy + 76, ACCENT, 2)
    s.text(rx + 12, oy + 62, "the range luck", 10.5, BODY)
    s.text(rx + 12, oy + 76, "allows (90%)", 10.5, BODY)
    s.text(rx, oy + 108, "All 9 bands", 11, INK, weight=650)
    s.text(rx, oy + 122, "hold at midseason.", 10.5, BODY)
    s.h = oy + size + 44
    return s.save("calibration")


BAKEOFF_LABELS = {
    "players": "Player, next season",
    "preseason": "Team wins, preseason",
    "in_season": "Team wins, in season",
    "later_1": "Record, 1 season on",
    "later_2": "Record, 2 seasons on",
    "later_3": "Record, 3 seasons on",
    "draft": "Draft slot value",
}


def bakeoff(bake: dict) -> Path:
    rows = []
    for t in bake["targets"]:
        app = next(m for m in t["models"] if m["family"] == "production")
        c = t["verdict"]["comparison"]
        pct = 100 / app["mae"]
        rows.append(
            (BAKEOFF_LABELS[t["id"]], t["verdict"]["challenger"], c["diff"] * pct, c["lo"] * pct,
             c["hi"] * pct)
        )  # fmt: skip
    s = Fig(
        0,
        "Seven forecasts, raced against standard models",
        "For each forecast, the best of OLS, ridge, GLMs, random forest, XGBoost and blends,"
        " against the app's model on the same past seasons.",
    )
    left, right, top = 150, 372, s.y + 22
    lo, hi = -6.0, 6.0
    X = lambda v: left + (right - left) * (v - lo) / (hi - lo)  # noqa: E731
    n = len(rows)
    s.rect(X(lo), top - 8, X(-1) - X(lo), 34 * n + 8, "#f7f8ff")
    for v in (-6, -3, 3, 6):
        s.line(X(v), top - 8, X(v), top + 34 * n, LINE)
    s.line(X(0), top - 8, X(0), top + 34 * n, INK, 1.2)
    s.text(X(lo) + 4, top - 12, "← challenger better", 10, SUBTLE)
    s.text(X(hi) - 4, top - 12, "app better →", 10, SUBTLE, "end")
    for i, (label, challenger, d, a, b) in enumerate(rows):
        y = top + 34 * i + 12
        s.text(left - 8, y + 1, label, 11, INK, "end")
        short = challenger.replace("Average of", "Avg of").replace("the app", "app")
        s.text(left - 8, y + 14, short, 9.5, SUBTLE, "end")
        s.line(X(max(a, lo)), y, X(min(b, hi)), y, ACCENT, 2)
        s.circle(X(d), y, 4.5, ACCENT, BG, 1.5)
    y = top + 34 * n + 16
    for v in (-6, -3, 0, 3, 6):
        s.text(X(v), y, f"{v:+d}%" if v else "0", 10, SUBTLE, "middle")
    y += 16
    s.text(
        (left + right) / 2, y, "Challenger's miss vs the app's, with 95% range", 10.5, BODY,
        "middle",
    )  # fmt: skip
    y += 22
    note = (
        "To replace the app's model, a challenger had to win by at least 1% with its whole range"
        " in the shaded zone. None does now. In earlier rounds some did, and I replaced those"
        " models."
    )
    for w2 in wrap(note, 10.5, 370):
        s.text(14, y, w2, 10.5, SUBTLE)
        y += 14
    s.h = y + 6
    return s.save("bakeoff")


def main() -> None:
    bake = json.loads(BAKEOFF.read_text())
    for path in (
        data_flow(),
        rule_to_verdict(),
        salary_matching(),
        projections(bake),
        forecast_model(),
        trust_in_results(),
        backtest(),
        calibration(),
        bakeoff(bake),
    ):
        h = path.read_text().split('height="', 2)[1].split('"', 1)[0]
        print(f"{path.relative_to(ROOT)}  height={h}")


if __name__ == "__main__":
    main()
