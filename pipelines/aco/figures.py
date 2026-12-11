"""ACO Explorer: the figures in the case study (danwatsonlabs.com/projects/aco).

Same look as the Game to 11 figures: 400 px wide SVGs in the site's colors, drawn with the
helpers in nba.gameto11_figures. Charts read the committed data; the two diagrams are drawn by
hand. They are written to apps/web/public/projects/aco/, where the site serves them.

Inputs (all committed):
- data/aco/model_results.json: case mix, the market test, savings sources, catching up;
- data/aco/aco_year.parquet: savings rate and admissions by ACO, PY2025.

Usage: cd pipelines && uv run python -m aco.figures
"""

from __future__ import annotations

import json
import statistics
from pathlib import Path

import polars as pl

from nba.gameto11_figures import (
    ACCENT,
    ACCENT_SOFT,
    BG,
    BODY,
    GRAY,
    INK,
    LINE,
    LOW,
    SLOT,
    SUBTLE,
    TIERS,
    Svg,
    W,
    box,
    box_height,
    wrap,
)

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "aco"
OUT = ROOT / "apps" / "web" / "public" / "projects" / "aco"
YEAR = 2025
SOFT_STROKE = "#c7ceff"


class Figure(Svg):
    """An Svg that saves to the ACO case study's folder."""

    def save(self, name: str) -> Path:
        body = "\n".join(self.parts)
        alt = self.alt.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;")
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {self.h:.0f}" '
            f'width="{W}" height="{self.h:.0f}" font-family="system-ui, -apple-system, '
            f'\'Segoe UI\', Roboto, sans-serif" role="img" '
            f'aria-label="{alt}">\n<title>{alt}</title>\n'
            f'<rect x="0.5" y="0.5" width="{W - 1}" height="{self.h - 1:.0f}" rx="10" '
            f'fill="{BG}" stroke="{LINE}"/>\n{body}\n</svg>\n'
        )
        OUT.mkdir(parents=True, exist_ok=True)
        path = OUT / f"{name}.svg"
        path.write_text(svg)
        return path


def pct(x: float, digits: int = 0) -> str:
    return f"{x * 100:.{digits}f}%"


# ---------------------------------------------------------------------------------------------
# Diagrams


def data_flow() -> Path:
    s = Figure(
        0,
        "From CMS files to a page",
        "Public, aggregate files only. No patient data, and nothing in the app needs a database.",
    )
    top = s.y
    left = ["14 files, PY2013 to PY2025", "One row per ACO, up to 200 columns", "5,948 ACO-years"]
    right = [
        "ID crosswalk and ACO roster",
        "Where each ACO's people live",
        "Medicare use and spend by county",
    ]
    h1 = max(box_height(180, left), box_height(180, right))
    box(s, 14, top, 180, "Yearly results", left, h=h1)
    box(s, 206, top, 180, "Other CMS files", right, h=h1)
    y = top + h1 + 22
    s.arrow(104, top + h1, 104, y)
    s.arrow(296, top + h1, 296, y)
    h2 = box(
        s,
        14,
        y,
        372,
        "Pipeline · Python and polars",
        [
            "1. Download and pin every file by its hash, because CMS reissues them",
            "2. Declare each file's units, never guess (percent one year, fraction the next)",
            "3. Keep the reason behind every blank: suppressed, not applicable, pay-for-reporting",
            "4. Check: benchmark − spending = savings, within $1, on all 5,948 rows",
            "→ clean Parquet and JSON, committed to the repo",
        ],
        fill=ACCENT_SOFT,
        stroke=SOFT_STROKE,
    )
    y2 = y + h2 + 22
    s.arrow(104, y + h2, 104, y2)
    s.arrow(296, y + h2, 296, y2)
    a = ["TypeScript, from the regulation", "What an ACO keeps, and which rule decided it"]
    b = ["Python and statsmodels", "Rules written before each fit", "PY2025 held out"]
    h3 = max(box_height(180, a), box_height(180, b))
    box(s, 14, y2, 180, "Payment engine", a, fill=ACCENT_SOFT, stroke=SOFT_STROKE, h=h3)
    box(s, 206, y2, 180, "Statistics", b, fill=ACCENT_SOFT, stroke=SOFT_STROKE, h=h3)
    y3 = y2 + h3 + 22
    s.arrow(104, y2 + h3, 104, y3)
    s.arrow(296, y2 + h3, 296, y3)
    h4 = box(
        s,
        14,
        y3,
        372,
        "App · Next.js",
        [
            "Every ACO, peers you pick, and what catching up is worth in dollars.",
            "Every number names its file, year and column.",
        ],
    )
    y4 = y3 + h4 + 16
    h5 = box(
        s,
        14,
        y4,
        372,
        "Agent · built, not yet run",
        ["Read-only tools over the same data and engine. Code checks every figure it writes."],
        fill=BG,
        stroke=GRAY,
        title_color=SUBTLE,
    )
    s.h = y4 + h5 + 14
    return s.save("data-flow")


