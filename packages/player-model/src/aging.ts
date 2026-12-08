import {
  gameScore,
  type PlayerHistory,
  type Projection,
  type Rates,
  type SeasonLine,
} from "./model";

/**
 * Aging curve (docs/methods/nba-projections-plan.md, step 2), by the delta method: each
 * player's change in Game Score per 36 minutes from one season to the next, at his age in the
 * first, weighted by the harmonic mean of his minutes in the two. A weighted quadratic in age
 * smooths it.
 *
 * Known bias: only players who play the next season count, so players who decline out of the
 * league are missing and the curve runs a little optimistic at older ages.
 */

export interface AgingPoint {
  age: number;
  /** Change in Game Score per 36 minutes, next season minus this one. */
  delta: number;
  weight: number;
}

export interface AgingCurve {
  /** Expected one-season change in Game Score per 36 for a player of this age. */
  at(age: number): number;
  minAge: number;
  maxAge: number;
  /** Player-season pairs the curve was fitted on. */
  n: number;
}

/** Age on Feb 1 of the season's second calendar year (2025 is 2025-26: Feb 1, 2026). */
export function ageOn(birthDate: string, season: number): number {
  const [y, m, d] = birthDate.split("-").map(Number) as [number, number, number];
  const ref = season + 1;
  return ref - y - (m > 2 || (m === 2 && d > 1) ? 1 : 0);
}

const gs36 = (s: SeasonLine) => (gameScore(s as unknown as Rates) / s.min) * 36;

/** Season-to-season changes, from each season in `fromSeasons` to the one after. */
export function agingDeltas(
  players: (PlayerHistory & { birthDate?: string | null })[],
  fromSeasons: number[],
  minMinutes = 250,
): AgingPoint[] {
  const out: AgingPoint[] = [];
  for (const p of players) {
    if (!p.birthDate) continue;
    for (const y of fromSeasons) {
      const a = p.seasons.find((s) => s.season === y);
      const b = p.seasons.find((s) => s.season === y + 1);
      if (!a || !b || a.min < minMinutes || b.min < minMinutes) continue;
      out.push({
        age: ageOn(p.birthDate, y),
        delta: gs36(b) - gs36(a),
        weight: (2 * a.min * b.min) / (a.min + b.min),
      });
    }
  }
  return out;
}

/** Weighted least squares fit of delta = c0 + c1·age + c2·age², held flat past the data's ages. */
export function fitAgingCurve(points: AgingPoint[]): AgingCurve {
  const ages = new Set(points.map((p) => p.age));
  if (ages.size < 3) return { at: () => 0, minAge: 0, maxAge: 0, n: points.length };
  const minAge = Math.min(...ages);
  const maxAge = Math.max(...ages);
  const mid = (minAge + maxAge) / 2; // center for numerical stability

  // Normal equations: (XᵀWX) c = XᵀWy, X = [1, x, x²], x = age − mid.
  const A = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const r = [0, 0, 0];
  for (const p of points) {
    const x = p.age - mid;
    const row = [1, x, x * x];
    for (let i = 0; i < 3; i++) {
      r[i]! += p.weight * row[i]! * p.delta;
      for (let j = 0; j < 3; j++) A[i]![j]! += p.weight * row[i]! * row[j]!;
    }
  }
  const c = solve3(A, r);
  // If the fit is U-shaped, hold it at its low point past the bottom: the rise after it comes
  // from survivors (only players still good enough keep playing), not from players improving.
  const bottom = c[2] > 0 ? mid - c[1] / (2 * c[2]) : Infinity;
  return {
    at: (age) => {
      const x = Math.min(maxAge, Math.max(minAge, age), bottom) - mid;
      return c[0] + c[1] * x + c[2] * x * x;
    },
    minAge,
    maxAge,
    n: points.length,
  };
}

