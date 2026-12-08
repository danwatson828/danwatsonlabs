"""Targets 2-4, all about team records.

2. **Preseason wins:** final wins from what's known before opening night.
3. **In-season wins:** final wins from the season so far, after 10, 20, 30, 41 and 60 games.
4. **Later seasons:** win% one, two and three seasons on (where a team's later draft picks land).

Production for 2 and 3 is apps/trades/lib/season.ts: a preseason prior (OLS of final rating on
roster strength and last season's rating), updated with the opponent-adjusted margin so far by
precision, and the rest of the schedule played out, each game decided at the spread fitted on
who won (win_sd_before). The app plays it 400 times; here the same
expectation is computed exactly (sum over remaining games of the win probability with each
team's strength uncertainty folded in), so there's no simulation noise. Production for 4 is the
win% carryover in apps/trades/lib/draft.ts on main.
"""

from __future__ import annotations

from collections import defaultdict
from math import erf, sqrt

import numpy as np
import pandas as pd

from models import learners as L
from models.data import (
    RATE_STATS,
    SHORT,
    YEARS_FROM,
    drafted,
    game_score,
    games,
    player_lines,
    team_seasons,
    years_in,
)
from models.harness import Model, Result, rolling_origin
from models.players import PRIOR_MINUTES, WEIGHTS, app_predictions, first_backtest, league_rates

CHECKPOINTS = [10, 20, 30, 41, 60]
ROTATION = 8


def phi(z):
    z = np.asarray(z, dtype=float)
    return 0.5 * (1 + np.vectorize(erf)(z / sqrt(2)))


# ── Ratings from games ─────────────────────────────────────────────────────────────────────


def srs(played, edge: float) -> dict[str, float]:
    """Simple Rating System: least squares of margin = home - away + edge, centered on zero."""
    codes = sorted({g[1] for g in played} | {g[2] for g in played})
    idx = {c: i for i, c in enumerate(codes)}
    A = np.zeros((len(played), len(codes)))
    m = np.zeros(len(played))
    for k, (_, h, a, hs, as_) in enumerate(played):
        A[k, idx[h]] = 1
        A[k, idx[a]] = -1
        m[k] = hs - as_ - edge
    r = np.linalg.lstsq(A, m, rcond=None)[0]
    r -= r.mean()
    return {c: float(r[i]) for c, i in idx.items()}


def full_seasons() -> list[int]:
    return sorted(s for s in games() if s not in SHORT)


def edge_before(season: int) -> float:
    ss = [s for s in full_seasons() if s < season][-3:]
    gs = [g for s in ss for g in games()[s]]
    return float(np.mean([g[3] - g[4] for g in gs])) if gs else 0.0


_FINAL: dict[int, dict[str, float]] = {}


def final_srs(season: int) -> dict[str, float]:
    if season not in _FINAL:
        _FINAL[season] = srs(games()[season], edge_before(season + 1))
    return _FINAL[season]


def recent_full(season: int) -> list[int]:
    """The five full seasons before `season`, for the spread and the drift (the app's recentFull):
    margins have widened with scoring."""
    return [s for s in full_seasons() if s < season][-5:]


def game_sd_before(season: int) -> float:
    ss = n = 0.0
    count = 0
    for s in recent_full(season):
        r = final_srs(s)
        e = edge_before(s + 1)
        for _, h, a, hs, as_ in games()[s]:
            ss += (hs - as_ - (r[h] - r[a] + e)) ** 2
            n += 1
        count += 1
    return sqrt(ss / (n - 30 * count))


def _season_sd2(season: int) -> float:
    """One game's margin spread around that season's final ratings, squared (n - 30 dof)."""
    r, e = final_srs(season), edge_before(season + 1)
    played = games()[season]
    ss = sum((hs - as_ - (r[h] - r[a] + e)) ** 2 for _, h, a, hs, as_ in played)
    return ss / (len(played) - 30)


def rating_noise(season: int) -> float:
    """The luck in one final rating, as a variance: that season's margin spread over the games
    each team played (the app's ratingNoise)."""
    return _season_sd2(season) / (2 * len(games()[season]) / 30)


WIN_SD_RANGE = (4.0, 30.0)