def payment() -> Path:
    steps = [
        ("Gross savings", "Benchmark minus what Medicare spent on the ACO's people that year."),
        (
            "Past the minimum?",
            "Savings must clear a minimum share of the benchmark, so luck alone doesn't pay."
            " Since 2024 some low-revenue ACOs on new agreements share at half rate below it.",
        ),
        (
            "Quality met?",
            "Miss the quality standard and nothing is shared. Under the alternative standard"
            " the rate scales with the score.",
        ),
        ("Sharing rate", "40% in BASIC A–B, 50% in BASIC C–E, 75% in ENHANCED."),
        ("Sequestration", "2% off what's shared, by law."),
        ("Payment limit", "No more than 10% of the benchmark (20% in ENHANCED)."),
    ]
    s = Figure(
        0,
        "What the engine is: one ACO-year",
        "How gross savings becomes what the ACO keeps. Each step can be the one that decides,"
        " and the engine says which.",
    )
    y = s.y
    for i, (name, detail) in enumerate(steps):
        lines = wrap(detail, 11, 318)
        h = 30 + 15 * len(lines)
        key = name == "Sharing rate"
        s.rect(14, y, 372, h, ACCENT_SOFT if key else SLOT, SOFT_STROKE if key else LINE, rx=8)
        s.circle(31, y + 17, 10, ACCENT if key else INK, BG, 0)
        s.text(31, y + 21, str(i + 1), 11, BG, "middle", 700)
        s.text(50, y + 21, name, 12, INK, weight=650)
        for j, line in enumerate(lines):
            s.text(50, y + 38 + 15 * j, line, 11, BODY)
        y += h
        if i < len(steps) - 1:
            s.arrow(31, y, 31, y + 12)
            y += 12
    y += 14
    s.arrow(200, y - 14, 200, y)
    s.rect(14, y, 372, 46, ACCENT, ACCENT, rx=8)
    s.text(200, y + 19, "What the ACO keeps", 12.5, BG, "middle", 650)
    s.text(200, y + 36, "and the rule that set it", 11, BG, "middle")
    y += 46 + 26
    s.text(14, y, "If spending ran over", 12, INK, weight=650)
    for line in wrap(
        "One-sided tracks owe nothing. Two-sided tracks owe a share of the loss past a minimum,"
        " up to a limit set by benchmark or revenue.",
        11,
        360,
    ):
        y += 15
        s.text(14, y, line, 11, BODY)
    s.h = y + 18
    return s.save("payment")


# ---------------------------------------------------------------------------------------------
# Charts

MEASURES = {
    "admissions": "Hospital stays",
    "snf_discharges": "Nursing-facility stays",
    "snf_length_of_stay": "Nursing-facility days",
    "ed_not_admitted": "ER visits, sent home",
    "primary_care_visits": "Primary care visits",
    "spend_total": "Total spend",
    "spend_inpatient": "Hospital spend",
    "spend_snf": "Nursing-facility spend",
    "spend_outpatient": "Outpatient spend",
    "spend_part_b": "Part B spend",
}
CHOSEN = {
    None: "As published",
    "composition": "Who it serves",
    "flexible": "Who it serves",
    "composition_cost": "Who it serves + risk score",
}


