/**
 * Win probability and the data range (model spec, section 7).
 *
 * The games always run with the two players in a fixed order (alphabetical by slug and
 * window), so a against b and b against a play the very same games and their win counts add
 * up to the number of games exactly. Half the games start with each player.
 */
import { emptyMoveStats, runGame, tablesFor } from "./game";
import { ROLL, gameSeed, normal, roll } from "./random";
import type { BodyField, Field, Move, MoveCount, Profile, RatingField } from "./types";

export interface WinProbability {
  /** a's chance to win, averaging both starts. */
  pA: number;
  winsA: number;
  games: number;
  /** Half-width of the 95% sampling band, in probability. */
  band: number;
  pAWhenAStarts: number;
  pAWhenBStarts: number;
  /** What having the ball first is worth to a: pAWhenAStarts − pAWhenBStarts. */
  firstBall: number;
  avgScore: [number, number];
  /** Share of games each player wins 11–0 (or by a shutout at the cap). */
  shutouts: [number, number];
  avgPossessions: number;
  makeRates: { a: Record<Move, MoveCount>; b: Record<Move, MoveCount> };
}

export interface RunOptions {
  games?: number;
  /** The run's seed: the matchup seed in the app (random.matchupSeed). */
  seed: number;
  /** Called with the share of games played so far, for progress bars. Never changes a result. */
  onProgress?: (done: number) => void;
}

const key = (p: Profile) => `${p.slug}:${p.window}`;

export function winProbability(a: Profile, b: Profile, opts: RunOptions): WinProbability {
  const games = opts.games ?? 10_000;
  const swap = key(b) < key(a);
  const [first, second] = swap ? [b, a] : [a, b];
  const tables = tablesFor(first, second);
  const stats = emptyMoveStats();

  // Counts for the first player in the fixed order: [when first starts, when second starts].
  const n: [number, number] = [0, 0];
  const wins: [number, number] = [0, 0];
  const points: [number, number] = [0, 0];
  const shutouts: [number, number] = [0, 0];
  let possessions = 0;

  for (let g = 0; g < games; g++) {
    const firstStarts = g % 2 === 0;
    const r = runGame(tables, gameSeed(opts.seed, g), firstStarts ? "a" : "b", null, stats);
    const s = firstStarts ? 0 : 1;
    n[s]++;
    if (r.winner === "a") wins[s]++;
    points[0] += r.score[0];
    points[1] += r.score[1];
    if (r.score[1] === 0) shutouts[0]++;
    if (r.score[0] === 0) shutouts[1]++;
    possessions += r.possessions;
    if (opts.onProgress && ((g + 1) % 500 === 0 || g + 1 === games))
      opts.onProgress((g + 1) / games);
  }

  // Back to the caller's order.
  const aStarts = swap ? 1 : 0;
  const bStarts = swap ? 0 : 1;
  const winsFirst = (s: 0 | 1) => wins[s];
  const winsAWhen = (s: 0 | 1) => (swap ? n[s] - winsFirst(s) : winsFirst(s));
  const pAWhenAStarts = n[aStarts] ? winsAWhen(aStarts) / n[aStarts] : 0;
  const pAWhenBStarts = n[bStarts] ? winsAWhen(bStarts) / n[bStarts] : 0;
  const winsA = winsAWhen(0) + winsAWhen(1);
  const variance =
    (n[aStarts] ? (pAWhenAStarts * (1 - pAWhenAStarts)) / n[aStarts] : 0) +
    (n[bStarts] ? (pAWhenBStarts * (1 - pAWhenBStarts)) / n[bStarts] : 0);
  const pick = <T>(pair: [T, T]): [T, T] => (swap ? [pair[1], pair[0]] : pair);

  return {
    pA: (pAWhenAStarts + pAWhenBStarts) / 2,
    winsA,
    games,
    band: (1.96 * Math.sqrt(variance)) / 2,
    pAWhenAStarts,
    pAWhenBStarts,
    firstBall: pAWhenAStarts - pAWhenBStarts,
    avgScore: pick([points[0] / games, points[1] / games]),
    shutouts: pick([shutouts[0] / games, shutouts[1] / games]),
    avgPossessions: possessions / games,
    makeRates: swap ? { a: stats[1], b: stats[0] } : { a: stats[0], b: stats[1] },
  };
}

const BODY_FIELDS: readonly BodyField[] = [
  "heightIn",
  "weightLb",
  "wingspanIn",
  "standingReachIn",
  "firstStep",
  "lateralQuickness",
  "vertical",
  "strength",
  "handle",
];
const RATING_FIELDS: readonly RatingField[] = [
  "finishing",
  "midrange",
  "three",
  "creation",
  "ballSecurity",
  "offReb",
  "defReb",
  "hands",
  "rimProtection",
  "onBallDefense",
  "foulDraw",
  "foulProne",
];
export const FIELDS: readonly Field[] = [...BODY_FIELDS, ...RATING_FIELDS];
const ATHLETIC: ReadonlySet<Field> = new Set<Field>([
  "firstStep",
  "lateralQuickness",
  "vertical",
  "strength",
  "handle",
]);

const isBodyField = (f: Field): f is BodyField => (BODY_FIELDS as readonly Field[]).includes(f);

/** One draw of a player: every field with an uncertainty, drawn from its value and sd. */
export function drawProfile(p: Profile, seed: number, draw: number, side: 0 | 1): Profile {
  const body = { ...p.body };
  const ratings = { ...p.ratings };
  FIELDS.forEach((f, i) => {
    const sd = p.sd[f];
    if (!sd) return;
    const z = normal(
      roll(seed, draw, i * 2 + side, ROLL.drawU1),
      roll(seed, draw, i * 2 + side, ROLL.drawU2),
    );
    if (isBodyField(f)) {
      const v = body[f] + sd * z;
      body[f] = ATHLETIC.has(f) ? Math.min(100, Math.max(0, v)) : v;
    } else ratings[f] += sd * z;
  });
  return { ...p, body, ratings };
}

export interface DataRange {
  p10: number;
  p90: number;
  /** a's win probability in each draw. */
  draws: number[];
}

/** Linear-interpolated quantile of sorted values. */
function quantile(sorted: readonly number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo]!;
  const b = sorted[hi]!;
  return a + (b - a) * (pos - lo);
}

/**
 * What we don't know about the players: 20 versions of the matchup, each with every
 * uncertain field drawn again, each over the same games (so the spread is the data's).
 */
export function dataRange(
  a: Profile,
  b: Profile,
  opts: { draws?: number; games?: number; seed: number; onProgress?: (done: number) => void },
): DataRange {
  const draws = opts.draws ?? 20;
  const games = opts.games ?? 1_000;
  const ps: number[] = [];
  for (let k = 0; k < draws; k++) {
    const x = drawProfile(a, opts.seed, k, 0);
    const y = drawProfile(b, opts.seed, k, 1);
    ps.push(winProbability(x, y, { games, seed: opts.seed }).pA);
    opts.onProgress?.((k + 1) / draws);
  }
  const sorted = [...ps].sort((m, n) => m - n);
  return { p10: quantile(sorted, 0.1), p90: quantile(sorted, 0.9), draws: ps };
}