def fit_win_sd(gaps: np.ndarray, home_won: np.ndarray) -> float:
    """player-model's fitWinSd: the probit scale s in P(home wins) = Phi(gap / s), by maximum
    likelihood, golden-section search on 4-30 points (the log-likelihood is concave in 1 / s)."""

    def loglik(s: float) -> float:
        p = phi(gaps / s)
        return float(np.sum(np.log(np.maximum(1e-300, np.where(home_won, p, 1 - p)))))

    lo, hi = WIN_SD_RANGE
    r = (sqrt(5) - 1) / 2
    x1, x2 = hi - r * (hi - lo), lo + r * (hi - lo)
    f1, f2 = loglik(x1), loglik(x2)
    while hi - lo > 1e-6:
        if f1 < f2:
            lo, x1, f1 = x1, x2, f2
            x2 = lo + r * (hi - lo)
            f2 = loglik(x2)
        else:
            hi, x2, f2 = x2, x1, f1
            x1 = hi - r * (hi - lo)
            f1 = loglik(x1)
    return (lo + hi) / 2


def win_sd_before(season: int) -> float:
    """The spread that decides who wins one game (the app's winSdBefore): a probit fit of every
    winner on the two teams' final ratings plus the edge, pooled over the five full seasons
    before `season`. Blowouts widen margins without changing winners, so it's under
    game_sd_before."""
    gaps, won = [], []
    for s in recent_full(season):
        r, e = final_srs(s), edge_before(s + 1)
        for _, h, a, hs, as_ in games()[s]:
            gaps.append(r[h] - r[a] + e)
            won.append(hs > as_)
    return fit_win_sd(np.array(gaps), np.array(won))


def split_at(played, per_team: int):
    """Same cut as player-model's splitAt: whole days, up to per_team games a team on average."""
    teams = len({g[1] for g in played} | {g[2] for g in played})
    target = per_team * teams / 2
    s = sorted(played, key=lambda g: g[0])
    cut = 0
    while cut < len(s):
        day = s[cut][0]
        end = cut
        while end < len(s) and s[end][0] == day:
            end += 1
        if end > target:
            break
        cut = end
    return s[:cut], s[cut:]


def drift_before(season: int) -> float:
    edge = edge_before(season)
    sd = game_sd_before(season)
    ss = sampling = 0.0
    n = 0
    for s in recent_full(season):
        before, after = split_at(games()[s], 41)
        a, b = srs(before, edge), srs(after, edge)
        n1 = 2 * len(before) / len(a)
        n2 = 2 * len(after) / len(b)
        for code, r in a.items():
            if code in b:
                ss += (b[code] - r) ** 2
                sampling += sd**2 * (1 / n1 + 1 / n2)
                n += 1
    return sqrt(max(0.0, (ss - sampling) / n)) if n else 0.0


# ── Rosters ────────────────────────────────────────────────────────────────────────────────


def roster_strength(first: int | None = None, last: int = 2025) -> pd.DataFrame:
    """Each team-season's top-8 projected Game Score (the app's projections: ridge where a player
    had games the season before, else 3-2-1; players placed on the team they played most for that
    season), centered on the season's league average."""
    if first is None:
        first = first_backtest()
    lines = player_lines()
    app = app_predictions(first, last)
    by = {(r.id, r.season): r for r in lines.itertuples(index=False)}
    out = []
    for t in range(first, last + 1):
        league = league_rates(lines, [t - 1, t - 2, t - 3])
        team_gs: dict[str, list[float]] = defaultdict(list)
        for r in lines[lines.season == t].itertuples(index=False):
            if not r.team:
                continue
            hist = [(w, by.get((r.id, t - 1 - i))) for i, w in enumerate(WEIGHTS)]
            hist = [(w, h) for w, h in hist if h is not None and h.gp > 0]
            w_min = sum(w * h.min for w, h in hist)
            if not hist or w_min <= 0:
                continue
            last1 = hist[0][1]
            mpg = last1.min / last1.gp
            per_min = {
                k: (sum(w * getattr(h, k) for w, h in hist) + PRIOR_MINUTES * league[k])
                / (w_min + PRIOR_MINUTES)
                for k in RATE_STATS
            }
            team_gs[r.team].append(app.get((r.id, t), float(game_score(per_min)) * mpg))
        rows = [
            {"season": t, "team": code, "strength": sum(sorted(gs, reverse=True)[:ROTATION])}
            for code, gs in team_gs.items()
        ]
        df = pd.DataFrame(rows)
        df["strength"] -= df.strength.mean()
        out.append(df)
    return pd.concat(out, ignore_index=True)


