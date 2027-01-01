"""Choose the fourth-down models, on seasons before 2024 only.

uv run python -m nfl.fourth.search go | gain | failures | field_goal | punt

Each candidate is trained through a season and scored on the ones after it, four times over, and
compared with what ships. Results: docs/evals/nfl-fourth-down-outcomes-v0.md
"""

import sys
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import polars as pl
import xgboost as xgb

from nfl.download import RAW
from nfl.fourth import field_goal as fg
from nfl.fourth import go, punt
from nfl.fourth.data import KICK_YARDS, Tables, build_tables, load_plays
from nfl.wp.evaluate import Games, losses
from nfl.wp.first_down import Additive, Curve, Line
from nfl.wp.search import LAST, ORIGINS

State = dict[str, np.ndarray]
Predict = Callable[[pl.DataFrame, pl.DataFrame], np.ndarray]  # train, score
GRID = np.arange(1, 100)


def over_origins(rows: pl.DataFrame, predict: Predict) -> np.ndarray:
    if rows["season"].max() > LAST:
        raise ValueError(f"the search may not see seasons after {LAST}")
    return np.concatenate(
        [
            predict(
                rows.filter(pl.col("season") <= last),
                rows.filter(pl.col("season").is_between(a, b)),
            )
            for last, a, b in ORIGINS
        ]
    )


def scored(rows: pl.DataFrame) -> pl.DataFrame:
    return pl.concat([rows.filter(pl.col("season").is_between(a, b)) for _, a, b in ORIGINS])


def compare(
    rows: pl.DataFrame, candidates: dict[str, Predict], loss, slices: dict[str, pl.Expr]
) -> dict[str, np.ndarray]:
    """Each candidate's loss minus the shipped one's (the first), by slice. Lower is better."""
    with ThreadPoolExecutor(5) as pool:
        found = list(pool.map(lambda c: over_origins(rows, c), candidates.values()))
    out = dict(zip(candidates, found, strict=True))
    if "trees" in out:
        out["averaged with trees"] = (out["ships"] + out["trees"]) / 2
    test = scored(rows)
    flags = test.with_columns(m.fill_null(False).alias(k) for k, m in slices.items())
    masks = {k: flags[k] for k in slices}
    base = loss(out["ships"], test)
    for name, p in out.items():
        cells = []
        for label, m in masks.items():
            games, d = Games(test.filter(m)["game_id"]), (loss(p, test) - base)[m.to_numpy()]
            cells.append(f"{label} {d.mean():+.2f} (%+.2f to %+.2f)" % games.mean_range(d))
            if p.ndim == 1 and loss is log_loss:
                c = games.calibration(p[m.to_numpy()], good(test)[m.to_numpy()])
                cells[-1] += f" cal {c[0]:.2f}"
        print(f"{name:28} " + " | ".join(cells))
    return out


def good(rows: pl.DataFrame) -> np.ndarray:
    return rows["success"].cast(pl.Float64).to_numpy()


def log_loss(p: np.ndarray, rows: pl.DataFrame) -> np.ndarray:
    return 1000 * losses(p, good(rows))


def half_life(rows: pl.DataFrame, years: float | None) -> np.ndarray:
    season = rows["season"].to_numpy()
    return np.ones(rows.height) if years is None else 0.5 ** ((season.max() - season) / years)


# --- Does a fourth down convert? -----------------------------------------------------------------


