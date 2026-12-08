/**
 * The postseason, played out after each simulated regular season: the play-in, four rounds of
 * best-of-seven, and a champion. Each run uses the strengths that run's regular season was
 * played at, so a team that got lucky in the draw is good in April too.
 *
 * Format (NBA Operations, Play-In Tournament, 2021, permanent from 2023; 2-2-1-1-1 series in
 * every round since the 2014 Finals):
 * - Play-in, per conference: 7 hosts 8, and the winner is the 7 seed. 9 hosts 10, and the loser
 *   is out. The loser of 7-8 hosts the winner of 9-10, and that winner is the 8 seed. Seasons
 *   before 2020-21 had none (SeasonModel.playIn false): the top eight went straight in.
 * - Round 1: 1 v 8, 4 v 5, 3 v 6, 2 v 7. Then the 1/8 winner meets the 4/5 winner, and 2/7
 *   meets 3/6. The better seed has home court in its conference, the better record in the
 *   Finals (ties at random).
 *
 * Games use the same chance as the regular season (winProbability). Playoff rotations shorten
 * and stars play more minutes, which this doesn't model.
 */

import { rng } from "./sim";
import {
  simulateRest,
  winProbability,
  winSpread,
  type Absence,
  type Fixture,
  type Forecast,
  type Played,
  type SeasonModel,
  type SeasonTeam,
} from "./season";

/**
 * Chance the team with home court wins a best-of-seven played 2-2-1-1-1: games 1, 2, 5 and 7 at
 * home. `home` and `away` are its chances of winning one game at home and on the road.
 */
export function bestOfSeven(home: number, away: number): number {
  const atHome = [true, true, false, false, true, false, true];
  const memo = new Map<number, number>();
  const go = (won: number, lost: number): number => {
    if (won === 4) return 1;
    if (lost === 4) return 0;
    const key = won * 5 + lost;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const p = atHome[won + lost] ? home : away;
    const v = p * go(won + 1, lost) + (1 - p) * go(won, lost + 1);
    memo.set(key, v);
    return v;
  };
  return go(0, 0);
}

export interface SeasonRun {
  /** Final wins, in `teams` order. */
  wins: readonly number[];
  /** Place in its conference, 0 = 1st. */
  place: readonly number[];
  /** The strength each team played this run at, points a game against an average team. */
  strength: readonly number[];
}

/**
 * One postseason. Returns how far each team got, in `teams` order: 0 out (including play-in
 * losers), 1 the first round, 2 the second round, 3 the conference finals, 4 the Finals,
 * 5 champion.
 */
export function playPostseason(
  teams: readonly Pick<SeasonTeam, "conference">[],
  run: SeasonRun,
  model: SeasonModel,
  rand: () => number,
): number[] {
  const reached = teams.map(() => 0);
  const s = run.strength;
  const sd = winSpread(model);
  const game = (home: number, away: number) =>
    rand() < winProbability(s[home]!, s[away]!, model.edge, sd) ? home : away;
  // a has home court.
  const series = (a: number, b: number) => {
    const home = winProbability(s[a]!, s[b]!, model.edge, sd);
    const away = 1 - winProbability(s[b]!, s[a]!, model.edge, sd);
    return rand() < bestOfSeven(home, away) ? a : b;
  };

  const champions: number[] = [];
  for (const conference of new Set(teams.map((t) => t.conference))) {
    const bySeed = teams
      .flatMap((t, i) => (t.conference === conference ? [i] : []))
      .sort((x, y) => run.place[x]! - run.place[y]!);
    const playIn = model.playIn ?? true;
    if (bySeed.length < (playIn ? 10 : 8)) continue;
    const seed = (n: number) => bySeed[n - 1]!;

    let seventh = seed(7);
    let eighth = seed(8);
    if (playIn) {
      seventh = game(seed(7), seed(8));
      const loser78 = seventh === seed(7) ? seed(8) : seed(7);
      eighth = game(loser78, game(seed(9), seed(10)));
    }

    // Teams in bracket order, each with its seed for home court.
    let alive: [number, number][] = [
      [seed(1), 1],
      [eighth, 8],
      [seed(4), 4],
      [seed(5), 5],
      [seed(3), 3],
      [seed(6), 6],
      [seed(2), 2],
      [seventh, 7],
    ];
    for (const [i] of alive) reached[i] = 1;
    while (alive.length > 1) {
      const next: [number, number][] = [];
      for (let k = 0; k < alive.length; k += 2) {
        const a = alive[k]!;
        const b = alive[k + 1]!;
        const [hi, lo] = a[1] < b[1] ? [a, b] : [b, a];
        const w = series(hi[0], lo[0]) === hi[0] ? hi : lo;
        reached[w[0]] = reached[w[0]]! + 1;
        next.push(w);
      }
      alive = next;
    }
    champions.push(alive[0]![0]);
  }

  if (champions.length === 2) {
    const [a, b] = champions as [number, number];
    const aHome = run.wins[a]! > run.wins[b]! || (run.wins[a]! === run.wins[b]! && rand() < 0.5);
    const [hi, lo] = aHome ? [a, b] : [b, a];
    const w = series(hi, lo);
    reached[w] = reached[w]! + 1;
  }
  return reached;
}

