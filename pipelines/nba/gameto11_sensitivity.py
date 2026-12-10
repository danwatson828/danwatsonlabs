"""Game to 11: which judgment weights do the targets pin down? (ADR-017)

Reads the shards packages/gameto11-engine/src/sensitivity.test.ts writes and summarizes them
into data/gameto11/sensitivity.json, for docs/evals/gameto11-sensitivity.md:

- **Morris elementary effects.** For each weight and target: the mean absolute change in the
  target when the weight alone moves by two thirds of its shipped value (mu*), in units of the
  target's scale (how far is far for it), and the spread of that change (sigma: high when the
  weight's effect depends on the others).
- **Standardized regression coefficients** from the Latin hypercube sample (all weights moving at
  once, 0.75x to 1.25x): a second, independent read of the same question. Their squares are the
  share of the target's variance each weight explains, if the response is close to linear (R^2).
- **Feasibility.** Which sampled settings pass every target, how often each target fails, and
  how far each weight can move with everything still passing.
- **Robustness.** Linear emulators of each target, then linear programs: how close the shipped
  settings come to a band's edge, the most margin any setting in the sampled box gets, and the
  cheapest change that buys margin.

Usage: uv run python -m nba.gameto11_sensitivity <shard dir>
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from nba.gameto11_export import DATA

# Bands and scales, as in sensitivity.test.ts (model spec, section 6).
TARGETS = {
    "C1 average scoring rate": (0.42, 0.48, 0.06),
    "C2 shooting rank, featured": (0.65, 1, 0.1),
    "C2 shooting rank, all": (0.64, 1, 0.1),
    "C2 shooting slope": (0.25, 1, 0.25),
    "C2 worst overshoot": (-1, 0.2, 0.05),
    "C3 shot mix gap": (0, 0.05, 0.05),
    "C4 blocks per inch, ratio": (0.5, 2, 0.5),
    "C5 turnover rank, featured": (0.7, 1, 0.1),
    "C5 turnover rank, all": (0.7, 1, 0.1),
    "C7 Scalabrine's worst": (0.9, 1, 0.05),
    "C8 Shaq vs Tatum": (0.65, 0.8, 0.075),
    "C9 worst underdog": (1 / 7, 0.5, 0.05),
    "C10 shutouts vs a fighter, ratio": (0, 0.6, 0.2),
    "C10 better vs fighter": (0.5, 1, 0.05),
    "C11 much better vs legend mind": (0.55, 1, 0.05),
    "C11 legend mind vs twin": (0.58, 0.72, 0.07),
    "C12 LeBron vs Garnett": (0.6, 1, 0.05),
    "C12 LeBron's shutouts": (0, 0.03, 0.015),
    "C13 SGA vs Towns": (0.52, 0.65, 0.065),
    "C14 guard body vs center body": (1 / 3, 0.5, 0.08),
}
EXTERNAL = "V1 Hall of Fame AUC"
CONSTRAINED = 0.5  # mu* of half a scale or more: the target notices the weight


def load(shards: Path, mode: str) -> list[dict]:
    out = []
    for f in sorted(shards.glob(f"{mode}-*.json")):
        out.extend(json.loads(f.read_text())["results"])
    return out


def morris(trajectories: list[dict]) -> dict:
    import numpy as np

    effects: dict[tuple[str, str], list[float]] = {}
    for t in trajectories:
        steps = t["steps"]
        for before, after in zip(steps, steps[1:], strict=False):
            w = after["moved"]
            sign = 1 if after["mult"][w] > before["mult"][w] else -1
            for target in [*TARGETS, EXTERNAL]:
                scale = TARGETS[target][2] if target in TARGETS else 0.01
                d = sign * (after["y"][target] - before["y"][target]) / scale
                effects.setdefault((w, target), []).append(d)
    weights = sorted({w for w, _ in effects})
    out = {}
    for w in weights:
        out[w] = {}
        for target in [*TARGETS, EXTERNAL]:
            e = np.array(effects[(w, target)])
            out[w][target] = {
                "muStar": round(float(np.mean(np.abs(e))), 3),
                "mu": round(float(np.mean(e)), 3),
                "sigma": round(float(np.std(e, ddof=1)), 3),
            }
    return out


def src(samples: list[dict]) -> dict:
    """Standardized regression coefficients and R^2 per target, from the sample."""
    import numpy as np
    from sklearn.linear_model import LinearRegression

    weights = sorted(samples[0]["mult"])
    x = np.array([[s["mult"][w] for w in weights] for s in samples])
    xs = (x - x.mean(0)) / x.std(0)
    out = {}
    for target in [*TARGETS, EXTERNAL]:
        y = np.array([s["y"][target] for s in samples])
        if y.std() == 0:
            continue
        ys = (y - y.mean()) / y.std()
        m = LinearRegression().fit(xs, ys)
        out[target] = {
            "r2": round(float(m.score(xs, ys)), 3),
            "src": {w: round(float(c), 3) for w, c in zip(weights, m.coef_, strict=True)},
        }
    return out


def feasibility(samples: list[dict]) -> dict:
    import numpy as np

    ok = {t: [lo < s["y"][t] < hi for s in samples] for t, (lo, hi, _) in TARGETS.items()}
    every = [all(ok[t][i] for t in TARGETS) for i in range(len(samples))]
    feasible = [s for s, e in zip(samples, every, strict=True) if e]
    weights = sorted(samples[0]["mult"])
    ranges = {}
    for w in weights:
        v = np.array([s["mult"][w] for s in feasible])
        ranges[w] = (
            {
                "p5": round(float(np.percentile(v, 5)), 3),
                "p95": round(float(np.percentile(v, 95)), 3),
            }
            if len(v) >= 10
            else None
        )
    auc = [s["y"][EXTERNAL] for s in feasible] or [0.0]
    alone = {  # how often each target is the only one failing
        t: sum(
            1
            for i in range(len(samples))
            if not ok[t][i] and all(ok[u][i] for u in TARGETS if u != t)
        )
        for t in TARGETS
    }
    return {
        "samples": len(samples),
        "passEvery": len(feasible),
        "passRate": {t: round(sum(v) / len(v), 3) for t, v in ok.items()},
        "onlyFailure": alone,
        "feasibleRange": ranges,
        "hallOfFameAuc": {
            "feasibleMin": round(min(auc), 3),
            "feasibleMax": round(max(auc), 3),
            "allMin": round(min(s["y"][EXTERNAL] for s in samples), 3),
            "allMax": round(max(s["y"][EXTERNAL] for s in samples), 3),
        },
    }


def _live_bounds(target: str) -> list[tuple[float, int]]:
    """The bounds a target can actually reach: a rank can't pass 1, a gap can't go under 0."""
    lo, hi, _ = TARGETS[target]
    out = []
    if lo > -0.5 and lo != 0:
        out.append((lo, 1))
    if hi < 1 or target.startswith(("C9", "C14")):
        out.append((hi, -1))
    return out


def robustness(samples: list[dict], budgets=(0.1, 0.25, 0.5, 1.0)) -> dict:
    """Linear emulators of every target (the responses are close to linear over +/-25%), then
    linear programs: the least margin at the shipped settings, the most any setting in the
    sampled box can get, and the cheapest way to buy margin under a budget on total change.
    Margins are in each target's scale."""
    import numpy as np
    from scipy.optimize import linprog
    from sklearn.linear_model import LinearRegression
    from sklearn.model_selection import cross_val_score

    weights = sorted(samples[0]["mult"])
    k = len(weights)
    x = np.array([[s["mult"][w] for w in weights] for s in samples])
    rows, rhs, names, emulators = [], [], [], {}
    for target, (_, _, scale) in TARGETS.items():
        y = np.array([s["y"][target] for s in samples])
        m = LinearRegression().fit(x, y)
        emulators[target] = {
            "cvR2": round(float(cross_val_score(LinearRegression(), x, y, cv=5).mean()), 3)
        }
        for bound, sign in _live_bounds(target):
            # margin <= sign * (a.x + b - bound) / scale
            rows.append([*(-sign * m.coef_ / scale)])
            rhs.append(sign * (m.intercept_ - bound) / scale)
            names.append(f"{target} ({'low' if sign == 1 else 'high'})")
    a = np.array(rows)
    b = np.array(rhs)
    shipped = b - a @ np.ones(k)
    order = np.argsort(shipped)

    def solve(budget: float | None) -> dict:
        # Variables: x (k), |x - 1| (k), margin.
        cost = [0.0] * (2 * k) + [-1.0]
        a_ub = [[*r, *([0.0] * k), 1.0] for r in a]
        b_ub = list(b)
        if budget is not None:
            for i in range(k):
                for sign in (1, -1):
                    row = [0.0] * (2 * k + 1)
                    row[i], row[k + i] = sign, -1.0
                    a_ub.append(row)
                    b_ub.append(sign * 1.0)
            a_ub.append([0.0] * k + [1.0] * k + [0.0])
            b_ub.append(budget)
        res = linprog(
            cost,
            A_ub=a_ub,
            b_ub=b_ub,
            bounds=[(0.75, 1.25)] * k + [(0, None)] * k + [(None, None)],
        )
        xs = res.x[:k]
        margins = b - a @ xs
        return {
            "leastMargin": round(float(res.x[-1]), 3),
            "moves": {
                w: round(float(v), 3)
                for w, v in zip(weights, xs, strict=True)
                if abs(v - 1) > 0.005
            },
            "binding": [names[i] for i in np.argsort(margins)[:6]],
        }

    return {
        "emulators": emulators,
        "shipped": {
            "leastMargin": round(float(shipped[order[0]]), 3),
            "closest": {names[i]: round(float(shipped[i]), 3) for i in order[:6]},
        },
        "best": solve(None),
        "budgets": {str(bud): solve(bud) for bud in budgets},
    }


