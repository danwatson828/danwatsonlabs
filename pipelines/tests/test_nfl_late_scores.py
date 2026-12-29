"""The candidate in docs/evals/nfl-late-scores-v0.md keeps the rule that points never hurt."""

import numpy as np
import pytest

from nfl.wp import search


@pytest.mark.parametrize("terms", [search.lead_terms, search.start_terms])
def test_more_points_never_lower_the_total(terms):
    leads = np.arange(-20.0, 21)
    for seconds in (5.0, 60.0, 240.0, 1500.0):
        s = {k: np.zeros(len(leads)) for k in ("first_half", "favored_by", "receives_second_half")}
        s |= {k: np.full(len(leads), 1.0) for k in ("timeouts", "opponent_timeouts", "home")}
        s |= {
            "score_diff": leads,
            "half_seconds": np.full(len(leads), seconds),
            "yards_to_goal": np.full(len(leads), 60.0),
        }
        rising, _ = terms(s)
        for curve, x, by in rising:
            for m in by:
                assert (m >= 0).all()
                assert (np.diff(curve.columns(x) * m[:, None], axis=0) >= -1e-12).all()