def conversion(change=lambda s: s, extra=None, terms=go.convert_terms, years=None) -> Predict:
    """The shipped model with some inputs flattened, terms added, or seasons weighted."""

    def predict(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
        last = train["season"].max()

        def state(rows: pl.DataFrame) -> State:
            season = np.minimum(rows["season"].to_numpy(), last)
            return change(go.inputs(rows) | {"season": season, "home": rows["home"].to_numpy()})

        def all_terms(s: State):
            rising, free = terms(s)
            return rising, free + (extra(s) if extra else [])

        model = Additive.fit(
            state(train), good(train), half_life(train, years), go.RIDGE, all_terms
        )
        return model.predict(state(test))

    return predict


def flat(**values) -> Callable[[State], State]:
    return lambda s: s | {k: np.full_like(s["fourth"], v) for k, v in values.items()}


def one_curve(s: State):
    """Fourth downs share the third-down distance curve, apart from a constant."""
    rising, free = go.convert_terms(s)
    return [(go.DISTANCE, rising[0][1], [np.ones_like(s["fourth"])]), *rising[1:]], free


def trees(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
    columns = ["fourth", *go.INPUTS]

    def matrix(rows: pl.DataFrame) -> xgb.DMatrix:
        s = go.inputs(rows)
        x = np.column_stack([s[c] for c in columns] + [s["yards_to_goal"] - s["yards_to_go"]])
        return xgb.DMatrix(x, label=good(rows))

    settings = {
        "objective": "binary:logistic", "max_depth": 4, "eta": 0.05, "min_child_weight": 100,
        "subsample": 0.7, "seed": 11, "nthread": 2,
        "monotone_constraints": (0, -1, 0, 1, 1, 0, 0, 1),
    }  # fmt: skip
    return xgb.train(settings, matrix(train), 250).predict(matrix(test)).astype(float)


def search_go(tables: Tables) -> None:
    fourth = pl.col("fourth") == 1
    era = lambda s: [(Line(), (s["season"] - 2010) / 10, [np.ones_like(s["fourth"])])]  # noqa: E731
    home = lambda s: [(Line(), s["home"], [np.ones_like(s["fourth"])])]  # noqa: E731
    spots = Curve(1, 10, 30, 50, 70, 85, 99)
    field = lambda s: [(spots, s["yards_to_goal"], [np.ones_like(s["fourth"])])]  # noqa: E731
    compare(
        tables.goes,
        {
            "ships": conversion(),
            "without spread": conversion(flat(favored_by=0)),
            "without total": conversion(flat(total=44)),
            "without desperation": conversion(flat(desperate=0)),
            "without its own fourth curve": conversion(terms=one_curve),
            "without score": conversion(flat(score_diff=0)),
            "without end of half": conversion(flat(half_seconds=1e6)),
            "plus era": conversion(extra=era),
            "plus home field": conversion(extra=home),
            "plus field position": conversion(extra=field),
            "recent weighted, half-life 8": conversion(years=8),
            "trees": trees,
        },
        log_loss,
        {"all": pl.lit(True), "fourth": fourth, "2022-23": pl.col("season") >= 2022},
    )


# --- Where does it end? --------------------------------------------------------------------------


def crps(chance_at_most: np.ndarray, actual: np.ndarray, grid: np.ndarray) -> np.ndarray:
    """Yards between a predicted spread and what happened. For a single guess, plain error."""
    return ((chance_at_most - (actual[:, None] <= grid)) ** 2).sum(1)


def search_gain(tables: Tables) -> None:
    rows = go.conversions(tables.goes)
    yards = np.arange(go.FIELD)

    def candidate(change) -> Predict:
        def predict(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
            model = go.fit_gain(change(train).with_columns(w=pl.lit(1.0)))
            t = change(test)
            distance, room = t["yards_to_go"].to_numpy(), t["room"].to_numpy()
            out = np.zeros((t.height, go.FIELD))
            for f in (0.0, 1.0):
                m = t["fourth"].to_numpy() == f
                if m.any():
                    out[m] = 1 - go.survival(model, distance[m], room[m], f)[:, 1:]
            return out

        return predict

    def loss(p: np.ndarray, test: pl.DataFrame) -> np.ndarray:
        room, past = test["room"].to_numpy()[:, None], test["past"].to_numpy()
        inside = np.where(yards < room, p, 1.0)  # a touchdown stops at the goal line
        return 100 * crps(inside, past, yards)

    compare(
        rows,
        {
            "ships": candidate(lambda r: r),
            "third and fourth alike": candidate(lambda r: r.with_columns(fourth=pl.lit(0.0))),
            "distance ignored": candidate(lambda r: r.with_columns(yards_to_go=pl.lit(5.0))),
        },
        loss,
        {"all": pl.lit(True), "fourth": pl.col("fourth") == 1},
    )


def search_failures(tables: Tables) -> None:
    failed = tables.goes.filter(~pl.col("success") & pl.col("next_spot").is_not_null())
    end = pl.when("kept").then("next_spot").otherwise(100 - pl.col("next_spot"))
    rows = failed.with_columns(net=pl.col("yards_to_goal") - end)
    grid = np.arange(-60, 80)

    def candidate(width: float, third: float = 0.0) -> Predict:
        def predict(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
            weight = np.where(train["fourth"].to_numpy() == 1, 1, third)
            at, net = train["yards_to_go"].to_numpy(), train["net"].to_numpy()
            distance = test["yards_to_go"].to_numpy()
            found = {}
            for d in np.unique(distance):
                k = weight * np.exp(-0.5 * (np.log(at / d) / width) ** 2)
                n = np.bincount((np.clip(net, -60, 79) + 60).astype(int), k, len(grid))
                found[d] = np.cumsum(n) / n.sum()
            return np.stack([found[d] for d in distance])

        return predict

    compare(
        rows,
        {
            "ships": candidate(go.SIMILAR),
            "narrower": candidate(0.2),
            "wider": candidate(0.6),
            "distance ignored": candidate(99),
            "third downs counted too": candidate(go.SIMILAR, 1.0),
        },
        lambda p, test: 100 * crps(p, test["net"].to_numpy(), grid),
        {"fourth": pl.col("fourth") == 1},
    )


# --- Field goals ---------------------------------------------------------------------------------


def kicker_form(rows: pl.DataFrame, expected: np.ndarray) -> np.ndarray:
    """A kicker's makes above expected before each game, shrunk toward nothing by 40 kicks."""
    games = (
        rows.with_columns(over=pl.Series(good(rows) - expected))
        .group_by("kicker_player_id", "season", "game_id", maintain_order=True)
        .agg(over=pl.col("over").sum(), kicks=pl.len())
        .with_columns(
            (pl.col(c).cum_sum().over("kicker_player_id") - pl.col(c)).alias(c)
            for c in ("over", "kicks")
        )
        .with_columns(form=10 * pl.col("over") / (pl.col("kicks") + 40))
    )
    keys = ["kicker_player_id", "game_id"]
    joined = rows.join(games.select(*keys, "form"), on=keys, how="left", maintain_order="left")
    return joined["form"].fill_null(0).to_numpy()


def without_beyond(x: State, y: np.ndarray, w: np.ndarray, terms) -> Additive:
    return Additive.fit(x, y, w, fg.RIDGE, terms)


def kick(
    change=lambda s: s, extra=None, years=fg.HALF_LIFE, reach=99, form=False, beyond=True
) -> Predict:
    def predict(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
        last, both = train["season"].max(), pl.concat([train, test])

        def state(rows: pl.DataFrame) -> State:
            s = fg.make_inputs(rows)
            return change(
                s
                | {
                    "season": np.minimum(s["season"], last),
                    "temp": rows["temp"].cast(pl.Float64).fill_null(60).to_numpy(),
                    "wind": rows["wind"].cast(pl.Float64).fill_null(8).to_numpy(),
                    "wind_said": rows["wind_said"].fill_null(8).to_numpy(),
                }
            )

        def all_terms(s: State):
            rising, free = fg.make_terms(s)
            return rising, free + (extra(s) if extra else [])

        x, y, w = state(train), good(train), half_life(train, years)
        q = state(test)
        if form:
            plain = fg.fit_make(x, y, w)
            f = kicker_form(both, plain.predict(state(both)))
            x, q = x | {"form": f[: train.height]}, q | {"form": f[train.height :]}
        keep = train["yards_to_goal"].to_numpy() <= reach
        x = {k: v[keep] for k, v in x.items()}
        fitted = fg.fit_make if beyond else without_beyond
        return fitted(x, y[keep], w[keep], all_terms).predict(q)

    return predict


def search_field_goal(tables: Tables) -> None:
    kicks = tables.field_goals.filter(pl.col("outcome") != "first_down_penalty")

    def outside(s: State) -> np.ndarray:
        return ~np.isin(s["roof"], ("dome", "closed")) * 1.0

    def same(name: str, value) -> Callable[[State], State]:
        return lambda s: s | {name: np.full(len(s["season"]), value)}

    def no_open(s: State) -> State:
        return s | {"roof": np.where(s["roof"] == "open", "outdoors", s["roof"])}

    compare(
        kicks,
        {
            "ships": kick(),
            "without era": kick(same("season", 2010.0)),
            "without roof": kick(same("roof", "outdoors")),
            "open roof as outdoors": kick(no_open),
            "plus wind": kick(extra=lambda s: [(Line(), (s["wind"] - 8) / 10, [outside(s)])]),
            "plus wind, from the weather line": kick(
                extra=lambda s: [(Line(), (s["wind_said"] - 8) / 10, [outside(s)])]
            ),
            "plus temperature": kick(
                extra=lambda s: [(Line(), (s["temp"] - 60) / 20, [outside(s)])]
            ),
            "plus the kicker": kick(
                extra=lambda s: [
                    (Line(), s["form"], [np.ones_like(s["form"]), s["yards_to_goal"] / 30])
                ],
                form=True,
            ),
            "plus a curve in era": kick(
                extra=lambda s: [(Line(), ((s["season"] - 2010) / 10) ** 2, [outside(s) * 0 + 1])]
            ),
            "every season alike": kick(years=None),
            "half-life 4": kick(years=4),
            "half-life 16": kick(years=16),
            "without the far misses": kick(beyond=False),
            "fitted to 52 yards and in": kick(reach=52 - KICK_YARDS),
        },
        log_loss,
        {
            "all": pl.lit(True),
            "2022-23": pl.col("season") >= 2022,
            "wind recorded": pl.col("wind").is_not_null(),
        },
    )
    test = scored(kicks)
    p = over_origins(kicks, kick())
    bands = test.with_columns(
        predicted=pl.Series(p), yards=(pl.col("yards_to_goal") + KICK_YARDS) // 5 * 5
    )
    by = bands.group_by("yards").agg(
        pl.len(), pl.col("predicted").mean(), made=pl.col("success").mean()
    )
    with pl.Config(tbl_rows=20):
        print(by.sort("yards"))
    # Do better kickers get the long ones?
    every = kick()(kicks, kicks)
    form = kicks.with_columns(form=pl.Series(10 * kicker_form(kicks, every)))
    long = pl.col("yards_to_goal") + KICK_YARDS >= 55
    for name, rows in (("55 and longer", form.filter(long)), ("shorter", form.filter(~long))):
        print(f"Kicker form before the game, {name}: {rows['form'].mean():+.2f} points")


# --- Punts ---------------------------------------------------------------------------------------


def search_punt(tables: Tables) -> None:
    rows = punt.usual(tables.punts).with_columns(w=pl.lit(1.0))

    def candidate(seasons: int = punt.SEASONS, width: float = punt.NEARBY) -> Predict:
        def predict(train: pl.DataFrame, test: pl.DataFrame) -> np.ndarray:
            # Refit every year, as the shipped model would be.
            out = np.zeros((test.height, len(GRID)))
            for season in test["season"].unique():
                recent = pl.col("season").is_between(season - seasons, season - 1)
                past = rows.filter(recent)
                here = test["season"].to_numpy() == season
                lines = test["yards_to_goal"].to_numpy()[here]
                found = {}
                for line in np.unique(lines):
                    spots, w = punt.nearby(past, max(line, punt.CLOSEST), width)
                    n = np.bincount(np.rint(spots).astype(int), w, 100)[1:]
                    found[line] = np.cumsum(n) / n.sum()
                out[here] = np.stack([found[x] for x in lines])
            return out

        return predict

    compare(
        rows,
        {
            "ships": candidate(),
            "last 2 seasons": candidate(2),
            "last 6 seasons": candidate(6),
            "last 8 seasons": candidate(8),
            "last 11 seasons": candidate(11),
            "wider stretch of field": candidate(width=5.0),
            "narrower": candidate(width=2.0),
        },
        lambda p, test: 100 * crps(p, test["next_spot"].to_numpy(), GRID),
        {"all": pl.lit(True), "2022-23": pl.col("season") >= 2022},
    )


SEARCHES = {
    "go": search_go, "gain": search_gain, "failures": search_failures,
    "field_goal": search_field_goal, "punt": search_punt,
}  # fmt: skip


def main() -> None:
    names = sys.argv[1:]
    if not names or set(names) - set(SEARCHES):
        sys.exit(__doc__)
    tables = build_tables(load_plays(RAW).filter(pl.col("season") <= LAST))
    for name in names:
        print(f"\n{name}")
        SEARCHES[name](tables)


if __name__ == "__main__":
    main()