def case_mix(models: dict) -> Path:
    outcomes = models["case_mix"]["outcomes"]
    use = ["admissions", "snf_discharges", "snf_length_of_stay", "ed_not_admitted"]
    use.append("primary_care_visits")
    spend = ["spend_total", "spend_inpatient", "spend_snf", "spend_outpatient", "spend_part_b"]
    earned_use = sum(outcomes[k]["cost_score"]["earned"] for k in use)
    s = Figure(
        0,
        "The risk score earned no place in care use"
        if not earned_use
        else f"The risk score helped {earned_use} of five use measures",
        "Each measure had to pass the rules set before fitting. If no model passed, the page"
        " shows the rate as CMS published it.",
    )
    y = s.y + 4
    s.text(14, y, "Measure", 10.5, SUBTLE)
    s.text(176, y, "Compared on", 10.5, SUBTLE)
    s.text(386, y, "Risk score helped", 10.5, SUBTLE, "end")
    y += 8
    for group, keys in (("Use of care", use), ("Spending", spend)):
        y += 22
        s.text(14, y, group, 12, INK, weight=650)
        y += 6
        for k in keys:
            o = outcomes[k]
            label = CHOSEN[o["chosen"]]
            modeled = o["chosen"] is not None
            s.rect(14, y + 2, 372, 24, SLOT if not modeled else BG, LINE, rx=5)
            s.text(24, y + 18, MEASURES[k], 11.5, BODY)
            s.rect(
                170,
                y + 6,
                150,
                16,
                ACCENT_SOFT if modeled else BG,
                SOFT_STROKE if modeled else GRAY,
                rx=8,
            )
            s.text(245, y + 18, label, 10, ACCENT if modeled else SUBTLE, "middle", 600)
            ok = o["cost_score"]["earned"]
            s.text(366, y + 19, "yes" if ok else "no", 11, ACCENT if ok else SUBTLE, "middle", 650)
            y += 28
    y += 14
    for line in wrap(
        "Hospital stays passed six rules with the risk score in, then failed two added later:"
        " the score has to move with sickness among ACOs whose membership barely changed, and"
        " agree with CMS's own risk-adjusted rate better than the published one does.",
        10.5,
        372,
    ):
        s.text(14, y, line, 10.5, SUBTLE)
        y += 14
    s.h = y + 6
    return s.save("case-mix")


