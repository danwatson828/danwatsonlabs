/**
 * In-season forecast (docs/evals/season-sim-v1.md): the season so far, a team's strength
 * updated with its results, and the rest of the schedule played out.
 *
 * 1. Results so far are kept: a team's banked wins are never simulated again.
 * 2. Strength is a point margin per game against an average team on a neutral floor. Before the
 *    season it's the roster projection (the prior, with its known miss). Each game adds evidence:
 *    the opponent-adjusted margin so far (Simple Rating System). The two are combined by their
 *    precision, a normal–normal update, so early on the roster dominates and by midseason the
 *    results do.
 * 3. Each remaining game is played once per run: the home team wins with probability
 *    Φ((home − away + home edge) / s), s fitted on who won (fitWinSd), using strengths drawn
 *    once per run from each team's posterior, so a team that's better than its results gets
 *    that in every game.
 * 4. Seeds by wins inside each conference: 1–6 playoffs, 7–10 play-in. Ties go the NBA's way
 *    (head-to-head, division leader, division and conference record; see seedOrder), then a coin.
 *
 * Pure arithmetic and seeded; the fitted numbers (edge, spread, prior miss) come from the app's
 * backtest on real seasons.
 */

import { rng } from "./sim";

/** [date, home, away, home score, away score] */
export type Played = readonly [string, string, string, number, number];
/** [date, home, away] */
export type Fixture = readonly [string, string, string];

export interface TeamRecord {
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
}

export function records(played: readonly Played[]): Map<string, TeamRecord> {
  const out = new Map<string, TeamRecord>();
  const get = (c: string) => {
    let r = out.get(c);
    if (!r) out.set(c, (r = { wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 }));
    return r;
  };
  for (const [, h, a, hs, as] of played) {
    const home = get(h);
    const away = get(a);
    home.pointsFor += hs;
    home.pointsAgainst += as;
    away.pointsFor += as;
    away.pointsAgainst += hs;
    if (hs > as) {
      home.wins++;
      away.losses++;
    } else {
      away.wins++;
      home.losses++;
    }
  }
  return out;
}

/** The average home margin, in points. */
export function homeEdge(played: readonly Played[]): number {
  if (!played.length) return 0;
  return played.reduce((s, [, , , hs, as]) => s + hs - as, 0) / played.length;
}

/**
 * Simple Rating System (Basketball-Reference): rating = average margin + average opponent
 * rating, here with each margin taken net of the home edge. Solved as the least-squares fit of
 * margin = home rating − away rating + edge (Gauss–Seidel), centered on zero. `shift`, one per
 * game, is what else moved that margin (who sat, at fitAbsenceCost's price): taking it out
 * rates each team at full strength.
 */
export function srs(
  played: readonly Played[],
  edge: number,
  iterations = 1000,
  shift?: readonly number[],
): Map<string, number> {
  const codes = [...new Set(played.flatMap(([, h, a]) => [h, a]))];
  const idx = new Map(codes.map((c, i) => [c, i]));
  const n = codes.map(() => 0);
  const b = codes.map(() => 0);
  const opps: number[][] = codes.map(() => []);
  for (const [k, [, h, a, hs, as]] of played.entries()) {
    const i = idx.get(h)!;
    const j = idx.get(a)!;
    const m = hs - as - edge - (shift?.[k] ?? 0);
    n[i]!++;
    n[j]!++;
    b[i]! += m;
    b[j]! -= m;
    opps[i]!.push(j);
    opps[j]!.push(i);
  }
  const r = codes.map(() => 0);
  for (let it = 0; it < iterations; it++) {
    let change = 0;
    for (let i = 0; i < codes.length; i++) {
      const next = (b[i]! + opps[i]!.reduce((s, j) => s + r[j]!, 0)) / n[i]!;
      change = Math.max(change, Math.abs(next - r[i]!));
      r[i] = next;
    }
    const mean = r.reduce((s, x) => s + x, 0) / r.length;
    for (let i = 0; i < r.length; i++) r[i]! -= mean;
    if (change < 1e-10) break;
  }
  return new Map(codes.map((c, i) => [c, r[i]!]));
}

/**
 * Which side is on the second night of a back-to-back, per game: 1 the home team only, -1 the
 * visitor only, 0 both or neither. Games may come in any order.
 */
