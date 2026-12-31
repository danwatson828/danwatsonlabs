"""The last-two-minutes model for the shipped fit and every refit, in one small file.

A fitted table is 18 MB, and the app needs 51. Two things make them small. The shipped table keeps
only one-score leads, in 255 steps. And the refits differ from it in similar ways, so each is
the shipped table plus its own amounts of `PARTS` shared patterns. Those change slowly, so they're
kept every few seconds and yards.

The file: a 4-byte length, that much JSON, the shipped table (each second as the change from the one
before), then the patterns. packages/gamecall-engine/src/ending.ts reads it.
"""

import gzip
import json
import struct
from dataclasses import dataclass

import numpy as np
from scipy.special import expit, logit

from nfl.endgame import FIELD, LEADS, ONE_SCORE, SECONDS, TIMEOUTS, Adjusted

LEVELS = 255
LOW = 0.002  # as in `Adjusted`
PARTS = 12
STEP = 0.02  # log odds
EVERY = {"seconds": 4, "yards": 6}
WIDTH = 2 * ONE_SCORE + 1
SHAPE = (SECONDS + 1, FIELD, TIMEOUTS, TIMEOUTS, WIDTH)


def knots(n: int, every: int) -> np.ndarray:
    """Places every few steps, always with the last one."""
    return np.unique(np.append(np.arange(0, n, every), n - 1))


SECOND, YARD = knots(SHAPE[0], EVERY["seconds"]), knots(SHAPE[1], EVERY["yards"])


def odds(p: np.ndarray) -> np.ndarray:
    return logit(np.clip(p, LOW, 1 - LOW))


def between(at: np.ndarray, places: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The knot before each place, and how far past it, from 0 to 1."""
    i = np.clip(np.searchsorted(places, at, side="right") - 1, 0, len(places) - 2)
    return i, (at - places[i]) / (places[i + 1] - places[i])


@dataclass
class Packed:
    """One fit's table, as the app has it. Stands in for `Endgame` where leads are one score."""

    shipped: np.ndarray  # in steps of 1 / LEVELS
    patterns: np.ndarray  # part, second knot, yard knot, timeouts, their timeouts, lead
    amounts: np.ndarray  # by part, all zero for the shipped fit

    def value(self, seconds, spot, mine, other, lead) -> np.ndarray:
        t = np.clip(np.rint(seconds), 0, SECONDS).astype(int)
        y, mine, other, lead = (np.rint(x).astype(int) for x in (spot, mine, other, lead))
        y, lead = y - 1, lead + ONE_SCORE
        out = odds(self.shipped[t, y, mine, other, lead] / LEVELS)
        (i, u), (j, v) = between(t, SECOND), between(y, YARD)
        for a, wa in ((i, 1 - u), (i + 1, u)):
            for b, wb in ((j, 1 - v), (j + 1, v)):
                moved = self.patterns[:, a, b, mine, other, lead].T @ self.amounts
                out = out + wa * wb * STEP * moved
        return expit(out)


def one_score(table: np.ndarray) -> np.ndarray:
    return np.clip(table[..., LEADS - ONE_SCORE : LEADS + ONE_SCORE + 1], 0, 1)


def pack(fits: list[Adjusted]) -> bytes:
    """The shipped fit first, then the refits."""
    full = one_score(fits[0].model.first_down)
    shipped = np.rint(full * LEVELS).astype(np.uint8)
    here = np.ix_(SECOND, YARD)
    base = odds(full[here])
    moves = np.array([odds(one_score(f.model.first_down)[here]) - base for f in fits[1:]])
    # Differences matter most where a game is undecided, so those count for more.
    p = full[here]
    weight = (np.sqrt(p * (1 - p)) + 0.02).ravel()
    flat = moves.reshape(len(moves), -1) * weight
    left, size, right = np.linalg.svd(flat.astype(np.float64), full_matrices=False)
    parts = min(PARTS, len(moves))
    amounts = left[:, :parts] * size[:parts]
    largest = np.abs(amounts).max(0)
    patterns = (right[:parts] / weight) * largest[:, None]
    # Each pattern fills the range a byte has.
    scale = np.maximum(np.abs(patterns).max(1) / (127 * STEP), 1e-9)
    patterns = np.rint(patterns / scale[:, None] / STEP).astype(np.int8)
    head = {
        "levels": LEVELS, "low": LOW, "step": STEP, "shape": SHAPE,
        "seconds": SECOND.tolist(), "yards": YARD.tolist(), "parts": parts,
        "fits": [
            {"weights": [round(float(w), 6) for w in f.weights], "amounts": a}
            for f, a in zip(
                fits,
                [[0.0] * parts, *(np.round(amounts / largest * scale, 6).tolist())],
                strict=True,
            )
        ],
    }  # fmt: skip
    text = json.dumps(head, separators=(",", ":")).encode()
    changes = np.diff(shipped, axis=0, prepend=np.uint8(0))  # wraps around, as bytes do
    raw = struct.pack("<I", len(text)) + text + changes.tobytes() + patterns.tobytes()
    return gzip.compress(raw, 9, mtime=0)


def unpack(data: bytes) -> list[Adjusted]:
    raw = gzip.decompress(data)
    size = struct.unpack_from("<I", raw)[0]
    head = json.loads(raw[4 : 4 + size])
    count = int(np.prod(SHAPE))
    changes = np.frombuffer(raw, np.uint8, count, 4 + size).reshape(SHAPE)
    shipped = np.cumsum(changes, axis=0, dtype=np.uint8)
    patterns = np.frombuffer(raw, np.int8, offset=4 + size + count)
    patterns = patterns.reshape(head["parts"], len(SECOND), len(YARD), *SHAPE[2:])
    return [
        Adjusted(Packed(shipped, patterns, np.array(f["amounts"])), np.array(f["weights"]))
        for f in head["fits"]
    ]