def admissions_tenths() -> Path:
    df = (
        pl.read_parquet(DATA / "aco_year.parquet")
        .filter(pl.col("performance_year") == YEAR)
        .filter(pl.col("admissions").is_not_null() & (pl.col("admissions") > 0))
        .filter(pl.col("savings_rate").is_not_null())
        .sort("admissions")
    )
    xs, ys = df["admissions"].to_list(), df["savings_rate"].to_list()
    n = len(xs)
    # The app's split (apps/aco/lib/drivers.ts, tenths): slices by rank, medians of each.
    groups = [(i * n // 10, (i + 1) * n // 10) for i in range(10)]
    pts = [(statistics.median(xs[a:b]), statistics.median(ys[a:b])) for a, b in groups]
    mx, my = sum(xs) / n, sum(ys) / n
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True)) / sum(
        (x - mx) ** 2 for x in xs
    )
    s = Figure(
        0,
        "Fewer hospital stays, more savings",
        f"PY{YEAR}, {n} ACOs split into tenths by hospital stays. Dots are each tenth's median"
        " savings rate. The dashed line is a straight line through every ACO.",
    )
    x0, x1, y0, y1 = 52, 382, s.y + 16, s.y + 196
    lo_x, hi_x, lo_y, hi_y = 170, 360, 0.0, 0.08
    px = lambda v: x0 + (x1 - x0) * (v - lo_x) / (hi_x - lo_x)  # noqa: E731
    py = lambda v: y1 - (y1 - y0) * (v - lo_y) / (hi_y - lo_y)  # noqa: E731
    for t in (0, 0.02, 0.04, 0.06, 0.08):
        s.line(x0, py(t), x1, py(t), LINE)
        s.text(x0 - 6, py(t) + 4, pct(t), 10, SUBTLE, "end")
    for t in (200, 250, 300, 350):
        s.text(px(t), y1 + 15, str(t), 10, SUBTLE, "middle")
    s.text(
        (x0 + x1) / 2,
        y1 + 31,
        "Hospital stays per 1,000 people (tenth's median)",
        10.5,
        BODY,
        "middle",
    )
    fit = lambda v: my + slope * (v - mx)  # noqa: E731
    s.line(px(lo_x), py(fit(lo_x)), px(hi_x), py(fit(hi_x)), SUBTLE, 1.5, dash=True)
    d = " ".join(f"{'M' if i == 0 else 'L'}{px(x):.1f},{py(y):.1f}" for i, (x, y) in enumerate(pts))
    s.path(d, TIERS["free"], 1.5)
    for i, (x, y) in enumerate(pts):
        s.circle(px(x), py(y), 5, ACCENT, tip=f"Tenth {i + 1}: {x:.0f} stays, {pct(y, 1)} saved")
    (fx, fy), (lx, ly) = pts[0], pts[-1]
    s.text(px(fx) + 8, py(fy) - 6, f"{pct(fy, 1)}, fewest stays", 10.5, INK, weight=600, halo=True)
    s.text(px(lx), py(ly) + 20, f"{pct(ly, 1)}, most", 10.5, INK, "end", 600, halo=True)
    per_100 = slope * 100 * 100  # savings-rate points per 100 more stays per 1,000
    y = y1 + 54
    for line in wrap(
        f"The straight line moves {per_100:+.2f} points per 100 more stays: flat. A few ACOs"
        " with several times the usual use, some saving a lot, hold it level.",
        10.5,
        372,
    ):
        s.text(14, y, line, 10.5, SUBTLE)
        y += 14
    s.h = y + 6
    return s.save("admissions-tenths")


def savings_sources(models: dict) -> Path:
    years = models["savings_sources"]["years"]
    pieces = [
        ("share_own", "Spending vs its own trended past", ACCENT),
        ("share_adjustment", "Regional or prior-savings adjustment", TIERS["nudged"]),
        ("share_risk", "Risk-score growth", TIERS["free"]),
    ]
    shown = ["2022", "2023", "2024"]
    s = Figure(
        0,
        "Savings come mostly from spending, not the target",
        "Share of the spread in savings rates between ACOs that each piece of the target"
        " explains, from CMS's own columns.",
    )
    top, x0, x1, bh = s.y + 8, 56, 386, 30
    for i, yr in enumerate(shown):
        y = top + i * (bh + 12)
        shares = years[yr]["pieces"]["shares"]
        s.text(x0 - 8, y + bh / 2 + 4, f"PY{yr}", 11, BODY, "end")
        x = x0
        for key, name, color in pieces:
            w = (x1 - x0) * max(shares[key]["share"], 0)
            s.rect(x, y, w, bh, color, BG, tip=f"{name}, PY{yr}: {pct(shares[key]['share'])}")
            if w > 30:
                s.text(x + w / 2, y + bh / 2 + 4, pct(shares[key]["share"]), 11, BG, "middle", 650)
            x += w
    y = top + len(shown) * (bh + 12) + 6
    for _key, name, color in pieces:
        s.rect(14, y, 12, 12, color, rx=2)
        s.text(32, y + 10, name, 11, BODY)
        y += 18
    y2025 = years["2025"]["pieces"]
    y += 8
    for line in wrap(
        f"PY2025 is left out: CMS's published risk scores rebuild its adjustment for only"
        f" {y2025['n']} ACOs that year. For them, spending against their own past explains"
        " about all of the spread.",
        10.5,
        372,
    ):
        s.text(14, y, line, 10.5, SUBTLE)
        y += 14
    s.h = y + 6
    return s.save("savings-sources")