export function tiredGap(games: readonly (Fixture | Played)[]): number[] {
  const dates = new Map<string, Set<string>>();
  for (const [d, h, a] of games)
    for (const t of [h, a]) {
      if (!dates.has(t)) dates.set(t, new Set());
      dates.get(t)!.add(d);
    }
  return games.map(([d, h, a]) => {
    const before = new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10);
    return Number(dates.get(h)!.has(before)) - Number(dates.get(a)!.has(before));
  });
}

/** Standard normal CDF (Abramowitz & Stegun 7.1.26 erf, error under 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t *
    (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

export interface Strength {
  /** Points per game better than an average team, neutral floor. */
  mean: number;
  sd: number;
}

/**
 * The posterior strength after `games` games rated `rating`: prior and results weighted by their
 * precision (1 / variance). One game's margin has spread `gameSd`, so g games pin the rating to
 * gameSd / √g. `weight` is the share of the estimate that comes from the results.
 */
export function updateStrength(
  prior: Strength,
  rating: number,
  games: number,
  gameSd: number,
): Strength & { weight: number } {
  if (games <= 0) return { ...prior, weight: 0 };
  const p = 1 / prior.sd ** 2;
  const d = games / gameSd ** 2;
  return {
    mean: (prior.mean * p + rating * d) / (p + d),
    sd: 1 / Math.sqrt(p + d),
    weight: d / (p + d),
  };
}

export function winProbability(home: number, away: number, edge: number, gameSd: number): number {
  return normalCdf((home - away + edge) / gameSd);
}

/** Bounds on fitWinSd, points: a spread outside them would mean the inputs are broken. */
const WIN_SD_RANGE = [4, 30] as const;

/**
 * The spread that turns a rating gap into who wins one game: the maximum-likelihood probit fit
 * of each game's winner on its gap (home rating − away rating + home edge), P(home wins) =
 * Φ(gap / s), the normal model of Stern (1991), "On the Probability of Winning a Football Game",
 * The American Statistician 45(3). Margins have fat tails (blowouts, garbage time) that widen
 * the margin spread without changing who won, so this comes out smaller than gameSd, and using
 * gameSd here makes every favorite look less sure than it is. `homeWon[i]` pairs with
 * `gaps[i]`. The log-likelihood is concave in 1 / s, so a golden-section search finds the one
 * peak; bounded to 4-30 points (all favorites winning has no finite fit).
 */
export function fitWinSd(gaps: readonly number[], homeWon: readonly boolean[]): number {
  const logLik = (s: number) =>
    gaps.reduce((a, g, i) => {
      const p = normalCdf(g / s);
      return a + Math.log(Math.max(1e-300, homeWon[i] ? p : 1 - p));
    }, 0);
  let [lo, hi] = WIN_SD_RANGE as readonly [number, number];
  const r = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - r * (hi - lo);
  let x2 = lo + r * (hi - lo);
  let f1 = logLik(x1);
  let f2 = logLik(x2);
  while (hi - lo > 1e-6) {
    if (f1 < f2) {
      lo = x1;
      x1 = x2;
      f1 = f2;
      x2 = lo + r * (hi - lo);
      f2 = logLik(x2);
    } else {
      hi = x2;
      x2 = x1;
      f2 = f1;
      x1 = hi - r * (hi - lo);
      f1 = logLik(x1);
    }
  }
  return (lo + hi) / 2;
}

export interface SeasonTeam {
  code: string;
  conference: string;
  /** For tiebreakers: division leaders and division records. Leave out to skip them. */
  division?: string;
  wins: number;
  losses: number;
  strength: Strength;
}

export interface SeasonModel {
  /** Home edge, points. */
  edge: number;
  /**
   * Spread of one game's margin around the teams' strengths, points: how much one result says
   * about a rating (updateStrength, driftBetweenHalves).
   */
  gameSd: number;
  /**
   * Spread that decides who wins one game, points (fitWinSd), in the regular season and the
   * playoffs. Smaller than gameSd: blowouts widen margins without changing winners. Defaults
   * to gameSd.
   */
  winSd?: number;
  /**
   * How far a team's strength moves over the rest of a season (injuries, trades, rest), points:
   * added to every team's uncertainty for the games left. See driftBetweenHalves.
   */
  drift?: number;
  /**
   * Whether seeds 7-10 play the play-in (every season since 2020-21, the default). Before it,
   * seeds 7 and 8 went straight to the first round.
   */
  playIn?: boolean;
}

