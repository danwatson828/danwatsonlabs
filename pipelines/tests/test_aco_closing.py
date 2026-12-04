"""docs/methods/aco-gap-closing.md, on made-up ACOs whose paths are known."""

import numpy as np
import polars as pl
import pytest

from aco import closing as cl

EVEN = {"admissions": 200.0, "snf_discharges": 50.0, "snf_length_of_stay": 25.0}


def frame(rates: dict[int, dict[str, float]], lever="admissions", **columns) -> pl.DataFrame:
    """Rates by year and ACO for one lever; the other levers are the same for everyone."""
    out = []
    for year, by_aco in rates.items():
        for aco, rate in by_aco.items():
            r = {
                "aco_id": aco,
                "performance_year": year,
                "track": "BASIC E",
                "revenue_category": "low",
                "assigned_beneficiaries": 8_000,
                "mid_year_termination": False,
                **EVEN,
                "ed_visits": 400.0,
                "ed_visits_admitted": 100.0,
            }
            if lever == "ed_not_admitted":
                r["ed_visits"] = rate + 100.0
            else:
                r[lever] = rate
            out.append({**r, **{k: v(aco, year) for k, v in columns.items()}})
    return pl.DataFrame(out)


def ladder(n=12, start=100.0, step=10.0) -> dict[str, float]:
    return {f"A{i:04d}": start + i * step for i in range(n)}


def starts(rates, base=2022, later=2023, **kw):
    d = cl.rows(frame(rates, **kw))
    return cl.starts(d, cl.contract_targets(d), base, later)


def one(s: pl.DataFrame, aco: str, lever="admissions") -> dict:
    return s.filter((pl.col("aco_id") == aco) & (pl.col("lever") == lever)).row(0, named=True)


class TestTargets:
    def test_is_the_rate_a_quarter_of_the_other_acos_beat(self):
        # apps/aco/lib/performance.ts presetRate: type 7 quantile, the ACO itself left out.
        d = cl.rows(frame({2022: ladder()}))
        t = cl.contract_targets(d).filter(pl.col("lever") == "admissions")
        target = dict(t.select("aco_id", "target").iter_rows())
        others = [v for k, v in ladder().items() if k != "A0011"]
        assert target["A0011"] == pytest.approx(np.quantile(others, 0.25))

    def test_the_top_quarter_has_no_gap(self):
        s = starts({2022: ladder(), 2023: ladder()})
        assert "A0000" not in s["aco_id"].to_list()
        assert "A0011" in s["aco_id"].to_list()

    def test_a_rate_better_than_the_interpolated_target_has_no_gap(self):
        # The percentile just above an ACO can land on a worse rate than its own.
        d = cl.rows(frame({2022: ladder()}))
        t = cl.contract_targets(d).filter(pl.col("lever") == "admissions")
        assert (t["target"] < t["rate"]).all()

    @pytest.mark.parametrize(("rate", "behind"), [(129.9, False), (130.0, True), (130.1, True)])
    def test_the_top_quarter_is_by_percentile_first_with_ties_counting_half(self, rate, behind):
        # 12 peers at 100, 110 ... 210: the interpolated rate is 127.5, but 129.9 beats 9 of 12.
        d = cl.rows(frame({2022: {**ladder(), "ZZZZ": rate}}))
        t = cl.contract_targets(d).filter(pl.col("lever") == "admissions")
        assert ("ZZZZ" in t["aco_id"].to_list()) is behind

    def test_under_ten_peers_means_no_target(self):
        assert starts({2022: ladder(10), 2023: ladder(10)}).is_empty()
        assert not starts({2022: ladder(11), 2023: ladder(11)}).is_empty()

    @pytest.mark.parametrize(
        "column",
        [
            {"track": lambda a, y: "ENHANCED" if a < "A0006" else "BASIC E"},
            {"revenue_category": lambda a, y: "high" if a < "A0006" else "low"},
            {"assigned_beneficiaries": lambda a, y: 9_999 if a < "A0006" else 10_000},
        ],
    )
    def test_peers_share_track_family_revenue_and_size(self, column):
        assert starts({2022: ladder(), 2023: ladder()}, **column).is_empty()

    def test_basic_levels_are_one_family(self):
        s = starts(
            {2022: ladder(), 2023: ladder()}, track=lambda a, y: f"BASIC {'ABCDE'[int(a[-1]) % 5]}"
        )
        assert not s.is_empty()

    def test_ed_leaves_out_visits_that_were_admitted(self):
        d = cl.rows(frame({2022: ladder()}, lever="ed_not_admitted"))
        assert d.filter(pl.col("aco_id") == "A0003")["ed_not_admitted"].item() == 130.0

    def test_acos_that_left_mid_year_are_not_peers(self):
        d = cl.rows(frame({2022: ladder()}, mid_year_termination=lambda a, y: a == "A0001"))
        assert "A0001" not in d["aco_id"].to_list()

    def test_similar_people_are_the_peers_listed_in_case_mix(self):
        d = cl.rows(frame({2022: ladder()}))
        ids = sorted(ladder())
        near = [[j for j in range(12) if j != i][:10] if i > 1 else None for i in range(12)]
        t = cl.similar_targets(d, {"2022": {"aco_id": ids, "similar": near}})
        t = t.filter(pl.col("lever") == "admissions")
        assert "A0000" not in t["aco_id"].to_list()
        row = t.filter(pl.col("aco_id") == "A0011").row(0, named=True)
        assert row["target"] == pytest.approx(np.quantile([100 + 10 * j for j in range(10)], 0.25))