# Plain names for the chart, in the words of params.ts.
LABELS = {
    "turnover.ballSecurity": "Ball security, on turnovers",
    "turnover.quickness": "Quickness gap, on turnovers",
    "turnover.handleBelow": "Weak handle, on turnovers",
    "turnover.handleAbove": "Strong handle, on turnovers",
    "moveChoice.signatureBoost": "Signature move, how often",
    "separation.quickness": "Quickness gap, getting open",
    "separation.creation": "Shot creation, getting open",
    "separation.handleBelow": "Weak handle, getting open",
    "separation.handleAbove": "Strong handle, getting open",
    "separation.sag": "Defender sags off a non-shooter",
    "separation.onBallDefense": "On-ball defense, getting open",
    "separation.reach": "Defender's reach, getting open",
    "block.rimProtection": "Rim protection, blocks",
    "block.leap": "Leap gap, blocks",
    "make.skill": "Shooting skill, makes",
    "make.sizeAtLevel.open": "Defender's size on open shots",
    "make.signature": "Signature move, how well",
    "make.selfCreation": "Proven shot-maker bonus",
    "make.rimLeap": "Leap gap at the rim",
    "make.postHeight": "Height in the post",
    "make.postWeight": "Weight in the post",
    "make.postStrength": "Strength in the post",
    "foul.foulDraw": "Drawing fouls",
    "form.sd": "Game-day form, spread",
    "mental.fightOffense": "Fight when trailing, offense",
    "mental.fightDefense": "Fight when trailing, defense",
    "mental.clutch": "Clutch",
    "mental.aura": "Aura",
    "rebound.skill": "Rebounding skill",
    "rebound.leap": "Leap gap, rebounds",
}
NUDGED = 0.2  # mu* from a fifth to half a scale: the target moves, but within its band