MARKET_NAMES = {
    "admissions": "Hospital stays",
    "snf_discharges": "Nursing-facility stays",
    "snf_length_of_stay": "Nursing-facility days",
    "ed_visits": "ER visits",
    "spend_total": "Total spend",
    "spend_inpatient_short_term": "Hospital spend",
    "spend_snf": "Nursing-facility spend",
    "spend_outpatient": "Outpatient spend",
    "spend_home_health": "Home health spend",
    "spend_hospice": "Hospice spend",
}


def market(models: dict) -> Path:
    m = models["market"]["measures"]
    rows = []
    for k, r in m.items():
        kept = r["slope_without_itself"]["estimate"] / r["slope"]["estimate"]
        rows.append((kept, MARKET_NAMES[k], r["shown"]))
    rows.sort(reverse=True)
    passed = sum(1 for _, _, ok in rows if ok)
    s = Figure(
        0,
        f"{passed} of {len(rows)} local measures passed; two missed by a hair",
        "How much of the link between an ACO and its counties survives taking the ACO's own"
        " people out of the county rate. 0.75 was needed.",
    )
    left, row = 140, 22
    x0, x1, lo, hi = 148, 370, 0.65, 1.0
    x = lambda v: x0 + (x1 - x0) * (v - lo) / (hi - lo)  # noqa: E731
    top = s.y + 14
    n = len(rows)
    for t in (0.7, 0.8, 0.9, 1.0):
        s.line(x(t), top - 2, x(t), top + row * n, LINE)
        s.text(x(t), top + row * n + 13, f"{t:.1f}", 10, SUBTLE, "middle")
    s.line(x(0.75), top - 10, x(0.75), top + row * n, INK, 1.5, dash=True)
    s.text(x(0.75) + 4, top - 4, "needed", 10, INK)
    for i, (kept, name, ok) in enumerate(rows):
        y = top + row * i + row / 2 + 2
        s.text(left, y + 4, name, 11, BODY, "end")
        s.line(x(lo), y, x(kept), y, LINE, 1)
        s.circle(x(kept), y, 5, ACCENT if ok else LOW, tip=f"{name}: {kept:.3f}")
        s.text(x(kept) + 9, y + 4, f"{kept:.3f}", 10, BODY if ok else LOW, halo=True)
    y = top + row * n + 32
    s.circle(20, y - 4, 4.5, ACCENT)
    s.text(28, y, "Shown beside the ACO's own rate", 11, BODY)
    s.circle(226, y - 4, 4.5, LOW)
    s.text(234, y, "Left off the page", 11, BODY)
    s.h = y + 16
    return s.save("market")


# Median PY2025 upside at each returned share, from docs/methods/aco-returning-care.md
# ("What this decides", item 3). The 25% base and the reality check are also pinned by
# apps/aco/lib/case-study.test.ts.
UPSIDE = [
    ("Nothing comes back (0%)", 4.3, False),
    ("The assumption (25%)", 3.7, True),
    ("SNF copayment study (33%)", 3.3, False),
    ("Its high end (49%)", 2.6, False),
]
REALITY_CHECK = 1.5


