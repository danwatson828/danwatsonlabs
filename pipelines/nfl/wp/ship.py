"""Fit the shipped model on every completed season and write it to data/nfl/.

uv run python -m nfl.wp.ship
"""

from nfl.download import RAW, verify_inputs
from nfl.wp.data import SEALED_FROM, build_tables, load_plays
from nfl.wp.engine import FIRST_SEASON, MODEL, fit

if __name__ == "__main__":
    verify_inputs(RAW)
    fit(build_tables(load_plays(RAW)).seasons(FIRST_SEASON, SEALED_FROM - 1)).save()
    print(f"wrote {MODEL}, {MODEL.stat().st_size:,} bytes")