/** The spread that decides who wins one game: winSd where it's fitted, else gameSd. */
export const winSpread = (model: Pick<SeasonModel, "gameSd" | "winSd">) =>
  model.winSd ?? model.gameSd;

export interface ForecastTeam {
  code: string;
  conference: string;
  wins: number;
  losses: number;
  remaining: number;
  mean: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  playoff: number;
  playIn: number;
  miss: number;
  /** Share of runs finishing at each conference seed, 1 first. */
  seeds: number[];
  /** Runs ending on each final win total, 0 to banked + remaining. */
  histogram: number[];
}

export interface Forecast {
  runs: number;
  seed: number;
  teams: ForecastTeam[];
}

function quantile(hist: number[], runs: number, q: number): number {
  let seen = 0;
  for (let w = 0; w < hist.length; w++) {
    seen += hist[w]!;
    if (seen >= q * runs) return w;
  }
  return hist.length - 1;
}

/** A player out: `delta` added to the team's strength in games from `from` to before `until`. */
export interface Absence {
  code: string;
  /** The first day it counts, if not from today (a hurt player who arrives in a later trade). */
  from?: string;
  until: string;
  delta: number;
}

/** Head-to-head, division and conference wins and games, for tiebreakers. */
class Records {
  readonly n: number;
  readonly h2h: Int32Array;
  readonly confW: Int32Array;
  readonly confG: Int32Array;
  readonly divW: Int32Array;
  readonly divG: Int32Array;
  private readonly conf: string[];
  private readonly div: (string | undefined)[];
  constructor(teams: readonly SeasonTeam[]) {
    this.n = teams.length;
    this.h2h = new Int32Array(this.n * this.n);
    this.confW = new Int32Array(this.n);
    this.confG = new Int32Array(this.n);
    this.divW = new Int32Array(this.n);
    this.divG = new Int32Array(this.n);
    this.conf = teams.map((t) => t.conference);
    this.div = teams.map((t) => t.division);
  }
  add(w: number, l: number) {
    this.h2h[w * this.n + l]!++;
    if (this.conf[w] === this.conf[l]) {
      this.confW[w]!++;
      this.confG[w]!++;
      this.confG[l]!++;
    }
    if (this.div[w] !== undefined && this.div[w] === this.div[l]) {
      this.divW[w]!++;
      this.divG[w]!++;
      this.divG[l]!++;
    }
  }
  copy(from: Records) {
    this.h2h.set(from.h2h);
    this.confW.set(from.confW);
    this.confG.set(from.confG);
    this.divW.set(from.divW);
    this.divG.set(from.divG);
  }
  /** Win share in games among `group`, half when they haven't met. */
  h2hPct(i: number, group: readonly number[]) {
    let w = 0;
    let g = 0;
    for (const j of group) {
      if (j === i) continue;
      w += this.h2h[i * this.n + j]!;
      g += this.h2h[i * this.n + j]! + this.h2h[j * this.n + i]!;
    }
    return g ? w / g : 0.5;
  }
  divPct(i: number) {
    return this.divG[i] ? this.divW[i]! / this.divG[i]! : 0.5;
  }
  confPct(i: number) {
    return this.confG[i] ? this.confW[i]! / this.confG[i]! : 0.5;
  }
  sameDivision(group: readonly number[]) {
    const d = this.div[group[0]!];
    return d !== undefined && group.every((i) => this.div[i] === d);
  }
  division(i: number) {
    return this.div[i];
  }
}

/**
 * Order teams tied on wins, the NBA's way (NBA tiebreaker procedures, 2024-25). Two teams:
 * head-to-head, division leader, division record (same division only), conference record.
 * Three or more: division leader, head-to-head among all of them, division record (all in one
 * division), conference record. A step that splits the group starts the steps over for each
 * part. What the NBA checks next (records against playoff teams, point differential) isn't
 * modeled, so the rest is the run's coin.
 */
