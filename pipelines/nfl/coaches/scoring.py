"""The arithmetic of a coach's grade. Rules: docs/nfl/methodology.md, sections 4 and 7.

Everything here works on numbers alone. Values are chances of winning from 0 to 1; options that
aren't legal are NaN.

These constants were set, and the tests below written, before any coach's name was looked at.
"""

from dataclasses import dataclass

import numpy as np

RANKED_FROM = 100  # graded decisions
SHARE = 0.9
SEASON = 160  # decisions: about what a team faces in a season, so careers read as "a season"
# A season says something about the next only if it has this many decisions.
ENOUGH = {"fourth_down": 50, "try": 15, "all": 100}
# How the ranking is stress-tested (methodology, "How much depends on small go edges").
SMALL_EDGE = 0.015  # the edge for going that teams which kicked instead didn't confirm
STEADY = 0.8  # rank correlation below which a ranking depends on the choice
TOP, KEPT = 10, 7  # and how many of the top ten must stay there


# --- One decision --------------------------------------------------------------------------------


def over_average(values: np.ndarray, usual: np.ndarray, chosen: np.ndarray) -> np.ndarray:
    """Score 2: the value of the choice less the league's average choice here, option by option."""
    legal = np.isfinite(values)
    share = np.where(legal, usual, 0.0)
    share = share / share.sum(1, keepdims=True)
    average = (share * np.where(legal, values, 0.0)).sum(1)
    return values[np.arange(len(values)), chosen] - average


def centred(over: np.ndarray, group: np.ndarray, counts: np.ndarray) -> np.ndarray:
    """Takes each group's average off, so a season's average decision scores exactly zero. Without
    it the average coach comes out about 3 points a season ahead: the model of usual choices can't
    see everything a coach can. Only calls that count make up the average. Blanks stay blank."""
    ok = np.isfinite(over) & counts
    n = np.bincount(group[ok], minlength=group.max() + 1)
    total = np.bincount(group[ok], over[ok], group.max() + 1)
    return over - np.divide(total, n, out=np.zeros(len(n)), where=n > 0)[group]


def given_up(values: np.ndarray, chosen: np.ndarray) -> np.ndarray:
    """What the choice cost against the best option. Never below zero."""
    return np.nanmax(values, axis=1) - values[np.arange(len(values)), chosen]


def luck(after: np.ndarray, values: np.ndarray, chosen: np.ndarray) -> np.ndarray:
    """Score 3: where the play left the team, less what the choice was worth."""
    return after - values[np.arange(len(values)), chosen]


def without_small_edges(values: np.ndarray, edge: float = SMALL_EDGE) -> np.ndarray:
    """The same decisions if going is no better than the best kick wherever its lead is small. The
    first option is going for it."""
    out, kick = values.copy(), np.nanmax(values[:, 1:], axis=1)
    small = (values[:, 0] > kick) & (values[:, 0] - kick < edge)
    out[small, 0] = kick[small]
    return out


def with_half_edges(values: np.ndarray) -> np.ndarray:
    """The same decisions if every lead going has over the best kick is only half as big."""
    out, kick = values.copy(), np.nanmax(values[:, 1:], axis=1)
    ahead = values[:, 0] > kick
    out[ahead, 0] = ((values[:, 0] + kick) / 2)[ahead]
    return out


# --- Shrinkage -----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Spread:
    """How much coaches differ, and how much a single decision's score jumps about."""

    skill: float  # variance between coaches that lasts from one season to the next
    noise: float  # variance of one decision's score

    def weight(self, n: np.ndarray) -> np.ndarray:
        n = np.asarray(n, float)
        if self.skill <= 0:
            return np.zeros_like(n)
        return self.skill * n / (self.skill * n + self.noise)

    def doubt(self, n: np.ndarray) -> np.ndarray:
        """How far true skill typically is from the shrunk average."""
        return np.sqrt(np.maximum(self.skill, 0) * (1 - self.weight(n)))


