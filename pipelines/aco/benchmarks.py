"""How far one ACO moves in a year."""

import numpy as np
import polars as pl

from aco.casemix import OUTCOMES


def _r(x: float) -> float:
    return float(f"{x:.6g}")


def yearly_change(df: pl.DataFrame) -> dict:
    """Quantiles 0-100 of one ACO's change in a year, relative to that year's national median."""
    d = df.filter(~pl.col("mid_year_termination")).select(
        "aco_id", "performance_year", *[e.alias(n) for n, (e, _) in OUTCOMES.items()]
    )
    prev = d.with_columns(pl.col("performance_year") + 1)
    j = d.join(prev, on=["aco_id", "performance_year"], suffix="_prev")
    out = {}
    for name in OUTCOMES:
        c = (
            j.filter((pl.col(f"{name}_prev") > 0) & (pl.col(name) > 0))
            .with_columns((pl.col(name) / pl.col(f"{name}_prev")).alias("ratio"))
            .with_columns(
                (pl.col("ratio") / pl.col("ratio").median().over("performance_year") - 1).alias("c")
            )["c"]
            .to_numpy()
        )
        qs = np.quantile(c, np.linspace(0, 1, 101))
        out[name] = {"n": len(c), "quantiles": [_r(float(v)) for v in qs]}
    return out
