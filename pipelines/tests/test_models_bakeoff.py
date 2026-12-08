"""The bake-off is only a fair fight if (1) "production" is the app's model, number for number,
and (2) no challenger ever sees the season it predicts. These tests pin both."""

import numpy as np
import pandas as pd
import pytest

from models import players, teams
from models.harness import Model, paired, rolling_origin, summary

# Per-season n and MAE of the app's 3-2-1 projection and of "repeat last season", from the
# TypeScript backtest in packages/player-model (backtest.ts), 500+ minutes in both seasons.
TS_PLAYERS = {
    2016: (310, 1.9181, 1.9043),
    2017: (300, 2.0050, 2.1163),
    2018: (322, 2.0160, 2.0286),
    2019: (304, 2.1785, 2.1774),
    2020: (325, 2.1596, 2.1234),
    2021: (329, 1.9814, 1.9591),
    2022: (327, 1.9503, 1.9108),
    2023: (322, 1.9423, 1.9218),
    2024: (330, 1.9408, 1.9778),
    2025: (335, 2.2789, 2.3476),
}

# MAE in wins of the app's season forecast replayed at each checkpoint (games played per team),
# as the trade hub's /lab page shows it (docs/evals/season-sim-v1.md).
TS_REPLAY = {0: 7.76, 10: 6.24, 20: 5.40, 30: 4.61, 41: 3.79, 60: 2.35}


@pytest.fixture(scope="module")
def player_rows():
    return players.build_rows()


@pytest.fixture(scope="module")
def season_rows():
    return teams.build_season_rows()


def test_player_production_matches_the_app(player_rows):
    ref = players.reference(player_rows)
    for season, (n, mae, naive) in TS_PLAYERS.items():
        row = ref.loc[season]
        assert row.n == n, season
        assert row.mae == pytest.approx(mae, abs=5e-4), season
        assert row.naive == pytest.approx(naive, abs=5e-4), season


def test_season_forecast_matches_the_app(season_rows):
    scored = season_rows[season_rows.production.notna()]
    got = scored.assign(e=(scored.production - scored.actual).abs()).groupby("checkpoint").e.mean()
    for at, mae in TS_REPLAY.items():
        assert got[at] == pytest.approx(mae, abs=0.006), at


def _toy(seasons=range(2010, 2020), per=40, seed=0):
    rng = np.random.default_rng(seed)
    n = len(seasons) * per
    x = rng.normal(size=n)
    return pd.DataFrame(
        {
            "season": np.repeat(list(seasons), per),
            "id": np.tile(np.arange(per), len(seasons)),
            "x": x,
            "y": 2 * x + rng.normal(scale=0.5, size=n),
        }
    )


def test_models_never_train_on_the_season_they_predict():
    seen = []

    def spy(train, test):
        seen.append((train.season.max(), test.season.unique().tolist()))
        return np.zeros(len(test))

    rolling_origin(
        _toy(), [Model("spy", "baseline", spy)], truth="y", test_seasons=range(2012, 2020)
    )
    assert len(seen) == 8
    assert all(last < t[0] and len(t) == 1 for last, t in seen)


def test_k_ahead_targets_train_only_on_outcomes_known_at_forecast_time():
    seen = []

    def spy(train, test):
        seen.append(test.season.iloc[0] - train.season.max())
        return np.zeros(len(test))

    rolling_origin(
        _toy(),
        [Model("spy", "baseline", spy)],
        truth="y",
        test_seasons=range(2014, 2020),
        known_by=lambda t: t - 3,
    )
    assert seen and min(seen) >= 3


def test_paired_bootstrap_separates_signal_from_noise():
    def fit(train, test):
        b = np.polyfit(train.x, train.y, 1)
        return np.polyval(b, test.x)

    def zero(train, test):
        return np.zeros(len(test))

    def fit_again(train, test):
        return fit(train, test)

    r = rolling_origin(
        _toy(),
        [
            Model("ols", "linear", fit),
            Model("zero", "baseline", zero),
            Model("same", "linear", fit_again),
        ],
        truth="y",
        test_seasons=range(2013, 2020),
        cluster="id",
    )
    assert summary(r).model[0] in ("ols", "same")

    real = paired(r, "ols", "zero")
    assert real["hi"] < 0 and real["p"] < 0.01
    assert real["seasons_won"] == real["seasons"] == 7

    tie = paired(r, "ols", "same")
    assert tie["diff"] == 0 and tie["lo"] <= 0 <= tie["hi"]