export interface PostseasonTeam {
  code: string;
  conference: string;
  /** Share of runs reaching each stage: the first round (after the play-in), the second round,
   * the conference finals, the Finals, and winning the title. */
  playoffs: number;
  round2: number;
  confFinals: number;
  finals: number;
  title: number;
}

/**
 * The rest of the regular season (exactly simulateRest's forecast, same seed) and a postseason
 * after each run. The postseason draws from its own stream, so adding it changes no
 * regular-season number.
 */
export function simulateSeason(
  teams: readonly SeasonTeam[],
  upcoming: readonly Fixture[],
  model: SeasonModel,
  opts: { runs: number; seed: number; played?: readonly Played[]; absences?: readonly Absence[] },
): { forecast: Forecast; postseason: PostseasonTeam[] } {
  const rand = rng(opts.seed ^ 0x9e3779b9);
  const counts = teams.map(() => [0, 0, 0, 0, 0, 0]);
  const forecast = simulateRest(teams, upcoming, model, {
    ...opts,
    onRun: (run) => {
      playPostseason(teams, run, model, rand).forEach((r, i) => {
        for (let k = 1; k <= r; k++) counts[i]![k]!++;
      });
    },
  });
  const share = (i: number, k: number) => counts[i]![k]! / opts.runs;
  return {
    forecast,
    postseason: teams.map((t, i) => ({
      code: t.code,
      conference: t.conference,
      playoffs: share(i, 1),
      round2: share(i, 2),
      confFinals: share(i, 3),
      finals: share(i, 4),
      title: share(i, 5),
    })),
  };
}

export type Stage = "playoffs" | "round2" | "confFinals" | "finals" | "title";

/** The five stages, each with the round a team must reach to count (see playPostseason). */
export const STAGES: { stage: Stage; label: string; reached: number }[] = [
  { stage: "playoffs", label: "Make the playoffs", reached: 1 },
  { stage: "round2", label: "Reach round 2", reached: 2 },
  { stage: "confFinals", label: "Reach the conference finals", reached: 3 },
  { stage: "finals", label: "Reach the Finals", reached: 4 },
  { stage: "title", label: "Win the title", reached: 5 },
];

/**
 * How good postseason odds were, stage by stage, against how far each team got: the Brier
 * score (mean squared gap between odds and outcome, Brier 1950), the score of giving every team
 * the same odds (the stage's actual rate), and skill = 1 − Brier / that.
 */
export function scorePostseason(
  rows: readonly { odds: Record<Stage, number>; reached: number }[],
): { stage: Stage; label: string; n: number; brier: number; base: number; skill: number }[] {
  const n = rows.length;
  return STAGES.map(({ stage, label, reached }) => {
    const hit = rows.map((r) => (r.reached >= reached ? 1 : 0));
    const rate = hit.reduce((a: number, h) => a + h, 0) / n;
    const brier = rows.reduce((a, r, i) => a + (r.odds[stage] - hit[i]!) ** 2, 0) / n;
    const base = hit.reduce((a: number, h) => a + (rate - h) ** 2, 0) / n;
    return { stage, label, n, brier, base, skill: base > 0 ? 1 - brier / base : 0 };
  });
}

export interface Series {
  /** The better seed (home court) and its seed. */
  hi: string;
  hiSeed: number;
  lo: string;
  loSeed: number;
  /** Chance the better seed wins, at today's strengths. */
  p: number;
  winner: string;
}

/**
 * The chalk bracket: seeds by projected wins in each conference (the play-in's likeliest
 * winners as 7 and 8), and the favorite through every series, with each series' odds at the
 * teams' strengths today. A picture of the likeliest path, not a forecast: simulateSeason
 * gives the odds.
 */