def experience() -> pd.DataFrame:
    """Minutes-weighted years in the league and the share of minutes to players in their first
    three seasons, per team-season (single-team lines only)."""
    lines = player_lines()
    first = lines.groupby("id").season.min().to_dict()
    picks = drafted()
    lines = lines[(lines.teams == 1) & lines.team.notna()].copy()
    lines["years"] = [
        years_in(s, picks[i][0] if i in picks else None, first.get(i))
        for i, s in zip(lines.id, lines.season, strict=True)
    ]
    lines["wy"] = lines["min"] * lines.years
    lines["young"] = lines["min"] * (lines.years <= 2)
    g = lines.groupby(["team", "season"])[["min", "wy", "young"]].sum().reset_index()
    g["exp"] = g.wy / g["min"]
    g["youth"] = g.young / g["min"]
    return g[["team", "season", "exp", "youth"]]


# ── Target 2 and 3: wins this season ───────────────────────────────────────────────────────


#: The app's preseason prior: final rating on roster strength and last season's rating.
PRIOR = ("strength", "last_srs")


def _prior_fit(points: pd.DataFrame, season: int, cols=PRIOR):
    """Coefficients and the strength's uncertainty: the miss against final ratings with the
    luck in a final rating taken out (the simulation draws that luck again, game by game)."""
    tr = points[(points.season < season) & ~points.season.isin(SHORT)].dropna(subset=list(cols))
    X = np.column_stack([np.ones(len(tr)), *[tr[c] for c in cols]])
    coef, *_ = np.linalg.lstsq(X, tr.final_srs, rcond=None)
    resid = tr.final_srs - X @ coef
    miss2 = float((resid**2).sum() / (len(tr) - X.shape[1]))
    luck = float(np.mean([rating_noise(s) for s in tr.season]))
    return coef, sqrt(miss2 - luck)


def prior_points() -> pd.DataFrame:
    """One row per team-season: roster strength, final and last ratings, and last season's record
    and experience (the prior's inputs and the challengers')."""
    strength = roster_strength()
    ts = team_seasons()
    exp = experience()
    strength["final_srs"] = [
        final_srs(s)[c] for s, c in zip(strength.season, strength.team, strict=True)
    ]
    strength["last_srs"] = [
        final_srs(s - 1).get(c) if (s - 1) in games() else np.nan
        for s, c in zip(strength.season, strength.team, strict=True)
    ]
    last = ts.rename(columns={"abbreviation": "team"}).assign(season=lambda d: d.season + 1)
    last = last.assign(last_winpct=last.wins / last.gp, last_margin=last.margin)[
        ["team", "season", "last_winpct", "last_margin"]
    ]
    exp_last = exp.assign(season=exp.season + 1).rename(
        columns={"exp": "last_exp", "youth": "last_youth"}
    )
    return strength.merge(last, on=["team", "season"], how="left").merge(
        exp_last, on=["team", "season"], how="left"
    )


