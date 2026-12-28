"""Fit the shipped fourth-down models on every completed season and write them to data/nfl/.

uv run python -m nfl.fourth.ship
"""

from nfl.download import RAW, verify_inputs
from nfl.fourth.data import build_tables, load_plays
from nfl.fourth.engine import MODEL, fit
from nfl.wp.data import SEALED_FROM
from nfl.wp.engine import FIRST_SEASON

if __name__ == "__main__":
    verify_inputs(RAW)
    fit(build_tables(load_plays(RAW)).seasons(FIRST_SEASON, SEALED_FROM - 1)).save()
    print(f"wrote {MODEL}, {MODEL.stat().st_size:,} bytes")