function breakTie(
  group: number[],
  rec: Records,
  leaders: ReadonlySet<number> | undefined,
  coin: readonly number[],
): number[] {
  if (group.length < 2) return group;
  const lead = (i: number) => (leaders?.has(i) ? 1 : 0);
  const h2h = (i: number) => rec.h2hPct(i, group);
  const div = rec.sameDivision(group) ? [(i: number) => rec.divPct(i)] : [];
  const conf = (i: number) => rec.confPct(i);
  const steps = group.length === 2 ? [h2h, lead, ...div, conf] : [lead, h2h, ...div, conf];
  for (const step of steps) {
    const key = new Map(group.map((i) => [i, step(i)]));
    const levels = [...new Set(key.values())].sort((a, b) => b - a);
    if (levels.length > 1)
      return levels.flatMap((v) =>
        breakTie(
          group.filter((i) => key.get(i) === v),
          rec,
          leaders,
          coin,
        ),
      );
  }
  return group.toSorted((x, y) => coin[y]! - coin[x]!);
}

/** Sort by wins, then break each tie. */
function byWins(
  group: readonly number[],
  wins: readonly number[],
  rec: Records,
  leaders: ReadonlySet<number> | undefined,
  coin: readonly number[],
): number[] {
  const levels = [...new Set(group.map((i) => wins[i]!))].sort((a, b) => b - a);
  return levels.flatMap((w) =>
    breakTie(
      group.filter((i) => wins[i] === w),
      rec,
      leaders,
      coin,
    ),
  );
}

/** Each division's leader: most wins, a tie broken without the division-leader step. */
function divisionLeaders(
  teams: readonly SeasonTeam[],
  wins: readonly number[],
  rec: Records,
  coin: readonly number[],
): Set<number> {
  const out = new Set<number>();
  const divisions = new Map<string, number[]>();
  teams.forEach((t, i) => {
    if (t.division !== undefined)
      divisions.set(t.division, [...(divisions.get(t.division) ?? []), i]);
  });
  for (const m of divisions.values()) out.add(byWins(m, wins, rec, undefined, coin)[0]!);
  return out;
}

/** A conference in seed order. */
function seedOrder(
  members: readonly number[],
  wins: readonly number[],
  rec: Records,
  leaders: ReadonlySet<number>,
  coin: readonly number[],
): number[] {
  return byWins(members, wins, rec, leaders, coin);
}

/**
 * Play the rest of the season `runs` times. `shift` moves a team's strength (a trade's effect,
 * with its own uncertainty); every run draws the same numbers with or without it, so a
 * difference between two forecasts on one seed is the shift's, not the dice's. `shiftFrom`
 * starts the shift on a date (a deal made later): games before it are played without it.
 */
