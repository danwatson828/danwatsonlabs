"""Do ACOs behind their target catch up, and how much of it is luck?

Rules: docs/methods/aco-gap-closing.md. Descriptive. Nothing here changes a dollar in the app.
"""

import numpy as np
import polars as pl

from aco.casemix import OUTCOMES

YEARS = (2022, 2023, 2024, 2025)
LEVERS = ("admissions", "snf_discharges", "snf_length_of_stay", "ed_not_admitted")
HORIZONS = (1, 2, 3)
# As the app sets them: apps/aco/lib/performance.ts and peers.ts.
MIN_PEERS = 10
TOP_QUARTER = 0.25  # lower is better on every lever
BANDS = (0.05, 0.10, 0.20)

ENOUGH = 50
STABLE = 0.10
SAME_PEERS = 0.10
DRAWS = 2_000
SEED = 20261204
_EPS = 1e-9


def _r(x: float) -> float:
    return float(f"{x:.6g}")


def rows(df: pl.DataFrame) -> pl.DataFrame:
    """Full-year ACOs, with what the app's default peers match on."""
    return (
        df.filter(~pl.col("mid_year_termination") & pl.col("performance_year").is_in(YEARS))
        .select(
            "aco_id",
            "performance_year",
            pl.when(pl.col("track") == "ENHANCED")
            .then(pl.lit("ENHANCED"))
            .otherwise(pl.lit("BASIC"))
            .alias("family"),
            "revenue_category",
            (
                (pl.col("assigned_beneficiaries") >= 10_000).cast(pl.Int8)
                + (pl.col("assigned_beneficiaries") >= 20_000).cast(pl.Int8)
            ).alias("size"),
            *[OUTCOMES[m][0].alias(m) for m in LEVERS],
        )
        .sort("performance_year", "aco_id")
    )


def _target(value: float, peers: np.ndarray) -> float | None:
    """The top-quarter rate, or None where the app would ask for no change."""
    peers = peers[np.isfinite(peers)]
    if not np.isfinite(value) or value == 0 or len(peers) < MIN_PEERS:
        return None
    beaten = (peers > value).mean() + (peers == value).mean() / 2
    if beaten >= 1 - TOP_QUARTER:
        return None
    rate = float(np.quantile(peers, TOP_QUARTER))
    return rate if rate < value else None


def _targets(d: pl.DataFrame, peers) -> pl.DataFrame:
    out = []
    for (year,), g in d.group_by(["performance_year"], maintain_order=True):
        ids = g["aco_id"].to_list()
        near = peers(g, year)
        for lever in LEVERS:
            v = g[lever].cast(pl.Float64).fill_null(np.nan).to_numpy()
            for i, aco in enumerate(ids):
                if near[i] is None:
                    continue
                t = _target(v[i], v[near[i]])
                if t is not None:
                    out.append((aco, year, lever, float(v[i]), t))
    return pl.DataFrame(
        out,
        schema={
            "aco_id": pl.String,
            "performance_year": pl.Int64,
            "lever": pl.String,
            "rate": pl.Float64,
            "target": pl.Float64,
        },
        orient="row",
    )


def contract_targets(d: pl.DataFrame) -> pl.DataFrame:
    """Against ACOs with the same track family, revenue category and size band."""

    def peers(g, _year):
        keys = list(g.select("family", "revenue_category", "size").iter_rows())
        groups: dict = {}
        for i, k in enumerate(keys):
            groups.setdefault(k, []).append(i)
        return [np.array([j for j in groups[k] if j != i], dtype=int) for i, k in enumerate(keys)]

    return _targets(d, peers)


def similar_targets(d: pl.DataFrame, tables: dict) -> pl.DataFrame:
    """Against the ACOs whose people are most alike, as listed in case_mix.json."""

    def peers(g, year):
        t = tables[str(year)]
        listed = dict(zip(t["aco_id"], t["similar"], strict=True))
        at = {aco: i for i, aco in enumerate(g["aco_id"])}
        out = []
        for aco in g["aco_id"]:
            near = listed.get(aco)
            out.append(
                None
                if near is None
                else np.array([at[t["aco_id"][j]] for j in near if t["aco_id"][j] in at], dtype=int)
            )
        return out

    return _targets(d, peers)