class TestFollowing:
    def test_nothing_moved(self):
        r = one(starts({2022: ladder(), 2023: ladder()}), "A0011")
        assert (r["reached"], r["left"]) == (False, False)
        assert r["moved"] == pytest.approx(0)

    def test_a_fall_everyone_had_is_not_catching_up(self):
        later = {k: v * 0.8 for k, v in ladder().items()}
        s = starts({2022: ladder(), 2023: later})
        assert s["moved"].abs().max() == pytest.approx(0)
        assert not s["reached"].any()

    def test_reached_exactly_at_the_target_counts(self):
        target = np.quantile([v for k, v in ladder().items() if k != "A0011"], 0.25)
        later = {**ladder(), "A0011": float(target)}
        r = one(starts({2022: ladder(), 2023: later}), "A0011")
        assert r["reached"] and r["moved"] == pytest.approx(r["log_gap"])

    def test_the_target_stays_where_it_was_in_the_base_year(self):
        # Two leaders get better later. Nobody else moves, so nobody else closed or lost anything.
        later = {**ladder(), "A0000": 50.0, "A0001": 50.0}
        assert one(starts({2022: ladder(), 2023: later}), "A0011")["moved"] == pytest.approx(0)

    def test_gap_is_the_cut_the_target_asks_for(self):
        r = one(starts({2022: ladder(), 2023: ladder()}), "A0011")
        assert r["gap"] == pytest.approx(1 - r["target"] / 210.0)

    def test_an_aco_with_no_later_year_left(self):
        later = {k: v for k, v in ladder().items() if k != "A0011"}
        r = one(starts({2022: ladder(), 2023: later}), "A0011")
        assert r["left"] and r["reached"] is None and r["moved"] is None

    def test_an_aco_that_ended_mid_year_left(self):
        s = starts(
            {2022: ladder(), 2023: ladder()},
            mid_year_termination=lambda a, y: a == "A0011" and y == 2023,
        )
        assert one(s, "A0011")["left"]

    def test_backward_uses_the_later_years_peers(self):
        later = {k: 320.0 - v for k, v in ladder().items()}
        back = starts({2022: ladder(), 2023: later}, base=2023, later=2022)
        assert "A0000" in back["aco_id"].to_list()  # worst in 2023
        assert "A0011" not in back["aco_id"].to_list()


