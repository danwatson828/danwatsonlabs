"""Case-mix models on panels whose answer is known, then the committed proof.

Rules and their reasons: docs/methods/aco-case-mix.md.
"""

import json

import numpy as np
import polars as pl
import pytest

from aco import analyze, casemix, casemix_proof
from aco.casemix import COMPOSITION, MODELS, OUTCOMES

YEARS = (2022, 2023, 2024, 2025)
SCORES = [f"hcc_{t}_py" for t in ("esrd", "dis", "agdu", "agnd")]
FIXED = {
    "snf_discharges": 45.0,
    "snf_length_of_stay": 24.0,
    "ed_visits": 700.0,
    "ed_visits_admitted": 180.0,
    "primary_care_visits": 4000.0,
    "spend_inpatient": 3500.0,
    "spend_snf": 600.0,
    "spend_outpatient": 3000.0,
    "spend_part_b": 3500.0,
}


def panel(n=160, mix=0.0, sickness=0.0, coding=0.0, style=0.05, wobble=0.02, drift=0.0, seed=3):
    """mix, sickness: how far composition and real illness move admissions.

    coding: how far an ACO's fixed practice style moves its score. drift: yearly score growth that
    has nothing to do with illness.
    """
    rng = np.random.default_rng(seed)
    rows = []
    for i in range(n):
        esrd, dis, agdu = rng.uniform(0.005, 0.02), rng.uniform(0.05, 0.2), rng.uniform(0.03, 0.2)
        under, mid, old = rng.uniform(0.05, 0.2), rng.uniform(0.2, 0.4), rng.uniform(0.05, 0.2)
        female, lti = rng.uniform(0.5, 0.6), rng.uniform(0.001, 0.05)
        habit, ill = rng.normal(0, style), rng.normal(0, 0.1)
        py = float(rng.integers(6_000, 40_000))
        for y in YEARS:
            now = ill + rng.normal(0, 0.03)
            # Who is assigned shifts a little every year.
            esrd, dis, agdu, under, mid, old, female, lti = (
                v * rng.uniform(0.98, 1.02) for v in (esrd, dis, agdu, under, mid, old, female, lti)
            )
            score = 0.5 * (dis - 0.125) + now + coding * habit + drift * rng.normal(0, 0.06)
            use = np.exp(
                mix * (4 * (dis - 0.125) + 3 * (old - 0.125))
                + sickness * now
                + habit
                + rng.normal(0, wobble)
            )
            rows.append(
                {
                    "aco_id": f"A{i:04d}",
                    "performance_year": y,
                    "mid_year_termination": False,
                    "person_years": py,
                    "assigned_beneficiaries": py,
                    "person_years_esrd": esrd * py,
                    "person_years_dis": dis * py,
                    "person_years_agdu": agdu * py,
                    "person_years_agnd": (1 - esrd - dis - agdu) * py,
                    **{
                        f"hcc_{t}_py": float(np.exp(score)) for t in ("esrd", "dis", "agdu", "agnd")
                    },
                    "beneficiaries_under_65": under * py,
                    "beneficiaries_75_84": mid * py,
                    "beneficiaries_85_plus": old * py,
                    "beneficiaries_female": female * py,
                    "percent_dual": dis + agdu,
                    "percent_lti": lti,
                    "admissions": 250 * use,
                    "expenditure_total": 12_000 * py,
                    **FIXED,
                }
            )
    return pl.DataFrame(rows)


@pytest.fixture
def quick(monkeypatch):
    monkeypatch.setattr(casemix_proof, "SPLITS", 2)
    monkeypatch.setattr(casemix_proof, "BOOT", 100)
    monkeypatch.setattr(casemix_proof, "FOLDS", 4)
    monkeypatch.setattr(casemix, "TUNE_FOLDS", 2)


def prove(df):
    return casemix_proof.study(casemix.eligible(casemix.features(df)), "admissions")


def ready(df):
    return casemix.data(casemix.eligible(casemix.features(df)), "admissions")[0]


# --- what the rules must decide ---


def test_use_set_by_composition_is_adjusted_for_composition_alone(quick):
    out = prove(panel(mix=1))
    assert out["chosen"] == "composition"
    assert not out["cost_score"]["earned"]


def test_use_unrelated_to_anything_is_not_adjusted(quick):
    out = prove(panel(mix=0))
    assert out["chosen"] is None
    assert out["models"]["composition"]["r2"] < 0.05


def test_a_score_that_tracks_sickness_within_acos_is_admitted(quick):
    out = prove(panel(mix=1, sickness=1.5))
    assert out["cost_score"]["earned"]
    assert out["cost_score"]["test"]["within"]["estimate"] == pytest.approx(1.5, abs=0.2)
    assert out["chosen"] == "composition_cost"