def starts(d: pl.DataFrame, targets: pl.DataFrame, base: int, later: int) -> pl.DataFrame:
    """Every ACO behind a target in `base`, and where it stood in `later` on the base year's terms.

    `later` may be the earlier year: that is the luck comparison.
    """

    def long(year):
        return (
            d.filter(pl.col("performance_year") == year)
            .unpivot(LEVERS, index="aco_id", variable_name="lever", value_name="value")
            .with_columns(pl.col("value").cast(pl.Float64))
            .filter(pl.col("value") > 0)
        )

    both = long(base).join(long(later), on=["aco_id", "lever"], suffix="_later")
    national = both.group_by("lever").agg(
        (pl.col("value_later") / pl.col("value")).median().alias("national")
    )
    return (
        targets.filter(pl.col("performance_year") == base)
        .join(long(later), on=["aco_id", "lever"], how="left")
        .join(national, on="lever", how="left")
        .with_columns((pl.col("value") / pl.col("national")).alias("then"))
        .select(
            "aco_id",
            "lever",
            pl.lit(base).alias("base"),
            "rate",
            "target",
            (1 - pl.col("target") / pl.col("rate")).alias("gap"),
            (pl.col("rate") / pl.col("target")).log().alias("log_gap"),
            (pl.col("rate") / pl.col("then")).log().alias("moved"),
            (pl.col("then") <= pl.col("target") * (1 + _EPS)).alias("reached"),
            pl.col("then").is_null().alias("left"),
        )
        .sort("lever", "aco_id")
    )


def lasting(d: pl.DataFrame, targets: pl.DataFrame, base: int, later: int) -> pl.DataFrame:
    """Starts that were behind in the year before as well."""
    before = targets.filter(pl.col("performance_year") == base - 1).select("aco_id", "lever")
    return starts(d, targets, base, later).join(before, on=["aco_id", "lever"], how="semi")


def every_lever(s: pl.DataFrame) -> pl.DataFrame:
    """One row per ACO and base year: at or past the target on all it was behind on."""
    return (
        s.group_by("aco_id", "base")
        .agg(
            pl.len().alias("behind"),
            pl.col("left").any().alias("left"),
            pl.col("reached").all(ignore_nulls=False).alias("reached"),
            pl.col("log_gap").sum(),
            pl.col("moved").sum(),
        )
        .with_columns(
            pl.when(~pl.col("left")).then(pl.col("reached")).alias("reached"),
            pl.when(~pl.col("left")).then(pl.col("moved")).alias("moved"),
        )
        .sort("base", "aco_id")
    )


def band(gap: float) -> int:
    return sum(gap >= b for b in BANDS)


def _sums(s: pl.DataFrame, acos: list[str]) -> np.ndarray:
    """Per ACO: followed, reached, total log movement, total log gap."""
    at = {a: i for i, a in enumerate(acos)}
    out = np.zeros((len(acos), 4))
    for aco, reached, moved, gap in s.select("aco_id", "reached", "moved", "log_gap").iter_rows():
        out[at[aco]] += (1, reached, moved, gap)
    return out


def _weights(n: int) -> np.ndarray:
    """How often each of n ACOs is drawn, for every bootstrap draw."""
    return np.random.default_rng(SEED).multinomial(n, np.full(n, 1 / n), size=DRAWS)


def _ci(values: np.ndarray) -> list[float]:
    return [_r(v) for v in np.nanquantile(values, (0.025, 0.975))]


def summary(s: pl.DataFrame) -> dict:
    f = s.filter(~pl.col("left"))
    out = {
        "starts": s.height,
        "left": s.height - f.height,
        "followed": f.height,
        "reached": int(f["reached"].sum() or 0),
        "reached_share": None,
        "closed": None,
    }
    if f.is_empty():
        return out
    sums = _sums(f, sorted(f["aco_id"].unique()))
    n, hit, moved, gap = sums.sum(0)
    draws = _weights(len(sums)) @ sums
    return {
        **out,
        "reached_share": _r(hit / n),
        "reached_ci": _ci(draws[:, 1] / draws[:, 0]),
        "closed": _r(moved / gap),
        "closed_ci": _ci(draws[:, 2] / draws[:, 3]),
    }


