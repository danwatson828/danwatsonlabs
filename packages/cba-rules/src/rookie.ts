import { growWithCap } from "./cap-history";
import { minimumSalary } from "./contracts";
import type { LeagueYear } from "./league";

/**
 * First-round rookie scale: Art. VIII §1(a)–(c), Exhibit B, Art. I (iii); cap hold Art. VII
 * §4(e)(1). docs/cba/rookies-and-draft.md.
 *
 * Not modeled: forfeited picks (§1(b)(ii)), the daily reduction for unsigned picks after
 * Jan 10, second-round and two-way contracts, rookie-scale extensions.
 */

/** Exhibit B: years 1–3 scale (2022-23 dollars), 4th-year option % over year 3, QO % over year 4. */
const EXHIBIT_B: [number, number, number, number, number][] = [
  [9_212_600, 9_673_400, 10_134_000, 26.1, 40.0],
  [8_242_700, 8_655_000, 9_067_200, 26.2, 40.5],
  [7_402_200, 7_772_100, 8_142_400, 26.4, 41.2],
  [6_673_700, 7_007_500, 7_341_300, 26.5, 41.9],
  [6_043_500, 6_345_400, 6_647_700, 26.7, 42.6],
  [5_489_000, 5_763_400, 6_038_100, 26.8, 43.4],
  [5_010_800, 5_261_500, 5_511_800, 27.0, 44.1],
  [4_590_500, 4_820_100, 5_049_600, 27.2, 44.8],
  [4_219_600, 4_430_800, 4_641_700, 27.4, 45.5],
  [4_008_600, 4_209_000, 4_409_300, 27.5, 46.2],
  [3_808_200, 3_998_700, 4_189_200, 32.7, 46.9],
  [3_617_900, 3_798_900, 3_979_800, 37.8, 47.6],
  [3_436_900, 3_608_900, 3_780_700, 42.9, 48.3],
  [3_265_300, 3_428_500, 3_591_900, 48.1, 49.1],
  [3_101_700, 3_256_800, 3_411_900, 53.3, 49.8],
  [2_946_800, 3_094_100, 3_241_600, 53.4, 50.5],
  [2_799_300, 2_939_300, 3_079_300, 53.6, 51.2],
  [2_659_500, 2_792_300, 2_925_400, 53.8, 51.9],
  [2_539_700, 2_666_600, 2_793_900, 54.0, 52.6],
  [2_438_000, 2_559_900, 2_681_600, 54.2, 53.3],
  [2_340_500, 2_457_600, 2_574_700, 59.3, 54.1],
  [2_247_000, 2_359_300, 2_471_600, 64.5, 54.8],
  [2_157_200, 2_265_200, 2_372_700, 69.7, 55.5],
  [2_071_000, 2_174_500, 2_278_100, 74.9, 56.2],
  [1_987_900, 2_087_200, 2_186_900, 80.1, 56.9],
  [1_922_100, 2_018_100, 2_114_200, 80.3, 57.6],
  [1_866_600, 1_960_000, 2_053_500, 80.4, 58.3],
  [1_855_000, 1_948_100, 2_040_700, 80.5, 59.0],
  [1_841_700, 1_933_700, 2_025_900, 80.5, 60.0],
  [1_828_300, 1_919_600, 2_011_300, 80.5, 60.0],
];

const to100 = (n: number) => Math.round(n / 100) * 100;

export interface RookieScale {
  pick: number;
  /** Rookie Scale Amounts for years 1–3, this season's scale. */
  scale: [number, number, number];
  fourthYearPct: number;
  qualifyingOfferPct: number;
}

export function rookieScale(pick: number, league: LeagueYear): RookieScale {
  const row = EXHIBIT_B[pick - 1];
  if (!Number.isInteger(pick) || !row) throw new Error(`No rookie scale for pick ${pick}`);
  const grow = (n: number) => growWithCap(n, league.season, to100, league.salaryCap);
  return {
    pick,
    scale: [grow(row[0]), grow(row[1]), grow(row[2])],
    fourthYearPct: row[3],
    qualifyingOfferPct: row[4],
  };
}

export interface RookieContract {
  pick: number;
  percentOfScale: number;
  salaries: [number, number, number, number];
  options: ["none", "none", "team", "team"];
}

/** A rookie-scale deal at `percent` of scale (80–120, Art. VIII §1(c)(i)). Most sign at 120. */
export function rookieContract(pick: number, league: LeagueYear, percent = 120): RookieContract {
  if (percent < 80) throw new Error("A rookie-scale contract pays at least 80% of scale.");
  if (percent > 120) throw new Error("A rookie-scale contract pays at most 120% of scale.");
  const s = rookieScale(pick, league);
  const minimum = minimumSalary(0, league);
  const [y1, y2, y3] = s.scale.map((a) => Math.max(minimum, Math.round((a * percent) / 100)));
  const y4 = Math.round(y3! * (1 + s.fourthYearPct / 100));
  return {
    pick,
    percentOfScale: percent,
    salaries: [y1!, y2!, y3!, y4],
    options: ["none", "none", "team", "team"],
  };
}

/** A drafted, unsigned first-rounder counts 120% of his scale amount (Art. VII §4(e)(1)). */
export function rookieCapHold(pick: number, league: LeagueYear): number {
  return Math.round(rookieScale(pick, league).scale[0] * 1.2);
}

/**
 * The first-round slot a rookie-scale salary was signed at, read back from Exhibit B: the pick
 * whose 120% deal (what nearly every first-rounder signs for, Art. VIII §1(c)(i)) pays nearest
 * `salary` in contract year `year` (1–4), on the scale of `drafted`, the season he was drafted.
 * `exact` when it is that deal to within $1. Undefined when no 80–120% deal at any slot pays it.
 */
export function rookieScalePick(
  salary: number,
  year: number,
  drafted: LeagueYear,
): { pick: number; exact: boolean } | undefined {
  const i = year - 1;
  const at = (pick: number, percent: number) => rookieContract(pick, drafted, percent).salaries[i]!;
  if (salary < at(30, 80) - 1 || salary > at(1, 120) + 1) return undefined;
  let best = 1;
  for (let p = 2; p <= 30; p++)
    if (Math.abs(at(p, 120) - salary) < Math.abs(at(best, 120) - salary)) best = p;
  return { pick: best, exact: Math.abs(at(best, 120) - salary) <= 1 };
}
