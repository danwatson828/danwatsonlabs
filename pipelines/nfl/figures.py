"""Gamecall: the charts in its case study (apps/web/content/projects/gamecall.mdx).

Same look as the other case studies: SVG, 400 px wide so it reads on a phone, with the drawing
helpers from nba.gameto11_figures. Every number comes from docs/evals/*.json, and a test fails if
a chart is out of date.

Usage, from pipelines/: uv run python -m nfl.figures
"""

import json
from pathlib import Path

from nba.gameto11_figures import ACCENT, BG, BODY, GRAY, INK, LINE, SUBTLE, Svg

REPO = Path(__file__).parents[2]
OUT = REPO / "apps/web/public/projects/gamecall"


def read(name: str) -> dict:
    return json.loads((REPO / f"docs/evals/{name}.json").read_text())


def pooled() -> list[tuple[float, float, int]]:
    """What the model said, how often teams won and how many plays, in ten groups: every kickoff
    and first to third down in regulation."""
    parts = [
        g["calibration"]
        for g in read("nfl-past-games")["gaps"]
        if g["group"] in ("kickoffs", "down 1", "down 2", "down 3")
    ]
    out = []
    for rows in zip(*parts, strict=True):
        n = sum(r[2] for r in rows)
        out.append((sum(r[0] * r[2] for r in rows) / n, sum(r[1] * r[2] for r in rows) / n, n))
    return out


def calibration() -> Svg:
    groups = pooled()
    plays = sum(n for *_, n in groups)
    worst = max(abs(won - said) for said, won, _ in groups)
    s = Svg(
        0,
        "When it says 65%, teams win about 65% of the time",
        f"The chance shown before {plays:,} plays, 1999 to 2025, against how often those teams "
        "won. Each comes from models that never saw the game.",
        alt=f"Chart of ten groups of plays. In every one, teams won within {worst:.1f} points of "
        "the chance the model gave.",
    )
    ox, oy, size = 60, s.y + 6, 300

    def x(v):
        return ox + size * v / 100

    def y(v):
        return oy + size * (1 - v / 100)

    s.rect(ox, oy, size, size, BG, LINE)
    for v in (0, 25, 50, 75, 100):
        s.line(x(v), oy, x(v), oy + size)
        s.line(ox, y(v), ox + size, y(v))
        s.text(x(v), oy + size + 16, f"{v}%", 11, SUBTLE, "middle")
        s.text(ox - 7, y(v) + 4, f"{v}%", 11, SUBTLE, "end")
    s.line(x(0), y(0), x(100), y(100), GRAY, 1.5, dash=True)
    for said, won, n in groups:
        s.circle(x(said), y(won), 5.5, ACCENT, BG, 1.5, f"{said:.1f}% said, {won:.1f}% won, {n:,}")
    s.text(x(5), y(92), "Teams won", 12, INK, weight=650)
    s.text(x(97), y(5), "The model said", 12, INK, "end", weight=650)
    s.text(x(60), y(48), "dashed: perfect", 11, SUBTLE)
    s.h = oy + size + 30
    return s


PARTS = [
    ("All situations", "all"),
    ("First three quarters", "earlier"),
    ("Rest of the fourth quarter", "fourth_quarter"),
    ("Last 5 minutes, within 8 points", "late_and_close"),
]


def ranges() -> Svg:
    r = read("nfl-range-coverage")
    s = Svg(
        0,
        "The first ranges were far too sure of themselves",
        "How often a 90% range held the truth, in simulated seasons where the truth is known.",
        alt="Bars before and after the fix. "
        + " ".join(
            f"{name}: {100 * r['before'][key]['gaps_held']['held']:.0f}% before, "
            f"{100 * r['after'][key]['gaps_held']['held']:.0f}% after."
            for name, key in PARTS
        ),
    )
    left, wide = 14, 320
    y = s.y + 14
    top = y - 6
    for name, key in PARTS:
        s.text(left, y + 6, name, 12, INK, weight=650)
        for when, color, label in (("before", GRAY, "first"), ("after", ACCENT, "now")):
            held = 100 * r[when][key]["gaps_held"]["held"]
            y += 14
            s.rect(left, y, wide * held / 100, 14, color, rx=3)
            s.text(left + wide * held / 100 + 6, y + 11, f"{held:.0f}% {label}", 11, BODY)
            y += 4
        y += 34
    at = left + wide * 0.9
    s.line(at, top + 14, at, y - 22, INK, 1, dash=True)
    s.text(at, y - 8, "90%", 11, INK, "middle")
    s.h = y + 6
    return s


FIGURES = {"calibration": calibration, "ranges": ranges}


def svg(figure: Svg, folder: Path) -> str:
    """The finished file's text. The shared `save` writes to its own project's folder."""
    import nba.gameto11_figures as shared

    shared.OUT, home = folder, shared.OUT
    try:
        return figure.save("figure").read_text()
    finally:
        shared.OUT = home


if __name__ == "__main__":
    import tempfile

    OUT.mkdir(parents=True, exist_ok=True)
    for name, draw in FIGURES.items():
        with tempfile.TemporaryDirectory() as folder:
            (OUT / f"{name}.svg").write_text(svg(draw(), Path(folder)))
        print(name)
