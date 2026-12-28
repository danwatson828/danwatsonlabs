"""Season rules, coded rather than fitted. Source: docs/nfl/methodology.md, sections 2 and 3."""

import polars as pl

SEASON = pl.col("season")
PLAYOFF = pl.col("season_type") == "POST"


def era_columns() -> list[pl.Expr]:
    return [
        # any_score: any score wins. fg_answer: a first-drive field goal lets the other team answer.
        # both_possess: both teams get the ball.
        pl.when(PLAYOFF)
        .then(
            pl.when(SEASON >= 2022)
            .then(pl.lit("both_possess"))
            .when(SEASON >= 2010)
            .then(pl.lit("fg_answer"))
            .otherwise(pl.lit("any_score"))
        )
        .otherwise(
            pl.when(SEASON >= 2025)
            .then(pl.lit("both_possess"))
            .when(SEASON >= 2012)
            .then(pl.lit("fg_answer"))
            .otherwise(pl.lit("any_score"))
        )
        .alias("overtime_rule"),
        pl.when(~PLAYOFF & (SEASON >= 2017))
        .then(10)
        .otherwise(15)
        .cast(pl.Int8)
        .alias("overtime_minutes"),
        pl.when(SEASON >= 2015).then(15).otherwise(2).cast(pl.Int8).alias("extra_point_line"),
        # First season of the kickoff rules in force. 2011: kick from the 35. 2016: touchback to
        # the 25. 2024, 2025, 2026: the changes in methodology section 3.
        pl.when(SEASON >= 2024)
        .then(SEASON)
        .when(SEASON >= 2016)
        .then(2016)
        .when(SEASON >= 2011)
        .then(2011)
        .otherwise(1999)
        .cast(pl.Int16)
        .alias("kickoff_era"),
    ]