def build_season_rows(prior_cols=PRIOR) -> pd.DataFrame:
    """One row per team, season and checkpoint (0 = preseason), with the production forecast."""
    points = prior_points()
    out = []
    seasons = [s for s in full_seasons() if s in set(points.season)]
    for t in seasons:
        # A season needs a full one before it for the home edge and one game's spread.
        if not any(x < t for x in full_seasons()):
            continue
        # Production needs a prior fitted on two full seasons before; earlier seasons only train
        # the challengers, which use raw inputs.
        fitted = len([s for s in seasons if s < t]) >= 2
        coef, prior_sd = (
            _prior_fit(points, t, prior_cols) if fitted else (np.zeros(len(prior_cols) + 1), 10.0)
        )
        edge, gsd, drift = edge_before(t), game_sd_before(t), drift_before(t)
        wsd = win_sd_before(t)
        played = games()[t]
        pts = points[points.season == t].set_index("team")
        final_wins = defaultdict(int)
        for _, h, a, hs, as_ in played:
            final_wins[h if hs > as_ else a] += 1
        fill = points[list(prior_cols)].mean()
        prior = {
            c: coef[0]
            + sum(
                k * (fill[f] if pd.isna(r[f]) else r[f])
                for k, f in zip(coef[1:], prior_cols, strict=True)
            )
            for c, r in pts.iterrows()
        }
        for at in [0, *CHECKPOINTS]:
            if at:
                before, after = split_at(played, at)
                rating = srs(before, edge)
            else:
                before, after, rating = [], sorted(played), {}
            w = defaultdict(int)
            gp = defaultdict(int)
            pf = defaultdict(int)
            for _, h, a, hs, as_ in before:
                w[h if hs > as_ else a] += 1
                gp[h] += 1
                gp[a] += 1
                pf[h] += hs - as_
                pf[a] += as_ - hs
            post = {}
            for c in pts.index:
                g = gp[c]
                if g:
                    p, d = 1 / prior_sd**2, g / gsd**2
                    post[c] = ((prior[c] * p + rating.get(c, 0.0) * d) / (p + d), 1 / sqrt(p + d))
                else:
                    post[c] = (prior[c], prior_sd)
            spread = {c: post[c][1] ** 2 + (drift**2 if at else 0.0) for c in pts.index}
            exp_rest = defaultdict(float)
            rest = defaultdict(int)
            opp = defaultdict(float)
            home = defaultdict(int)
            for _, h, a, *_r in after:
                p = float(
                    phi((post[h][0] - post[a][0] + edge) / sqrt(wsd**2 + spread[h] + spread[a]))
                )
                exp_rest[h] += p
                exp_rest[a] += 1 - p
                rest[h] += 1
                rest[a] += 1
                # Schedule left, from what's known: opponents' roster strength and rating so far.
                opp[h] += pts.strength.get(a, 0.0) + rating.get(a, 0.0)
                opp[a] += pts.strength.get(h, 0.0) + rating.get(h, 0.0)
                home[h] += 1
            for c, r in pts.iterrows():
                g = gp[c]
                out.append(
                    {
                        "season": t,
                        "team": c,
                        "key": f"{c}-{t}",
                        "checkpoint": at,
                        "actual": final_wins[c],
                        "production": w[c] + exp_rest[c] if fitted else np.nan,
                        "wins": w[c],
                        "gp": g,
                        "rest": rest[c],
                        "rest_actual": (final_wins[c] - w[c]) / max(1, rest[c]),
                        "final_pct": final_wins[c] / 82,
                        "winpct": w[c] / g if g else 0.5,
                        "margin": pf[c] / g if g else 0.0,
                        "rating": rating.get(c, 0.0),
                        "opp": opp[c] / max(1, rest[c]),
                        "home_share": home[c] / max(1, rest[c]),
                        "strength": r.strength,
                        "last_srs": r.last_srs,
                        "last_winpct": r.last_winpct,
                        "last_margin": r.last_margin,
                        "last_exp": r.last_exp,
                        "last_youth": r.last_youth,
                    }
                )
    df = pd.DataFrame(out)
    return df.fillna({"last_exp": df.last_exp.mean(), "last_youth": df.last_youth.mean()})


#: Raw inputs only: the challengers learn their own blend of roster, last season and results.
PRE_FEATURES = ["strength", "last_srs", "last_winpct", "last_margin", "last_exp", "last_youth"]
IN_FEATURES = [
    "checkpoint",
    "gp",
    "winpct",
    "margin",
    "rating",
    "opp",
    "home_share",
    "strength",
    "last_srs",
    "last_winpct",
    "last_exp",
]


def _col(name, family, col, note=""):
    return Model(name, family, lambda _tr, te: te[col].to_numpy(), note)


def preseason_models() -> list[Model]:
    to_wins = lambda df, p: p * 82  # noqa: E731
    return [
        _col("41 wins for everyone", "baseline", "flat"),
        _col("Last season's wins", "baseline", "last_wins"),
        _col(
            "Production (roster + last rating, simulated)",
            "production",
            "production",
            "In the app today",
        ),
        L.ols("OLS, 6 features", PRE_FEATURES, "final_pct", to_wins),
        L.ridge("Ridge, 6 features", PRE_FEATURES, "final_pct", to_wins),
        L.binomial_glm("GLM, binomial logit", PRE_FEATURES, "final_pct", "games", to_wins),
        L.forest("Random forest", PRE_FEATURES, "final_pct", to_wins),
        L.xgboost("XGBoost", PRE_FEATURES, "final_pct", to_wins),
    ]


def in_season_models() -> list[Model]:
    def to_wins(df, p):
        return df.wins.to_numpy() + df.rest.to_numpy() * np.clip(p, 0, 1)

    ridge = L.ridge("Ridge, 11 features", IN_FEATURES, "rest_actual", to_wins, weight="rest")
    xgb = L.xgboost("XGBoost", IN_FEATURES, "rest_actual", to_wins, weight="rest")
    return [
        _col("Pace (record so far, scaled to 82)", "baseline", "pace"),
        _col(
            "Production (prior + results, simulated)",
            "production",
            "production",
            "In the app today",
        ),
        L.ols("OLS, 11 features", IN_FEATURES, "rest_actual", to_wins, weight="rest"),
        ridge,
        L.binomial_glm("GLM, binomial logit", IN_FEATURES, "rest_actual", "rest", to_wins),
        L.forest("Random forest", IN_FEATURES, "rest_actual", to_wins, weight="rest"),
        xgb,
        L.average("Average of ridge and XGBoost", [ridge, xgb]),
    ]