def test_a_score_that_only_tracks_practice_style_is_refused(quick):
    """High-use ACOs code more. The score predicts use well between ACOs, and means nothing."""
    out = prove(panel(mix=1, style=0.15, coding=2, drift=1))
    t = out["cost_score"]["test"]
    assert out["cost_score"]["gain"]["low"] > 0.05, "it does predict"
    assert t["between"]["low"] > 0.2
    assert not out["cost_score"]["earned"], "but a rise in score brings no rise in use"
    assert not out["models"]["composition_cost"]["rules"]["cost_score_earned"]


def test_noise_isnt_credited_as_skill(quick):
    out = prove(panel(mix=0, style=0, wobble=0.1))
    assert out["models"]["mean"]["persistence"] < 0.1


def test_an_outside_rate_free_of_case_mix_agrees_better_with_the_adjusted_one(quick):
    """Practice style is what the outside rate measures; composition is in the published rate."""
    df = panel(mix=1, style=0.05, wobble=0.0)
    d = casemix.eligible(casemix.features(df))
    mixed = 4 * (pl.col("person_years_dis") / pl.col("person_years") - 0.125) + 3 * (
        pl.col("beneficiaries_85_plus") / pl.col("person_years") - 0.125
    )
    style = df.select(
        "aco_id",
        "performance_year",
        ((pl.col("admissions") / 250).log() - mixed).alias("value"),
    )
    out = casemix_proof.outside(d, "admissions", style)
    assert out["gain_over_published"]["composition"]["low"] > 0.1
    assert out["agreement"]["composition"]["estimate"] > 0.85


# --- no leaks ---


def test_every_row_of_an_aco_is_held_out_together():
    d = ready(panel(n=60))
    f = casemix.folds(d.group, 10, 1)
    for g in np.unique(d.group):
        assert len(set(f[d.group == g])) == 1


def test_similar_peers_never_include_the_aco_itself_in_another_year():
    """Composition here is fixed over time, so its own other years are its nearest rows."""
    d = ready(panel(n=80, style=0.3))
    pred = casemix.Fit("similar_peers", d, k=5).relative(d)
    assert casemix_proof.r2(casemix.centered(d), pred) < 0.1


def test_the_national_trend_is_never_credited_to_a_model():
    df = panel(n=60).with_columns(
        admissions=pl.col("admissions") * 0.8 ** (pl.col("performance_year") - 2022)
    )
    base, trend = ready(panel(n=60)), ready(df)
    assert casemix.centered(trend) == pytest.approx(casemix.centered(base), abs=1e-9)


def test_settings_are_tuned_without_the_held_out_acos(monkeypatch):
    seen = []
    monkeypatch.setattr(casemix, "tune", lambda m, t: seen.append(set(t.group)) or {})
    d = ready(panel(n=40))
    casemix_proof.held_out("composition", d, 5)
    assert all(len(s) < len(set(d.group)) for s in seen)


def test_an_outlier_cant_pull_its_own_expected_rate_toward_itself():
    """Fit with the ACO included, a flexible model starts to excuse it."""
    df = panel(n=60, mix=1).with_columns(
        admissions=pl.when(pl.col("aco_id") == "A0005")
        .then(pl.col("admissions") * 3)
        .otherwise(pl.col("admissions"))
    )
    d = ready(df)
    mine = d.group == sorted(df["aco_id"].unique()).index("A0005")
    inside = casemix.fit("flexible", d).relative(d)[mine].mean()
    outside = casemix_proof.unseen("flexible", d, splits=2)[mine].mean()
    assert inside - outside > 0.05


# --- inputs ---


def test_cells_cms_hides_are_filled_at_the_midpoint_not_dropped():
    """CMS hides counts of 1-10 (PUF dictionary notes), so a hidden value is known to be small."""
    df = panel(n=20).with_columns(
        pl.when(pl.col("aco_id") == "A0003").then(None).otherwise(pl.col(c)).alias(c)
        for c in ("person_years_esrd", "percent_lti", "hcc_esrd_py")
    )
    d = casemix.eligible(casemix.features(df))
    assert "A0003" in d["aco_id"].to_list()


@pytest.mark.parametrize(
    "change",
    [
        {"percent_lti": 0.5},  # nursing-home ACO
        {"person_years": 3_000.0},
        {"mid_year_termination": True},
        {"hcc_agnd_py": None},
    ],
)
def test_acos_the_models_cant_speak_for_are_left_out(change):
    df = panel(n=20).with_columns(
        pl.when(pl.col("aco_id") == "A0003").then(pl.lit(v)).otherwise(pl.col(c)).alias(c)
        for c, v in change.items()
    )
    d = casemix.eligible(casemix.features(df))
    assert "A0003" not in d["aco_id"].to_list()
    assert d["aco_id"].n_unique() == 19


def test_race_and_place_are_never_inputs():
    assert not any(
        w in c for c in COMPOSITION for w in ("race", "white", "black", "state", "region")
    )


# --- noise ---


