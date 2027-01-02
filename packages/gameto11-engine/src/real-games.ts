/**
 * The engine against one-on-one games people really played: Unrivaled's 2025 and 2026
 * tournaments. Rules set before scoring: docs/evals/gameto11-real-games-v0.md
 */
import { rng } from "@dwl/player-model/sim";
import { fromExport, type ExportedProfile } from "./exported";
import { RULES } from "./params";
import { hashString } from "./random";
import { winProbability } from "./winprob";

export interface RealGame {
  event: string;
  round: string;
  winner: string;
  loser: string;
  winnerSeed: number;
  loserSeed: number;
  /** Null where no report gives it. */
  score: [number, number] | null;
}

/** Twos and threes, first to the target, make-it-take-it. */
export const TOURNAMENT = { inside: 2, outside: 3, winBy: 1 } as const;
const FINAL: Record<string, number> = { "2025": 8, "2026": 7 };
export const target = (g: Pick<RealGame, "event" | "round">) =>
  g.round.startsWith("Final") ? FINAL[g.event]! : 11;

export function readGames(csv: string): RealGame[] {
  const [, ...lines] = csv.trim().split("\n");
  return lines.map((line) => {
    const [event, round, winner, ws, wp, loser, ls, lp] = line.split(",") as string[];
    return {
      event: event!,
      round: round!,
      winner: winner!,
      loser: loser!,
      winnerSeed: Number(ws),
      loserSeed: Number(ls),
      score: wp && lp ? [Number(wp), Number(lp)] : null,
    };
  });
}

/** Runs something under the tournament's rules, then puts the app's rules back. */
function withRules<T>(to: number, run: () => T): T {
  const was = { ...RULES };
  Object.assign(RULES, TOURNAMENT, { to, cap: to });
  try {
    return run();
  } finally {
    Object.assign(RULES, was);
  }
}

export interface Called extends RealGame {
  /** The chance the engine gave the player who won. */
  chance: number;
  /** The predicted margin for the player who won. */
  margin: number;
  /** Game Score per 36, winner minus loser, in standard deviations. */
  better: number;
}

export function call(
  game: RealGame,
  players: Record<string, Record<string, ExportedProfile & { gameScoreZ: number }>>,
  games = 10_000,
): Called {
  const a = players[game.event]![game.winner]!;
  const b = players[game.event]![game.loser]!;
  // One seed a pair, so the same two players get the same chance whoever won.
  const seed = hashString([game.event, ...[a.slug, b.slug].sort()].join("|"));
  const r = withRules(target(game), () =>
    winProbability(fromExport(a, "career"), fromExport(b, "career"), { games, seed }),
  );
  return {
    ...game,
    chance: r.pA,
    margin: r.avgScore[0] - r.avgScore[1],
    better: a.gameScoreZ - b.gameScoreZ,
  };
}

const mean = (x: readonly number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** The share of games where the higher value won. Ties are left out. */
function picks(edges: readonly number[]) {
  const live = edges.filter((e) => e !== 0);
  return { right: live.filter((e) => e > 0).length, games: live.length };
}

/** The chance of `k` or fewer hits, with a different chance each time. */
function atMost(chances: readonly number[], k: number): number {
  let at = [1];
  for (const p of chances) at = [...at, 0].map((x, i) => x * (1 - p) + (at[i - 1] ?? 0) * p);
  return at.slice(0, k + 1).reduce((a, b) => a + b, 0);
}

export function score(called: readonly Called[], resamples = 4000) {
  const gains = called.map((c) => 0.25 - (1 - c.chance) ** 2);
  // The best-of-three finals are one matchup, so they're drawn together.
  const pairs = new Map<string, number[]>();
  called.forEach((c, i) => {
    const key = [c.event, ...[c.winner, c.loser].sort()].join("|");
    pairs.set(key, [...(pairs.get(key) ?? []), i]);
  });
  const groups = [...pairs.values()];
  const next = rng(2026);
  const drawn = Array.from({ length: resamples }, () =>
    mean(groups.flatMap(() => groups[Math.floor(next() * groups.length)]!.map((i) => gains[i]!))),
  ).sort((a, b) => a - b);
  const favorites = called.map((c) => ({
    said: Math.max(c.chance, 1 - c.chance),
    won: c.chance > 0.5 ? 1 : 0,
  }));
  const scored = called.filter((c) => c.score);
  return {
    games: called.length,
    matchups: groups.length,
    brier: r3(0.25 - mean(gains)),
    gain: r3(mean(gains)),
    low: r3(drawn[Math.floor(0.05 * resamples)]!),
    high: r3(drawn[Math.floor(0.95 * resamples)]!),
    /** What it would gain, and get right, if its chances were exactly true. */
    expected: {
      gain: r3(mean(called.map((c) => (c.chance - 0.5) ** 2))),
      right: Math.round(favorites.reduce((n, f) => n + f.said, 0)),
      /** And how often it would still get no more right than it did. */
      orFewer: r3(
        atMost(
          favorites.map((f) => f.said),
          favorites.reduce((n, f) => n + f.won, 0),
        ),
      ),
    },
    model: picks(called.map((c) => c.chance - 0.5)),
    seed: picks(called.map((c) => c.loserSeed - c.winnerSeed)),
    season: picks(called.map((c) => c.better)),
    favorites: [
      { from: 0.5, to: 0.65 },
      { from: 0.65, to: 0.8 },
      { from: 0.8, to: 1.01 },
    ].map(({ from, to }) => {
      const own = favorites.filter((f) => f.said >= from && f.said < to);
      return {
        from,
        games: own.length,
        said: own.length ? r3(mean(own.map((f) => f.said))) : null,
        won: own.reduce((n, f) => n + f.won, 0),
      };
    }),
    realMargin: r3(mean(scored.map((c) => c.score![0] - c.score![1]))),
  };
}