def beyond_chance(forward: pl.DataFrame, backward: pl.DataFrame) -> dict | None:
    """Forward minus backward. Zero for rates that only wander around a steady level."""
    f, b = (s.filter(~pl.col("left")) for s in (forward, backward))
    if f.is_empty() or b.is_empty():
        return None
    acos = sorted(set(f["aco_id"]) | set(b["aco_id"]))
    sf, sb = _sums(f, acos), _sums(b, acos)

    def diff(x, y):
        reached = x[..., 1] / x[..., 0] - y[..., 1] / y[..., 0]
        closed = x[..., 2] / x[..., 3] - y[..., 2] / y[..., 3]
        return reached, closed

    reached, closed = diff(sf.sum(0), sb.sum(0))
    w = _weights(len(acos))
    with np.errstate(invalid="ignore", divide="ignore"):
        dr, dc = diff(w @ sf, w @ sb)
    return {
        "forward": f.height,
        "backward": b.height,
        "backward_reached_share": _r(sb[:, 1].sum() / sb[:, 0].sum()),
        "backward_closed": _r(sb[:, 2].sum() / sb[:, 3].sum()),
        "reached": _r(reached),
        "reached_ci": _ci(dr),
        "closed": _r(closed),
        "closed_ci": _ci(dc),
    }


def decide(base_years: dict, pooled_one_year: float, contract: dict, similar: dict) -> dict:
    def near(a, b, limit):
        return a is not None and b is not None and abs(a - b) <= limit + _EPS

    return {
        "stable": all(near(v, pooled_one_year, STABLE) for v in base_years.values()),
        "same_peers": all(near(contract[h], similar[h], SAME_PEERS) for h in contract),
    }


def shown(cell: dict) -> bool:
    return cell["followed"] >= ENOUGH


def _pairs(h: int) -> list[tuple[int, int]]:
    return [(b, b + h) for b in YEARS if b + h <= YEARS[-1]]


def run(df: pl.DataFrame, tables: dict) -> dict:
    d = rows(df)
    contract, similar = contract_targets(d), similar_targets(d, tables)
    forward = {h: pl.concat([starts(d, contract, b, t) for b, t in _pairs(h)]) for h in HORIZONS}
    backward = {h: pl.concat([starts(d, contract, t, b) for b, t in _pairs(h)]) for h in HORIZONS}
    alike = {h: pl.concat([starts(d, similar, b, t) for b, t in _pairs(h)]) for h in HORIZONS}
    stayed = {
        h: pl.concat([lasting(d, contract, b, t) for b, t in _pairs(h) if b > YEARS[0]])
        for h in HORIZONS
        if any(b > YEARS[0] for b, _ in _pairs(h))
    }

    levers = {}
    for lever in LEVERS:
        only = pl.col("lever") == lever
        horizons = {}
        for h in HORIZONS:
            f = forward[h].filter(only)
            in_band = f.with_columns(
                pl.col("gap").map_elements(band, return_dtype=pl.Int64).alias("band")
            )
            bands = [summary(in_band.filter(pl.col("band") == i)) for i in range(len(BANDS) + 1)]
            horizons[str(h)] = {
                **summary(f),
                "beyond_chance": beyond_chance(f, backward[h].filter(only)),
                "similar_people": summary(alike[h].filter(only)),
                "lasting": summary(stayed[h].filter(only)) if h in stayed else None,
                "bands": [{**c, "shown": shown(c)} for c in bands],
            }
        base_years = {
            str(b): summary(forward[1].filter(only & (pl.col("base") == b)))["reached_share"]
            for b, _ in _pairs(1)
        }
        rules = decide(
            base_years,
            horizons["1"]["reached_share"],
            {k: v["reached_share"] for k, v in horizons.items()},
            {k: v["similar_people"]["reached_share"] for k, v in horizons.items()},
        )
        levers[lever] = {
            "targets": {
                str(y): {
                    "behind": t.height,
                    "gap_sum": _r(float((1 - t["target"] / t["rate"]).sum())),
                }
                for y in YEARS
                for t in [contract.filter(only & (pl.col("performance_year") == y))]
            },
            "horizons": horizons,
            "one_year_by_base": base_years,
            "rules": rules,
            "passes": all(rules.values()),
        }

    every = {}
    for h in HORIZONS:
        f, b = every_lever(forward[h]), every_lever(backward[h])
        every[str(h)] = {**summary(f), "beyond_chance": beyond_chance(f, b)}
    return {
        "bands": list(BANDS),
        "levers": levers,
        "every_lever": {"horizons": every},
        "shown_beside_upside": all(v["passes"] for v in levers.values()),
    }
