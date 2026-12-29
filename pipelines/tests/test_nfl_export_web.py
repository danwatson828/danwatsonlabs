"""The refits behind Gamecall's ranges, and the files the app downloads."""

import gzip
import json

import numpy as np
import xgboost as xgb

from nfl import draws, early, export_web
from nfl.fourth import engine as fourth
from nfl.wp import engine as wp


def test_a_draw_is_reproducible_and_keeps_the_number_of_games():
    games = [f"game_{i}" for i in range(500)]
    first = draws.resample(games, 3)
    assert first == draws.resample(games[::-1], 3)  # the order games arrive in doesn't matter
    assert first != draws.resample(games, 4)
    assert first != draws.resample(games, 3, seed=1)
    assert sum(first.values()) == 500
    assert 0.58 < len(first) / 500 < 0.68  # about 63% of games turn up at least once


def test_packed_trees_give_the_same_answer():
    rng = np.random.default_rng(1)
    x = rng.normal(size=(2000, 3)).astype(np.float32)
    y = (x[:, 0] + x[:, 1] ** 2 > 0.5).astype(float)
    params = {"max_depth": 4, "objective": "binary:logistic", "base_score": 0.5}
    booster = xgb.train(params, xgb.DMatrix(x, y), 20)
    feature, threshold, leaf = export_web.full_trees(booster)
    total = np.zeros(len(x))
    for f, t, value in zip(feature, threshold, leaf, strict=True):
        at = np.zeros(len(x), int)
        for _ in range(export_web.DEPTH):
            at = 2 * at + 1 + (x[np.arange(len(x)), f[at]] >= t[at])
        total += value[at - export_web.SPLITS]
    assert np.allclose(total, booster.predict(xgb.DMatrix(x), output_margin=True), atol=1e-5)


def test_the_app_has_the_shipped_models():
    plays = json.loads(early.MODEL.read_text())
    packed = export_web.pack([export_web.one_fit(wp.MODEL, fourth.MODEL, plays)])
    committed = (export_web.OUT / "model.bin.gz").read_bytes()
    assert gzip.decompress(packed) == gzip.decompress(committed), "run nfl.export_web"