function solve3(A: number[][], b: number[]): [number, number, number] {
  const m = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let i = col + 1; i < 3; i++) if (Math.abs(m[i]![col]!) > Math.abs(m[piv]![col]!)) piv = i;
    [m[col], m[piv]] = [m[piv]!, m[col]!];
    for (let i = 0; i < 3; i++) {
      if (i === col) continue;
      const f = m[i]![col]! / m[col]![col]!;
      for (let j = col; j < 4; j++) m[i]![j]! -= f * m[col]![j]!;
    }
  }
  return [m[0]![3]! / m[0]![0]!, m[1]![3]! / m[1]![1]!, m[2]![3]! / m[2]![2]!];
}

/**
 * Add one season of aging to a projection: the curve at his age last season, from per 36 to his
 * projected minutes. Only Game Score moves; the box-score rates stay as projected.
 */
export function ageAdjust(
  proj: Projection,
  ageLastSeason: number | undefined,
  curve: AgingCurve,
): Projection & { ageAdjustment: number } {
  if (ageLastSeason === undefined) return { ...proj, ageAdjustment: 0 };
  const adj = (curve.at(ageLastSeason) * proj.mpg) / 36;
  return { ...proj, gameScore: proj.gameScore + adj, ageAdjustment: adj };
}

/** A name in a form two sources agree on: no accents, punctuation, case or Jr./Sr./II–IV. */
export function nameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

/** Nicknames a source uses in place of a first name that isn't a short form of it (name keys). */
const NICKNAMES: Record<string, string> = { ace: "airious", bones: "nahshon", bub: "carlton" };
const firstOf = (key: string) => {
  const f = key.split(" ")[0] ?? "";
  return NICKNAMES[f] ?? f;
};

/**
 * Whether two names are one player as two sources write him: the same name keys, the same last
 * name with one first name a short form or known nickname of the other ("Ron" / "Ronald",
 * "Bub" / "Carlton"), or the same two names in the other order ("Yang Hansen" / "Hansen Yang").
 */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [nameKey(a), nameKey(b)];
  if (x === y) return true;
  const [xs, ys] = [x.split(" "), y.split(" ")];
  if (xs.length === 2 && ys.length === 2 && xs[0] === ys[1] && xs[1] === ys[0]) return true;
  if (xs.at(-1) !== ys.at(-1)) return false;
  const [fx, fy] = [firstOf(x), firstOf(y)];
  return fx.startsWith(fy) || fy.startsWith(fx);
}

/** Attach birth dates by name. A name two people share gets none rather than a guess. */
export function matchBirthDates<P extends PlayerHistory>(
  players: P[],
  people: { name: string; birthDate: string | null }[],
): (P & { birthDate?: string })[] {
  const byName = new Map<string, string | null>();
  for (const p of people) {
    if (!p.birthDate) continue;
    const k = nameKey(p.name);
    const seen = byName.get(k);
    byName.set(k, seen === undefined || seen === p.birthDate ? p.birthDate : null);
  }
  return players.map((p) => ({ ...p, birthDate: byName.get(nameKey(p.name)) ?? undefined }));
}

/** Season pairs the age curve is fitted on: the last few before the target. */
export const AGING_WINDOW = 2;

/**
 * The age curve for projecting `target`: fitted on the last AGING_WINDOW season pairs that end
 * before it, and the adjustment to apply. Only the last few, because birth dates come from this
 * season's contracts: further back, the only players with a known age are the ones who lasted,
 * and a curve fitted on survivors says players age better than they do.
 */
export function agingFor(
  players: (PlayerHistory & { birthDate?: string | null })[],
  target: number,
) {
  const seasons = [...new Set(players.flatMap((p) => p.seasons.map((s) => s.season)))];
  const fromSeasons = seasons
    .filter((y) => y + 1 <= target - 1 && y >= target - 1 - AGING_WINDOW)
    .sort((a, b) => a - b);
  const curve = fitAgingCurve(agingDeltas(players, fromSeasons));
  const birth = new Map(players.map((p) => [p.id, p.birthDate ?? undefined]));
  const adjust = (p: PlayerHistory, proj: Projection) => {
    const b = birth.get(p.id);
    return ageAdjust(proj, b ? ageOn(b, target - 1) : undefined, curve);
  };
  return { curve, fromSeasons, adjust };
}
