"""The last-two-minutes model survives being packed for the app."""

import numpy as np
from scipy.special import expit, logit

from nfl.endgame import LEADS, Adjusted, Endgame
from nfl.endgame_pack import pack, unpack


def test_the_packed_table_gives_back_every_fit():
    rng = np.random.default_rng(0)
    t, y, lead = np.arange(121), np.arange(99), np.arange(-LEADS, LEADS + 1)
    p = expit(lead / 3 + (50 - y[:, None]) / 40 + (60 - t[:, None, None]) * lead / 200)
    table = np.broadcast_to(p[:, :, None, None], (121, 99, 4, 4, len(lead)))
    # Refits that move by a couple of smooth amounts, as real ones do.
    fits = [Adjusted(Endgame(table, {}), np.array([0.1, 0.9, 0.3]))]
    for a, b in rng.normal(0, 0.1, (5, 2)):
        moved = expit(logit(table) + a + b * (t[:, None, None, None, None] / 120))
        fits.append(Adjusted(Endgame(moved, {}), np.array([a, 1.0, 0.2])))
    n = 500
    f = {
        "half_seconds": rng.integers(1, 121, n), "yards_to_goal": rng.integers(1, 100, n),
        "timeouts": rng.integers(0, 4, n), "opponent_timeouts": rng.integers(0, 4, n),
        "score_diff": rng.integers(-8, 9, n), "favored_by": rng.normal(0, 5, n),
    }  # fmt: skip
    packed = unpack(pack(fits))
    assert len(packed) == len(fits)
    for was, now in zip(fits, packed, strict=True):
        assert np.abs(was.predict(f) - now.predict(f)).max() < 0.004