def noise_variance(score: np.ndarray, count: np.ndarray, group: np.ndarray) -> float:
    """Variance of one decision's score, from how a coach's games differ within a season. Decisions
    in a game share its swings, so games are the unit. One row per game."""
    k = np.unique(group, return_inverse=True)[1]
    n, games = np.bincount(k, count), np.bincount(k)
    mean = np.bincount(k, score) / n
    apart = np.bincount(k, (score - mean[k] * count) ** 2)
    some = games > 1
    of_mean = apart[some] / n[some] ** 2 * games[some] / (games[some] - 1)
    return float(np.average(of_mean * n[some], weights=n[some]))


def skill_variance(first: np.ndarray, second: np.ndarray) -> float:
    """What two seasons of one coach share. Chance is independent between them, so it drops out."""
    return float(max(np.mean((first - first.mean()) * (second - second.mean())), 0.0))


# --- Does it repeat? -----------------------------------------------------------------------------


@dataclass(frozen=True)
class Repeat:
    correlation: float
    low: float
    high: float
    pairs: int

    @property
    def passes(self) -> bool:
        """The rule for showing ranks: the 90% range is above zero."""
        return self.low > 0


def repeats(first: np.ndarray, second: np.ndarray, who: np.ndarray, seed: int = 1) -> Repeat:
    """The correlation of two halves of a coach's record, with a range from resampling coaches."""
    k = np.unique(who, return_inverse=True)[1]
    rng, count = np.random.default_rng(seed), k.max() + 1
    found = []
    for _ in range(2000):
        w = np.bincount(rng.integers(0, count, count), minlength=count)[k].astype(float)
        found.append(_correlation(first, second, w))
    low, high = np.quantile(found, [(1 - SHARE) / 2, (1 + SHARE) / 2])
    here = _correlation(first, second, np.ones(len(first)))
    return Repeat(here, float(low), float(high), len(first))


def _correlation(x: np.ndarray, y: np.ndarray, w: np.ndarray) -> float:
    x, y = x - np.average(x, weights=w), y - np.average(y, weights=w)
    return float((w * x * y).sum() / np.sqrt((w * x * x).sum() * (w * y * y).sum()))


# --- Ranges and ranks ----------------------------------------------------------------------------


def likely(
    shrunk: np.ndarray,
    doubt: np.ndarray,
    moved: np.ndarray,
    seed: int = 2,
    added: np.ndarray | None = None,
) -> np.ndarray:
    """Plausible true scores, version x coach. `moved` is how far each refit of the models moves
    each coach's shrunk score, so model error the refits show is in here too.

    Resampling a coach's games around a shrunk score gives ranges that are too short: with half of
    a raw score shrunk away they hold the truth 75% of the time, not 90%. So true scores are drawn
    from what shrinkage itself says is left unknown.

    `added` marks coaches or seasons that came with the season being played. They get chances of
    their own, so adding one doesn't change the luck of the draw for everyone else."""
    rng = np.random.default_rng(seed)
    versions = moved[rng.integers(0, len(moved), max(len(moved), 2000))]
    if added is None:
        added = np.zeros(len(shrunk), bool)
    chance = np.empty(versions.shape)
    chance[:, ~added] = rng.normal(size=(len(versions), int((~added).sum())))
    chance[:, added] = rng.normal(size=(len(versions), int(added.sum())))
    return shrunk + versions + chance * doubt


def ends(draws: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    low, high = np.quantile(draws, [(1 - SHARE) / 2, (1 + SHARE) / 2], axis=0)
    return low, high


def ranks(score: np.ndarray) -> np.ndarray:
    """1 is the highest. Works on one list or on version x coach."""
    order = np.argsort(-score, axis=-1, kind="stable")
    out = np.empty_like(order)
    np.put_along_axis(
        out, order, np.broadcast_to(np.arange(1, score.shape[-1] + 1), order.shape), -1
    )
    return out


@dataclass(frozen=True)
class Compared:
    correlation: float
    kept: int

    @property
    def depends(self) -> bool:
        return self.correlation < STEADY or self.kept < KEPT


def compare(main: np.ndarray, other: np.ndarray) -> Compared:
    """Whether another way of scoring gives the same ranking."""
    a, b = ranks(main), ranks(other)
    return Compared(
        _correlation(a.astype(float), b.astype(float), np.ones(len(a))),
        int(((a <= TOP) & (b <= TOP)).sum()),
    )
