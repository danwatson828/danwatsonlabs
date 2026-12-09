from nba.gameto11_reference import efg, shot_weighted, ts, window_ref


def season(**kw):
    s = {
        "season": 1990,
        "g": 80,
        "g_fga": 80,
        "g_fta": 80,
        "g_tov": 80,
        "fga": 1000.0,
        "fta": 400.0,
        "fgm_fga": 500.0,
        "fg3m_fga": 40.0,
        "pts": 1400.0,
        "z": {},
    }
    s.update(kw)
    return s


def test_effective_fg_counts_threes_half_extra():
    assert efg(season()) == (500 + 0.5 * 40) / 1000


def test_true_shooting_needs_shots_and_free_throws_recorded():
    assert ts(season()) == 1400 / (2 * (1000 + 0.44 * 400))
    assert ts(season(g_fta=60)) is None


def test_window_numbers_weight_by_shots_and_skip_thin_turnovers():
    a = season(efg_z=1.0, fga=300.0, z={"tov_ratio": -1.0})
    b = season(efg_z=2.0, fga=100.0, z={"tov_ratio": 1.0}, g_tov=10)
    assert shot_weighted([a, b], "efg_z") == 1.25
    # Turnovers recorded in 90 of 160 games: enough, weighted by those games.
    assert window_ref([a, b])["tovZ"] == round((-80 + 10) / 90, 3)
    assert window_ref([season(g_tov=30, z={"tov_ratio": 1.0})])["tovZ"] is None
    # The level as well as the z-score, for the shooting-level check (C6).
    assert window_ref([season(efg=0.5, fga=300.0), season(efg=0.6, fga=100.0)])["efg"] == 0.525