def tier(mu_star: float) -> str:
    return "pinned" if mu_star >= CONSTRAINED else "nudged" if mu_star >= NUDGED else "free"


def chart(by_weight: dict, out: Path) -> None:
    """Ranked bars: each weight's largest mu* over the targets. An SVG that follows the reader's
    light or dark setting; each bar's tooltip names the target it moves most."""
    from html import escape

    rows = []
    for w, by_t in by_weight.items():
        mu, t = max((v["muStar"], t) for t, v in by_t.items() if t in TARGETS)
        rows.append((mu, w, t))
    rows.sort(reverse=True)
    width, left, right, top, row = 480, 196, 40, 74, 17
    plot = width - left - right
    top_mu = max(3.0, max(r[0] for r in rows))
    x = lambda v: left + plot * v / top_mu  # noqa: E731
    height = top + row * len(rows) + 30
    svg = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}" font-family="system-ui, sans-serif" font-size="11">',
        "<style>",
        ".bg{fill:#fff}.ink{fill:#191919}.ink2{fill:#666}.rule{stroke:#d9d9d9}",
        ".pinned{fill:#1757ac}.nudged{fill:#338ced}.free{fill:#84b9f3}",
        "@media (prefers-color-scheme: dark){.bg{fill:#191919}.ink{fill:#efefef}"
        ".ink2{fill:#9c9c9c}.rule{stroke:#383838}.pinned{fill:#9dc8f7}.nudged{fill:#338ced}"
        ".free{fill:#1757ac}}",
        "</style>",
        f'<rect class="bg" width="{width}" height="{height}"/>',
        '<text class="ink" x="8" y="18" font-size="13" font-weight="600">'
        "How far each setting moves the target it moves most</text>",
        '<text class="ink2" x="8" y="34">Mean change per two-thirds step, in that target\'s'
        " scale. Morris, 10 runs of 31.</text>",
    ]
    legend = [
        ("pinned", "Pinned, 0.5+"),
        ("nudged", "Nudged, 0.2-0.5"),
        ("free", "Free, under 0.2"),
    ]
    lx = 8
    for cls, text in legend:
        svg.append(f'<rect class="{cls}" x="{lx}" y="45" width="10" height="10" rx="2"/>')
        svg.append(f'<text class="ink" x="{lx + 14}" y="54">{text}</text>')
        lx += 14 + 7 * len(text) + 16
    bottom = top + row * len(rows)
    for v in (0, 1, 2, 3, NUDGED, CONSTRAINED):  # ticks, then the tier lines, dashed
        if v > top_mu:
            continue
        dash = ' stroke-dasharray="3 3"' if v in (NUDGED, CONSTRAINED) else ""
        svg.append(
            f'<line class="rule" x1="{x(v):.1f}" x2="{x(v):.1f}" y1="{top - 4}" '
            f'y2="{bottom}" stroke-width="1"{dash}/>'
        )
        if not dash:
            svg.append(
                f'<text class="ink2" x="{x(v):.1f}" y="{bottom + 13}" '
                f'text-anchor="middle">{v:g}</text>'
            )
    for i, (mu, w, t) in enumerate(rows):
        y = top + i * row
        svg.append(
            f'<text class="ink" x="{left - 8}" y="{y + 11}" text-anchor="end">'
            f"{escape(LABELS.get(w, w))}</text>"
        )
        svg.append(
            f'<rect class="{tier(mu)}" x="{left}" y="{y + 3}" width="{max(x(mu) - left, 2):.1f}" '
            f'height="{row - 6}" rx="2"><title>{escape(w)}: {mu:.2f} on {escape(t)}</title></rect>'
        )
        svg.append(f'<text class="ink2" x="{x(mu) + 4:.1f}" y="{y + 11}">{mu:.2f}</text>')
    svg.append(
        f'<text class="ink2" x="8" y="{height - 4}">Model 0.8.0. Each weight from 0.5x to 1.5x its'
        " shipped value; 2,000 games a run.</text>"
    )
    svg.append("</svg>")
    out.write_text("\n".join(svg) + "\n")


def summarize(
    shards: Path,
    out: Path = DATA / "sensitivity.json",
    figure: Path = DATA.parent.parent / "docs" / "evals" / "gameto11-sensitivity.svg",
) -> dict:
    traj = load(shards, "morris")
    samples = load(shards, "sample")
    m = morris(traj)
    report = {
        "about": "Sensitivity of Game to 11's targets to its judgment weights (ADR-017).",
        "morris": {"trajectories": len(traj), "byWeight": m},
        "tiers": {
            w: tier(max(v["muStar"] for t, v in by_t.items() if t in TARGETS))
            for w, by_t in m.items()
        },
        "constrainedBy": {
            w: sorted(t for t, v in byT.items() if t in TARGETS and v["muStar"] >= CONSTRAINED)
            for w, byT in m.items()
        },
        "regression": src(samples),
        "feasibility": feasibility(samples),
        "robustness": robustness(samples),
    }
    out.write_text(json.dumps(report, indent=1, sort_keys=True) + "\n")
    chart(m, figure)
    return report


if __name__ == "__main__":
    r = summarize(Path(sys.argv[1]))
    print(json.dumps({k: r[k] for k in ("constrainedBy", "robustness")}, indent=1))