class TestSummary:
    def test_counts_and_pooled_share(self):
        s = pl.DataFrame(
            {
                "aco_id": ["a", "b", "c", "d"],
                "log_gap": [0.1, 0.3, 0.2, 0.4],
                "moved": [0.1, 0.0, None, 0.2],
                "reached": [True, False, None, False],
                "left": [False, False, True, False],
            }
        )
        r = cl.summary(s)
        assert (r["starts"], r["left"], r["followed"], r["reached"]) == (4, 1, 3, 1)
        assert r["reached_share"] == pytest.approx(1 / 3, abs=1e-5)
        assert r["closed"] == pytest.approx(0.3 / 0.8)

    def test_an_interval_holds_the_estimate_and_is_wider_for_fewer_acos(self):
        rng = np.random.default_rng(1)

        def made(n):
            return pl.DataFrame(
                {
                    "aco_id": [f"a{i}" for i in range(n)],
                    "log_gap": np.full(n, 0.2),
                    "moved": rng.normal(0.05, 0.1, n),
                    "reached": rng.random(n) < 0.2,
                    "left": np.zeros(n, bool),
                }
            )

        few, many = cl.summary(made(60)), cl.summary(made(2_000))
        for r in (few, many):
            assert r["closed_ci"][0] < r["closed"] < r["closed_ci"][1]
        assert np.ptp(few["closed_ci"]) > 2 * np.ptp(many["closed_ci"])

    def test_one_acos_repeats_are_not_fresh_evidence(self):
        base = pl.DataFrame(
            {
                "aco_id": [f"a{i}" for i in range(80)],
                "log_gap": np.full(80, 0.2),
                "moved": np.random.default_rng(2).normal(0.05, 0.1, 80),
                "reached": np.zeros(80, bool),
                "left": np.zeros(80, bool),
            }
        )
        once, thrice = cl.summary(base), cl.summary(pl.concat([base] * 3))
        assert np.ptp(thrice["closed_ci"]) == pytest.approx(np.ptp(once["closed_ci"]), rel=0.15)

    def test_nobody_followed(self):
        s = starts({2022: ladder()})
        r = cl.summary(s)
        assert r["followed"] == 0 and r["reached_share"] is None and r["closed"] is None

    def test_bands_split_on_the_gap(self):
        assert [cl.band(g) for g in (0.01, 0.0499, 0.05, 0.1, 0.1999, 0.2, 0.6)] == [
            0, 0, 1, 2, 2, 3, 3,
        ]  # fmt: skip


class TestAll:
    def frames(self, later_snf):
        a = frame({2022: ladder(), 2023: {**ladder(), "A0011": 100.0}})
        return a.with_columns(
            pl.when(pl.col("aco_id") == "A0011")
            .then(pl.when(pl.col("performance_year") == 2022).then(90.0).otherwise(later_snf))
            .otherwise(pl.col("snf_discharges"))
            .alias("snf_discharges")
        )

    def reached(self, later_snf):
        d = cl.rows(self.frames(later_snf))
        every = cl.every_lever(cl.starts(d, cl.contract_targets(d), 2022, 2023))
        return every.filter(pl.col("aco_id") == "A0011").row(0, named=True)

    def test_one_of_two_is_not_all(self):
        assert self.reached(90.0)["reached"] is False
        assert self.reached(50.0)["reached"] is True

    def test_counts_the_measures_it_was_behind_on(self):
        assert self.reached(90.0)["behind"] == 2

    def test_no_later_rate_on_one_measure_is_left(self):
        d = cl.rows(self.frames(50.0)).with_columns(
            pl.when((pl.col("aco_id") == "A0011") & (pl.col("performance_year") == 2023))
            .then(None)
            .otherwise(pl.col("snf_discharges"))
            .alias("snf_discharges")
        )
        every = cl.every_lever(cl.starts(d, cl.contract_targets(d), 2022, 2023))
        r = every.filter(pl.col("aco_id") == "A0011").row(0, named=True)
        assert r["left"] and r["reached"] is None and r["moved"] is None

    def test_left_is_left(self):
        d = cl.rows(frame({2022: ladder(), 2023: {"A0000": 1.0}}))
        every = cl.every_lever(cl.starts(d, cl.contract_targets(d), 2022, 2023))
        assert every.filter(pl.col("aco_id") == "A0011")["left"].item()