export function chalkBracket(
  teams: readonly { code: string; conference: string; wins: number; strength: number }[],
  model: SeasonModel,
): {
  conferences: { conference: string; rounds: Series[][] }[];
  finals: Series;
  champion: string;
} {
  const strength = new Map(teams.map((t) => [t.code, t.strength]));
  const wins = new Map(teams.map((t) => [t.code, t.wins]));
  const series = (a: [string, number], b: [string, number], aHome: boolean): Series => {
    const [hi, lo] = aHome ? [a, b] : [b, a];
    const sh = strength.get(hi[0])!;
    const sl = strength.get(lo[0])!;
    const p = bestOfSeven(
      winProbability(sh, sl, model.edge, winSpread(model)),
      1 - winProbability(sl, sh, model.edge, winSpread(model)),
    );
    return {
      hi: hi[0],
      hiSeed: hi[1],
      lo: lo[0],
      loSeed: lo[1],
      p,
      winner: p >= 0.5 ? hi[0] : lo[0],
    };
  };

  const conferences = [...new Set(teams.map((t) => t.conference))].map((conference) => {
    const seeds = teams
      .filter((t) => t.conference === conference)
      .toSorted((a, b) => b.wins - a.wins || b.strength - a.strength)
      .slice(0, 8)
      .map((t, i) => [t.code, i + 1] as [string, number]);
    let alive = [0, 7, 3, 4, 2, 5, 1, 6].map((i) => seeds[i]!);
    const rounds: Series[][] = [];
    while (alive.length > 1) {
      const round: Series[] = [];
      for (let k = 0; k < alive.length; k += 2)
        round.push(series(alive[k]!, alive[k + 1]!, alive[k]![1] < alive[k + 1]![1]));
      rounds.push(round);
      alive = round.map((s) => (s.winner === s.hi ? [s.hi, s.hiSeed] : [s.lo, s.loSeed]));
    }
    return { conference, rounds };
  });

  const [a, b] = conferences.map((c) => {
    const last = c.rounds.at(-1)![0]!;
    return [last.winner, last.winner === last.hi ? last.hiSeed : last.loSeed] as [string, number];
  }) as [[string, number], [string, number]];
  const finals = series(a, b, wins.get(a[0])! >= wins.get(b[0])!);
  return { conferences, finals, champion: finals.winner };
}

export interface StageOdds {
  top6: number;
  postseason: number;
  title: number;
}

/**
 * What one game is worth: the season played out twice from today, once with each result banked,
 * on the same random draws, so the difference is the game's and not the dice's. `swing` is each
 * team's odds if it wins minus its odds if it loses. `moved` is how much the result moves the
 * whole league: half the sum, over every team, of the gap between the two outcomes. It counts the
 * rivals too (a 6-7 game also moves the 5 and 8 seeds), so it ranks games better than the two
 * teams' swings alone.
 */
export function gameSwing(
  teams: readonly SeasonTeam[],
  upcoming: readonly Fixture[],
  model: SeasonModel,
  index: number,
  opts: Parameters<typeof simulateSeason>[3],
) {
  const [date, home, away] = upcoming[index]!;
  const rest = upcoming.filter((_, i) => i !== index);
  const bank = (winner: string, loser: string) =>
    teams.map((t) =>
      t.code === winner
        ? { ...t, wins: t.wins + 1 }
        : t.code === loser
          ? { ...t, losses: t.losses + 1 }
          : t,
    );
  // The banked game counts in head-to-head and division records too.
  const result = (winner: string, loser: string) => ({
    ...opts,
    played: [...(opts.played ?? []), [date, winner, loser, 1, 0] as const],
  });
  const ifHomeWins = simulateSeason(bank(home, away), rest, model, result(home, away));
  const ifAwayWins = simulateSeason(bank(away, home), rest, model, result(away, home));
  const odds = (run: typeof ifHomeWins, code: string): StageOdds => {
    const f = run.forecast.teams.find((t) => t.code === code)!;
    const p = run.postseason.find((t) => t.code === code)!;
    return { top6: f.playoff, postseason: f.playoff + f.playIn, title: p.title };
  };
  const diff = (w: StageOdds, l: StageOdds): StageOdds => ({
    top6: w.top6 - l.top6,
    postseason: w.postseason - l.postseason,
    title: w.title - l.title,
  });
  const moved: StageOdds = { top6: 0, postseason: 0, title: 0 };
  for (const t of teams) {
    const w = odds(ifHomeWins, t.code);
    const l = odds(ifAwayWins, t.code);
    moved.top6 += Math.abs(w.top6 - l.top6) / 2;
    moved.postseason += Math.abs(w.postseason - l.postseason) / 2;
    moved.title += Math.abs(w.title - l.title) / 2;
  }
  return {
    home,
    away,
    ifHomeWins,
    ifAwayWins,
    moved,
    swing: {
      home: diff(odds(ifHomeWins, home), odds(ifAwayWins, home)),
      away: diff(odds(ifAwayWins, away), odds(ifHomeWins, away)),
    },
  };
}