def upside() -> Path:
    s = Figure(
        0,
        "One unsourced number moves the upside",
        "What catching up is worth to the median ACO in PY2025, after the payment rules, by how"
        " much avoided hospital and SNF spend comes back as other care.",
    )
    x0, x1, top, row = 168, 360, s.y + 10, 28
    hi = 5.0
    x = lambda v: x0 + (x1 - x0) * v / hi  # noqa: E731
    for i, (name, v, base) in enumerate(UPSIDE):
        y = top + i * row
        s.text(x0 - 8, y + 15, name, 11, INK if base else BODY, "end", 650 if base else None)
        s.rect(x0, y + 3, x(v) - x0, 18, ACCENT if base else TIERS["free"], rx=3)
        s.text(x(v) + 6, y + 16, f"${v:.1f}M", 11, INK, weight=650 if base else None)
    y = top + len(UPSIDE) * row + 10
    s.line(14, y, 386, y, LINE)
    y += 8
    s.text(x0 - 8, y + 15, "Reality check", 11, BODY, "end")
    s.rect(x0, y + 3, x(REALITY_CHECK) - x0, 18, BG, ACCENT, rx=3, sw=1.5)
    s.text(x(REALITY_CHECK) + 6, y + 16, f"${REALITY_CHECK:.1f}M", 11, INK)
    y += 40
    for line in wrap(
        "The reality check lets the benchmark fall when use does, as benchmarks tend to. It"
        " doesn't use the returned share, so it doesn't move.",
        10.5,
        372,
    ):
        s.text(14, y, line, 10.5, SUBTLE)
        y += 14
    s.h = y + 6
    return s.save("upside")


GAP_NAMES = {
    "admissions": "Hospital stays",
    "snf_discharges": "Nursing-facility stays",
    "snf_length_of_stay": "Nursing-facility days",
    "ed_not_admitted": "ER visits, sent home",
}


def gap_closing(models: dict) -> Path:
    g = models["gap_closing"]
    rows = []
    for k, lever in g["levers"].items():
        h = lever["horizons"]["1"]
        rows.append((GAP_NAMES[k], h, False))
    rows.append(("Every lever it was behind on", g["every_lever"]["horizons"]["1"], True))
    s = Figure(
        0,
        "Catching up happens about as often as luck",
        "ACOs behind their peers' top quarter, a year later. Dot: share at the target, with its"
        " 95% range. Ring: the same count with the years run backwards, which is luck alone.",
    )
    left, row = 150, 30
    x0, x1, lo, hi = 158, 376, 0.0, 0.12
    x = lambda v: x0 + (x1 - x0) * (v - lo) / (hi - lo)  # noqa: E731
    top = s.y + 8
    n = len(rows)
    for t in (0, 0.04, 0.08, 0.12):
        s.line(x(t), top - 2, x(t), top + row * n + 6, LINE)
        s.text(x(t), top + row * n + 19, pct(t), 10, SUBTLE, "middle")
    for i, (name, h, total) in enumerate(rows):
        y = top + row * i + row / 2 + (6 if total else 0)
        if total:
            s.line(14, y - row / 2 - 1, 386, y - row / 2 - 1, LINE)
        label = wrap(name, 11, left - 14)
        for j, part in enumerate(label):
            s.text(
                left,
                y + 4 - 7 * (len(label) - 1) + 13 * j,
                part,
                11,
                INK if total else BODY,
                "end",
                650 if total else None,
            )
        lo_ci, hi_ci = h["reached_ci"]
        s.line(x(lo_ci), y, x(hi_ci), y, TIERS["free"], 3)
        luck = h["beyond_chance"]["backward_reached_share"]
        s.circle(x(luck), y, 6, "none", SUBTLE, 1.5, tip=f"{name}: luck {pct(luck, 1)}")
        share = h["reached_share"]
        s.circle(x(share), y, 4.5, ACCENT, tip=f"{name}: {h['reached']} of {h['followed']}")
        txt = f"{h['reached']} of {h['followed']:,}"
        s.text(max(x(hi_ci), x(luck) + 6) + 6, y + 4, txt, 10, SUBTLE)
    s.h = top + row * n + 38
    return s.save("gap-closing")


def main() -> None:
    models = json.loads((DATA / "model_results.json").read_text())
    for p in (
        data_flow(),
        payment(),
        case_mix(models),
        admissions_tenths(),
        savings_sources(models),
        market(models),
        upside(),
        gap_closing(models),
    ):
        h = p.read_text().split('height="', 2)[1].split('"', 1)[0]
        print(f"{p.relative_to(ROOT)}  height {h}")


if __name__ == "__main__":
    main()