def wander(n=2_400, years=cl.YEARS, seed=3, keep=0.85, noise=0.05, sd=0.2) -> pl.DataFrame:
    """Rates that drift around a steady spread, with noise: nobody improves on purpose."""
    rng = np.random.default_rng(seed)
    level = rng.normal(0, sd, n)
    out = {}
    for y in years:
        seen = np.exp(level + rng.normal(0, noise, n)) * 250
        out[y] = {f"A{i:05d}": float(v) for i, v in enumerate(seen)}
        level = keep * level + np.sqrt(1 - keep**2) * rng.normal(0, sd, n)
    return frame(out)


class TestLuck:
    @pytest.mark.parametrize("later", [2023, 2024, 2025])
    def test_wandering_looks_like_improvement_and_backward_shows_it_is_not(self, later):
        found = []
        for seed in range(6):
            d = cl.rows(wander(n=2_400, seed=seed))
            targets = cl.contract_targets(d).filter(pl.col("lever") == "admissions")
            f = cl.starts(d, targets, 2022, later)
            b = cl.starts(d, targets, later, 2022)
            found.append((cl.summary(f)["closed"], cl.beyond_chance(f, b)))
        assert np.mean([c for c, _ in found]) > 0.05
        assert np.mean([x["closed"] for _, x in found]) == pytest.approx(0, abs=0.02)
        assert np.mean([x["reached"] for _, x in found]) == pytest.approx(0, abs=0.02)
        assert sum(x["closed_ci"][0] < 0 < x["closed_ci"][1] for _, x in found) >= 5

    def test_finds_a_real_improvement(self):
        # One size band in twelve cuts half its gap, so the national median barely notices.
        small = lambda a, y: 8_000 if int(a[1:]) % 12 == 0 else 25_000  # noqa: E731
        d = wander(n=6_000, noise=0.01, keep=0.98)
        d = d.with_columns(
            pl.Series(
                "assigned_beneficiaries",
                [small(a, y) for a, y in d.select("aco_id", "performance_year").iter_rows()],
            )
        )
        chosen = [a for a in d["aco_id"].unique() if int(a[1:]) % 12 == 0]

        def closed(x):
            r = cl.rows(x)
            t = cl.contract_targets(r)
            f = cl.starts(r, t, 2022, 2023).filter(pl.col("aco_id").is_in(chosen))
            b = cl.starts(r, t, 2023, 2022).filter(pl.col("aco_id").is_in(chosen))
            f, b = (s.filter(pl.col("lever") == "admissions") for s in (f, b))
            return cl.summary(f)["closed"], cl.beyond_chance(f, b)

        r = cl.rows(d)
        t = cl.contract_targets(r).filter(
            (pl.col("lever") == "admissions") & (pl.col("performance_year") == 2022)
        )
        half = {
            a: (g / rate) ** 0.5
            for a, g, rate in t.select("aco_id", "target", "rate").iter_rows()
            if a in set(chosen)
        }
        better = d.with_columns(
            pl.when(pl.col("performance_year") > 2022)
            .then(pl.col("admissions") * pl.col("aco_id").replace_strict(half, default=1.0))
            .otherwise(pl.col("admissions"))
        )
        before, after = closed(d), closed(better)
        assert after[0] - before[0] == pytest.approx(0.5, abs=0.05)
        assert after[1]["closed_ci"][0] > 0

    def test_only_acos_in_both_years_count_in_either_direction(self):
        d = wander(n=600)
        gone = [f"A{i:05d}" for i in range(0, 600, 3)]
        d = d.filter(~(pl.col("aco_id").is_in(gone) & (pl.col("performance_year") == 2023)))
        r = cl.rows(d)
        t = cl.contract_targets(r)
        f, b = cl.starts(r, t, 2022, 2023), cl.starts(r, t, 2023, 2022)
        c = cl.beyond_chance(f, b)
        assert c["forward"] == f.filter(~pl.col("left")).height < f.height
        assert c["backward"] == b.filter(~pl.col("left")).height
        assert c["closed"] == pytest.approx(
            cl.summary(f)["closed"] - cl.summary(b)["closed"], abs=1e-5
        )