def run_preseason(rows: pd.DataFrame) -> Result:
    pre = rows[rows.checkpoint == 0].copy()
    ts = team_seasons().rename(columns={"abbreviation": "team"})
    lastw = ts.assign(season=ts.season + 1, last_wins=ts.wins / ts.gp * 82)[
        ["team", "season", "last_wins"]
    ]
    pre = pre.merge(lastw, on=["team", "season"], how="left")
    pre = pre.assign(flat=41.0, games=82.0, last_wins=pre.last_wins.fillna(41.0))
    test = sorted(pre[pre.production.notna()].season.unique())
    return rolling_origin(
        pre,
        preseason_models(),
        truth="actual",
        test_seasons=test,
        cluster="key",
        target="preseason",
    )


def run_in_season(rows: pd.DataFrame) -> Result:
    ins = rows[rows.checkpoint > 0].copy()
    ins["pace"] = ins.winpct * 82
    test = sorted(ins[ins.production.notna()].season.unique())
    return rolling_origin(
        ins,
        in_season_models(),
        truth="actual",
        test_seasons=test,
        cluster="key",
        target="in_season",
    )


# ── Target 4: later seasons ────────────────────────────────────────────────────────────────

LATER_FEATURES = ["winpct", "margin", "net", "exp", "youth"]


def build_later_rows(lags=(1, 2, 3)) -> pd.DataFrame:
    ts = team_seasons().rename(columns={"abbreviation": "team"})
    ts = ts[(ts.gp > 0) & (ts.season >= YEARS_FROM)].assign(
        winpct=lambda d: d.wins / d.gp, net=lambda d: d.netRating
    )
    exp = experience()
    base = ts.merge(exp, on=["team", "season"], how="inner")[["team", "season", *LATER_FEATURES]]
    later = ts[["team", "season", "winpct"]].rename(columns={"season": "target", "winpct": "later"})
    out = []
    for k in lags:
        df = base.assign(target=base.season + k, lag=k).merge(later, on=["team", "target"])
        out.append(df)
    df = pd.concat(out, ignore_index=True)
    df["key"] = df.team + "-" + df.season.astype(str)
    df["games"] = 82.0
    return df


LATER_APP = "Margin + roster years (the app)"


def later_models() -> list[Model]:
    def persistence(train, test):
        x = train.winpct - 0.5
        rho = float((x * (train.later - 0.5)).sum() / (x**2).sum())
        return 0.5 + rho * (test.winpct.to_numpy() - 0.5)

    def margin_exp(train, test):
        mean_exp = train.exp.mean()
        X = np.column_stack([train.margin, train.exp - mean_exp])
        b, *_ = np.linalg.lstsq(X, train.later - 0.5, rcond=None)
        return 0.5 + b[0] * test.margin.to_numpy() + b[1] * (test.exp.to_numpy() - mean_exp)

    ridge = L.ridge("Ridge, 5 features", LATER_FEATURES, "later", season="target")
    xgb = L.xgboost("XGBoost", LATER_FEATURES, "later", season="target")
    return [
        Model(".500 for everyone", "baseline", lambda _tr, te: np.full(len(te), 0.5)),
        Model(
            "Win% carried forward (old app)",
            "previous",
            persistence,
            "The app's model until the draft update",
        ),
        Model(LATER_APP, "production", margin_exp, "In the app today"),
        L.ols("OLS, 5 features", LATER_FEATURES, "later", season="target"),
        ridge,
        L.binomial_glm("GLM, binomial logit", LATER_FEATURES, "later", "games"),
        L.forest("Random forest", LATER_FEATURES, "later", season="target"),
        xgb,
        L.average("Average of ridge and XGBoost", [ridge, xgb]),
    ]


def run_later(rows: pd.DataFrame, lag: int) -> Result:
    df = rows[rows.lag == lag]
    seasons = sorted(df.target.unique())
    # Test a season only once three seasons of outcomes known at forecast time can train it.
    test = [t for t in seasons if len([s for s in seasons if s <= t - lag]) >= 3]
    return rolling_origin(
        df,
        later_models(),
        truth="later",
        test_seasons=test,
        season="target",
        known_by=lambda t: t - lag,
        cluster="key",
        target=f"later_{lag}",
        scale=82.0,
    )