def test_noise_recovers_poisson_sampling_error():
    rng = np.random.default_rng(8)
    group = np.repeat(np.arange(800), 2)
    size = np.repeat(rng.uniform(300, 8_000, 800), 2)
    true = np.repeat(rng.normal(0, 0.2, 800), 2)
    y = true + rng.normal(0, 0.02, 1600) + rng.normal(0, 1, 1600) / np.sqrt(size)
    blank = np.zeros((1600, 1))
    d = casemix.Data(blank, blank[:, 0], y, np.tile([2024, 2025], 800), group, size, size)
    assert casemix_proof.noise(y, d) == pytest.approx(1, abs=0.3)
    assert casemix_proof.noise(y * 0, d, count=True) == 1, "a count can't beat Poisson"


# --- choosing ---


def model(mse, ok=True, added=True):
    return {"mse": mse, "mse_se": 0.002, "rules": {"a": ok}, "added_rules": {"b": added}}


def test_ties_go_to_the_simpler_model():
    m = {k: model(0.03, False) for k in MODELS}
    m["composition"], m["flexible"] = model(0.0110), model(0.0100)
    assert casemix_proof.choose(m) == "composition"
    m["flexible"] = model(0.005)
    assert casemix_proof.choose(m) == "flexible"
    assert casemix_proof.choose({k: model(0.01, False) for k in MODELS}) is None


def test_added_rules_can_only_take_an_adjustment_away():
    m = {k: model(0.03, False) for k in MODELS}
    m["composition_cost"] = model(0.005, True, False)
    assert casemix_proof.choose(m, ("rules",)) == "composition_cost"
    assert casemix_proof.choose(m) is None


def test_a_score_that_moves_use_only_when_the_members_change_is_refused():
    """Rises among ACOs whose membership held steady are the ones coding would produce."""
    t = {"between": {"estimate": 1.0}, "within_stable": {"estimate": 0.4, "low": 0.2}}
    assert not casemix_proof.holds_when_stable(t)
    t["within_stable"]["estimate"] = 0.6
    assert casemix_proof.holds_when_stable(t)


# --- committed output ---

PROOF = json.loads((analyze.OUT / "model_results.json").read_text())["case_mix"]
TABLES = json.loads((analyze.OUT / "case_mix.json").read_text())


def test_committed_proof_shows_every_model_tried_pass_or_fail():
    assert set(PROOF["outcomes"]) == set(OUTCOMES)
    for o in PROOF["outcomes"].values():
        assert list(o["models"]) == MODELS


def test_committed_adjustments_all_passed_every_rule():
    chosen = {k: o["chosen"] for k, o in PROOF["outcomes"].items()}
    for k, m in chosen.items():
        if m:
            tested = PROOF["outcomes"][k]["models"][m]
            assert all(tested["rules"].values()) and all(tested["added_rules"].values()), k
    for year in TABLES.values():
        assert set(year["expected"]) == set(year["se"]) == {k for k, m in chosen.items() if m}


def test_committed_proof_never_adjusts_use_with_the_cost_score():
    """HCC predicts cost. It earned no place in any use measure; this fails if that changes."""
    for k in (*casemix.COUNTS, "snf_length_of_stay"):
        assert PROOF["outcomes"][k]["chosen"] not in casemix.USES_COST, k


def test_committed_proof_never_uses_a_cost_score_that_failed():
    for o in PROOF["outcomes"].values():
        if o["chosen"] in casemix.USES_COST:
            assert o["cost_score"]["earned"]


def test_committed_tables_line_up_with_the_dataset():
    df = pl.read_parquet(analyze.OUT / "aco_year.parquet")
    for year, t in TABLES.items():
        ids = sorted(df.filter(pl.col("performance_year") == int(year))["aco_id"].to_list())
        assert t["aco_id"] == ids
        for i, near in enumerate(t["similar"]):
            assert near is None or (len(set(near)) == casemix_proof.SIMILAR and i not in near)
        for col in (*t["expected"].values(), *t["se"].values(), *t["noise"].values()):
            assert len(col) == len(ids)
            assert all(v is None or v > 0 for v in col)


def test_committed_tables_never_adjust_an_aco_without_similar_acos():
    for t in TABLES.values():
        for col in t["expected"].values():
            assert all(v is None for v, near in zip(col, t["similar"], strict=True) if near is None)


def test_similar_acos_are_really_similar():
    for c, b in PROOF["balance"].items():
        assert b["similar"] < b["all"], c


def _close(a, b):
    if isinstance(a, dict):
        assert a.keys() == b.keys()
        for k in a:
            _close(a[k], b[k])
    elif isinstance(a, list):
        for x, y in zip(a, b, strict=True):
            _close(x, y)
    elif isinstance(a, float) and not isinstance(a, bool):
        assert a == pytest.approx(b, rel=1e-3, abs=1e-6)
    else:
        assert a == b


@pytest.mark.live
def test_committed_proof_reruns_to_the_same_numbers():
    proof, tables = analyze.prove_case_mix(pl.read_parquet(analyze.OUT / "aco_year.parquet"))
    _close(json.loads(json.dumps(proof)), PROOF)
    _close(json.loads(json.dumps(tables)), TABLES)