class TestLasting:
    def test_behind_two_years_running(self):
        # A0011 was behind, then wasn't. A0000 wasn't, then was. A0010 was behind in both.
        second = {**ladder(), "A0011": 100.0, "A0000": 210.0}
        third = second
        d = cl.rows(frame({2022: ladder(), 2023: second, 2024: third}))
        s = cl.lasting(d, cl.contract_targets(d), 2023, 2024)
        ids = s.filter(pl.col("lever") == "admissions")["aco_id"].to_list()
        assert "A0010" in ids and "A0011" not in ids and "A0000" not in ids


class TestRules:
    def result(self, **change):
        base = {
            "base_years": {"2022": 0.10, "2023": 0.12, "2024": 0.15},
            "pooled_one_year": 0.12,
            "contract": {"1": 0.12, "2": 0.15, "3": 0.2},
            "similar": {"1": 0.14, "2": 0.2, "3": 0.28},
        }
        return cl.decide(**{**base, **change})

    def test_passes(self):
        assert all(self.result().values())

    def test_fails_when_a_base_year_stands_out(self):
        r = self.result(base_years={"2022": 0.10, "2023": 0.12, "2024": 0.23})
        assert r == {"stable": False, "same_peers": True}

    def test_fails_when_peers_change_the_answer(self):
        r = self.result(similar={"1": 0.14, "2": 0.2, "3": 0.31})
        assert r == {"stable": True, "same_peers": False}

    def test_a_missing_figure_is_a_failure(self):
        assert not self.result(similar={"1": 0.14, "2": 0.2, "3": None})["same_peers"]

    def test_only_bands_with_enough_followed_are_shown(self):
        assert cl.shown({"followed": 50}) and not cl.shown({"followed": 49})


def test_nobody_behind_is_reported_as_nobody():
    d = cl.rows(frame({2022: ladder(), 2023: ladder()}))
    s = cl.starts(d, cl.contract_targets(d), 2022, 2023).clear()
    assert cl.beyond_chance(s, s) is None


def test_run_reports_every_lever_horizon_and_band():
    d = wander(n=300, seed=4)
    rng = np.random.default_rng(5)
    d = d.with_columns(
        [
            pl.Series(c, d[c] * np.exp(rng.normal(0, 0.1, d.height)))
            for c in ("snf_discharges", "snf_length_of_stay", "ed_visits")
        ]
    )
    ids = sorted(d["aco_id"].unique())
    near = [[j for j in range(300) if j != i][:30] for i in range(300)]
    tables = {str(y): {"aco_id": ids, "similar": near} for y in cl.YEARS}
    out = cl.run(d, tables)
    assert set(out["levers"]) == set(cl.LEVERS)
    a = out["levers"]["admissions"]
    assert set(a["horizons"]) == {"1", "2", "3"}
    assert len(a["horizons"]["1"]["bands"]) == 4
    assert set(a["targets"]) == {"2022", "2023", "2024", "2025"}
    assert set(out["every_lever"]["horizons"]) == {"1", "2", "3"}
    assert out["shown_beside_upside"] == all(v["passes"] for v in out["levers"].values())
    assert a["passes"] == all(a["rules"].values())
    # Three base years one year on, one base year three years on.
    assert a["horizons"]["1"]["starts"] > 2.5 * a["horizons"]["3"]["starts"]
    assert a["horizons"]["3"]["lasting"] is None
    assert sum(b["starts"] for b in a["horizons"]["2"]["bands"]) == a["horizons"]["2"]["starts"]