export function simulateRest(
  teams: readonly SeasonTeam[],
  upcoming: readonly Fixture[],
  model: SeasonModel,
  opts: {
    runs: number;
    seed: number;
    shift?: Record<string, Strength>;
    shiftFrom?: string;
    /** Results so far, for tiebreakers: head-to-head, division and conference records. */
    played?: readonly Played[];
    /**
     * Players out: `delta` (rating points, usually negative) is added to a team's strength in
     * its games dated before `until`, the day the player is expected back.
     */
    absences?: readonly Absence[];
    /**
     * Called after each run with every team's final wins, conference place (0 = 1st) and the
     * strength it played at, in `teams` order. The arrays are reused: copy what you keep.
     */
    onRun?: (run: {
      wins: readonly number[];
      place: readonly number[];
      strength: readonly number[];
    }) => void;
  },
): Forecast {
  const rand = rng(opts.seed);
  const normal = () => {
    const u = 1 - rand();
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const idx = new Map(teams.map((t, i) => [t.code, i]));
  const from = opts.shiftFrom;
  const away = (code: string, d: string) =>
    (opts.absences ?? []).reduce(
      (a, x) => (x.code === code && d < x.until && (!x.from || d >= x.from) ? a + x.delta : a),
      0,
    );
  const games = upcoming.flatMap(([d, h, a]) => {
    const i = idx.get(h);
    const j = idx.get(a);
    return i === undefined || j === undefined
      ? []
      : [[i, j, !from || d >= from, away(h, d), away(a, d)] as const];
  });
  const remaining = teams.map(() => 0);
  for (const [i, j] of games) {
    remaining[i]!++;
    remaining[j]!++;
  }
  const top = Math.max(0, ...teams.map((t, i) => t.wins + remaining[i]!));
  const hist = teams.map(() => new Array<number>(top + 1).fill(0));
  const sums = teams.map(() => 0);
  const playoff = teams.map(() => 0);
  const playIn = teams.map(() => 0);
  const confs = [...new Set(teams.map((t) => t.conference))];
  const members = confs.map((c) => teams.flatMap((t, i) => (t.conference === c ? [i] : [])));
  const seeds = teams.map((t) =>
    new Array<number>(members[confs.indexOf(t.conference)]!.length).fill(0),
  );
  const spread = teams.map((t) => Math.sqrt(t.strength.sd ** 2 + (model.drift ?? 0) ** 2));
  const winSd = winSpread(model);
  const strength = new Array<number>(teams.length);
  const unshifted = new Array<number>(teams.length);
  const wins = new Array<number>(teams.length);
  const tiebreak = new Array<number>(teams.length);
  const place = new Array<number>(teams.length);
  const book = new Records(teams);
  for (const [, h, a, hs, as] of opts.played ?? []) {
    const i = idx.get(h);
    const j = idx.get(a);
    if (i !== undefined && j !== undefined) book.add(hs > as ? i : j, hs > as ? j : i);
  }
  const run = new Records(teams);

  for (let r = 0; r < opts.runs; r++) {
    for (let i = 0; i < teams.length; i++) {
      const t = teams[i]!;
      const z = normal();
      const z2 = normal(); // drawn for every team so shifted and unshifted runs stay aligned
      const s = opts.shift?.[t.code];
      unshifted[i] = t.strength.mean + spread[i]! * z;
      strength[i] = unshifted[i]! + (s ? s.mean + s.sd * z2 : 0);
      wins[i] = t.wins;
    }
    run.copy(book);
    for (const [i, j, shifted, di, dj] of games) {
      const s = shifted ? strength : unshifted;
      if (rand() < winProbability(s[i]! + di, s[j]! + dj, model.edge, winSd)) {
        wins[i]!++;
        run.add(i, j);
      } else {
        wins[j]!++;
        run.add(j, i);
      }
    }
    for (let i = 0; i < teams.length; i++) {
      hist[i]![wins[i]!]!++;
      sums[i]! += wins[i]!;
      tiebreak[i] = rand();
    }
    const leaders = divisionLeaders(teams, wins, run, tiebreak);
    for (const m of members) {
      seedOrder(m, wins, run, leaders, tiebreak).forEach((i, s) => {
        place[i] = s;
        seeds[i]![s]!++;
        if (s < 6) playoff[i]!++;
        else if (s < 10) playIn[i]!++;
      });
    }
    opts.onRun?.({ wins, place, strength });
  }

  return {
    runs: opts.runs,
    seed: opts.seed,
    teams: teams.map((t, i) => ({
      code: t.code,
      conference: t.conference,
      wins: t.wins,
      losses: t.losses,
      remaining: remaining[i]!,
      mean: sums[i]! / opts.runs,
      p10: quantile(hist[i]!, opts.runs, 0.1),
      p25: quantile(hist[i]!, opts.runs, 0.25),
      p50: quantile(hist[i]!, opts.runs, 0.5),
      p75: quantile(hist[i]!, opts.runs, 0.75),
      p90: quantile(hist[i]!, opts.runs, 0.9),
      playoff: playoff[i]! / opts.runs,
      playIn: playIn[i]! / opts.runs,
      miss: 1 - (playoff[i]! + playIn[i]!) / opts.runs,
      seeds: seeds[i]!.map((n) => n / opts.runs),
      histogram: hist[i]!,
    })),
  };
}

export interface RotationPlayer {
  key: string;
  /** Projected Game Score per game. */
  gs: number;
  /** How far his Game Score can miss, when it's known better than the default. */
  sd?: number;
}

/**
 * What a roster change does to a team's strength (docs/evals/season-sim-v1.md, "Trades"): the
 * change in its top-`size` projected Game Score, times `perGs` rating points per point of Game
 * Score (the fitted slope). Players in both top groups cancel out; each player who enters or
 * leaves the group brings a miss (his own `sd`, or `playerSd`), so the shift is only as sure as
 * those projections, and on the slope itself when `perGsSd` is given. `pBetter` is the chance the shift is above zero.
 */
export function rotationShift(
  before: readonly RotationPlayer[],
  after: readonly RotationPlayer[],
  opts: { perGs: number; perGsSd?: number; playerSd: number; size?: number },
): Strength & { gsBefore: number; gsAfter: number; changed: number; pBetter: number } {
  const size = opts.size ?? 8;
  const top = (ps: readonly RotationPlayer[]) => [...ps].sort((a, b) => b.gs - a.gs).slice(0, size);
  const b = top(before);
  const a = top(after);
  const total = (ps: RotationPlayer[]) => ps.reduce((sum, p) => sum + p.gs, 0);
  const inB = new Set(b.map((p) => p.key));
  const inA = new Set(a.map((p) => p.key));
  const moved = [...a.filter((p) => !inB.has(p.key)), ...b.filter((p) => !inA.has(p.key))];
  const changed = moved.length;
  const gsBefore = total(b);
  const gsAfter = total(a);
  const mean = opts.perGs * (gsAfter - gsBefore);
  const players =
    opts.perGs * Math.sqrt(moved.reduce((v, p) => v + (p.sd ?? opts.playerSd) ** 2, 0));
  const sd = Math.hypot(players, (opts.perGsSd ?? 0) * (gsAfter - gsBefore));
  const pBetter = sd > 0 ? normalCdf(mean / sd) : mean > 0 ? 1 : mean < 0 ? 0 : 0.5;
  return { mean, sd, gsBefore, gsAfter, changed, pBetter };
}

/** Top-`size` projected Game Score a roster loses with the `out` players gone. */
export function rotationLoss(
  roster: readonly RotationPlayer[],
  out: ReadonlySet<string>,
  size = 8,
): number {
  const top = (ps: readonly RotationPlayer[]) =>
    [...ps]
      .sort((a, b) => b.gs - a.gs)
      .slice(0, size)
      .reduce((sum, p) => sum + p.gs, 0);
  return top(roster) - top(roster.filter((p) => !out.has(p.key)));
}

/**
 * One team's absences as steps simulateRest can add up: on any date, the deltas of everyone
 * still out sum to the team's loss with all of them out together (rotationLoss × `perGs`), not
 * the sum of each one's loss alone, which undercounts when the next men in are thin. Each
 * step carries the player's `key`: his row is what he adds to teammates out longer.
 */
export function absenceSteps(
  code: string,
  roster: readonly RotationPlayer[],
  out: readonly { key: string; until: string }[],
  perGs: number,
  size = 8,
): (Absence & { key: string })[] {
  // Longest first: on any date, whoever is still out is a prefix of this order.
  const order = [...out].sort(
    (a, b) => b.until.localeCompare(a.until) || a.key.localeCompare(b.key),
  );
  const steps: (Absence & { key: string })[] = [];
  const gone = new Set<string>();
  let before = 0;
  for (const o of order) {
    gone.add(o.key);
    const loss = rotationLoss(roster, gone, size);
    steps.push({ code, until: o.until, delta: -perGs * (loss - before), key: o.key });
    before = loss;
  }
  return steps;
}

/**
 * What a point of missing Game Score costs on the scoreboard, fitted on real games: margin =
 * home rating − away rating + edge − cost × (home's top-8 Game Score lost − away's), each
 * season with its own ratings, by alternating least squares (ratings from srs with the cost
 * taken out, then the cost from what the ratings leave). `se` treats the ratings as known.
 */
export function fitAbsenceCost(
  seasons: readonly { played: readonly Played[]; lost: readonly number[]; edge: number }[],
  iterations = 100,
): { perGs: number; se: number; n: number } {
  let beta = 0;
  let sse = 0;
  let sdd = 0;
  let n = 0;
  let teams = 0;
  for (let it = 0; it < iterations; it++) {
    let num = 0;
    sdd = 0;
    sse = 0;
    n = 0;
    teams = 0;
    for (const s of seasons) {
      const r = srs(
        s.played,
        s.edge,
        1000,
        s.lost.map((d) => -beta * d),
      );
      teams += r.size;
      for (const [k, [, h, a, hs, as]] of s.played.entries()) {
        const d = s.lost[k]!;
        const resid = hs - as - s.edge - (r.get(h)! - r.get(a)!);
        num += d * resid;
        sdd += d * d;
        sse += (resid + beta * d) ** 2;
        n++;
      }
    }
    const next = sdd > 0 ? -num / sdd : 0;
    const done = Math.abs(next - beta) < 1e-10;
    beta = next;
    if (done) break;
  }
  const sigma = Math.sqrt(sse / Math.max(1, n - teams - 1));
  return { perGs: beta, se: sdd > 0 ? sigma / Math.sqrt(sdd) : Infinity, n };
}

/**
 * A finished season cut where the league had played `gamesPerTeam` games a team on average: the
 * results before, and the games after as fixtures and as results. For replaying the forecast.
 */
export function splitAt(
  played: readonly Played[],
  gamesPerTeam: number,
): { before: Played[]; after: Fixture[]; afterResults: Played[] } {
  const teams = new Set(played.flatMap(([, h, a]) => [h, a])).size;
  const target = (gamesPerTeam * teams) / 2;
  const sorted = [...played].sort((x, y) => x[0].localeCompare(y[0]));
  let cut = 0;
  while (cut < sorted.length) {
    const day = sorted[cut]![0];
    let end = cut;
    while (end < sorted.length && sorted[end]![0] === day) end++;
    if (end > target) break;
    cut = end;
  }
  const afterResults = sorted.slice(cut);
  return {
    before: sorted.slice(0, cut),
    after: afterResults.map(([d, h, a]) => [d, h, a] as const),
    afterResults,
  };
}

/** Ordinary least squares on any number of predictors (include a column of 1s for an intercept). */
export function fitLinear(
  X: readonly (readonly number[])[],
  y: readonly number[],
): { coef: number[]; r2: number; residSd: number; n: number } {
  const n = X.length;
  const k = X[0]!.length;
  const A = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  for (let i = 0; i < n; i++)
    for (let p = 0; p < k; p++) {
      A[p]![k]! += X[i]![p]! * y[i]!;
      for (let q = 0; q < k; q++) A[p]![q]! += X[i]![p]! * X[i]![q]!;
    }
  for (let p = 0; p < k; p++) {
    let piv = p;
    for (let r = p + 1; r < k; r++) if (Math.abs(A[r]![p]!) > Math.abs(A[piv]![p]!)) piv = r;
    [A[p], A[piv]] = [A[piv]!, A[p]!];
    for (let r = 0; r < k; r++) {
      if (r === p) continue;
      const f = A[r]![p]! / A[p]![p]!;
      for (let q = p; q <= k; q++) A[r]![q]! -= f * A[p]![q]!;
    }
  }
  const coef = A.map((row, p) => row[k]! / row[p]!);
  const fitted = X.map((row) => row.reduce((s, x, p) => s + x * coef[p]!, 0));
  const my = y.reduce((s, v) => s + v, 0) / n;
  const sse = y.reduce((s, v, i) => s + (v - fitted[i]!) ** 2, 0);
  const sst = y.reduce((s, v) => s + (v - my) ** 2, 0);
  return {
    coef,
    r2: sst === 0 ? 1 : 1 - sse / sst,
    residSd: n > k ? Math.sqrt(sse / (n - k)) : 0,
    n,
  };
}

/**
 * How much a team's true strength moves within a season: each season split where teams had
 * played `gamesPerTeam` games, ratings fitted on each side, and the variance of the change less
 * what sampling alone would give (gameSd² / games, for each side).
 */
export function driftBetweenHalves(
  seasons: readonly (readonly Played[])[],
  edge: number,
  gameSd: number,
  gamesPerTeam = 41,
): number {
  let ss = 0;
  let sampling = 0;
  let n = 0;
  for (const games of seasons) {
    const cut = splitAt(games, gamesPerTeam);
    const a = srs(cut.before, edge);
    const b = srs(cut.afterResults, edge);
    const n1 = (2 * cut.before.length) / a.size;
    const n2 = (2 * cut.afterResults.length) / b.size;
    for (const [code, r] of a) {
      const later = b.get(code);
      if (later === undefined) continue;
      ss += (later - r) ** 2;
      sampling += gameSd ** 2 * (1 / n1 + 1 / n2);
      n++;
    }
  }
  return n ? Math.sqrt(Math.max(0, (ss - sampling) / n)) : 0;
}
