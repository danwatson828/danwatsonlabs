import "server-only";
import { sameName } from "@dwl/player-model";
import { rotationLoss, type Played, type RotationPlayer } from "@dwl/player-model/season";
import contracts from "../../../data/nba/contracts.json";
import missedData from "../../../data/nba/games_missed.json";
import playedData from "../../../data/nba/season_played.json";

/**
 * Who sat each game (docs/evals/season-sim-v1.md, "Injuries"). Past seasons: the games each
 * rotation player missed (pipelines/nba/games_missed_export.py). This season: the games each
 * player played (pipelines/nba/espn_feed.py), so anyone on today's books who didn't play a game,
 * hurt, resting or not yet on the team, sat it. Either way, a game's cost to a team is the drop
 * in its top-8 projected Game Score with them gone (rotationLoss).
 */

/** "3-5,9" → {3, 4, 5, 9}. */
export function parseRuns(runs: string): Set<number> {
  const out = new Set<number>();
  for (const part of runs.split(",").filter(Boolean)) {
    const [a, b] = part.split("-").map(Number);
    for (let n = a!; n <= (b ?? a!); n++) out.add(n);
  }
  return out;
}

/** One team's side of one game: its game number and the roster players who sat it. */
export interface Side {
  n: number;
  sat: Set<string>;
  lost: number;
}
export interface GameAbsences {
  home: Side;
  away: Side;
}

/**
 * Each game of a list, in date order, with each side's game number, who sat and what it cost.
 * `sat` says whether a team's player (by roster key) sat its game number `n`.
 */
function sides(
  games: readonly (readonly [string, string, string, ...unknown[]])[],
  rosters: ReadonlyMap<string, readonly RotationPlayer[]>,
  sat: (team: string, key: string, n: number) => boolean,
): GameAbsences[] {
  for (let i = 1; i < games.length; i++)
    if (games[i]![0] < games[i - 1]![0]) throw new Error("games must be in date order");
  const count = new Map<string, number>();
  const side = (team: string): Side => {
    const n = (count.get(team) ?? 0) + 1;
    count.set(team, n);
    const roster = rosters.get(team) ?? [];
    const out = new Set(roster.filter((p) => sat(team, p.key, n)).map((p) => p.key));
    return { n, sat: out, lost: rotationLoss(roster, out) };
  };
  return games.map(([, h, a]) => ({ home: side(h), away: side(a) }));
}

/** Game numbers only line up if both files count the same games for every team. */
function sameCounts(games: readonly Played[], counts: Record<string, number>, file: string) {
  const counted = new Map<string, number>();
  for (const [, h, a] of games) for (const t of [h, a]) counted.set(t, (counted.get(t) ?? 0) + 1);
  for (const [t, n] of counted)
    if (counts[t] !== n) throw new Error(`${file}: ${t} has ${counts[t]} games, the results ${n}`);
}

const MISSED = missedData.missed as Record<string, Record<string, Record<string, string>>>;
const COUNTS = missedData.games as Record<string, Record<string, number>>;
export const MISSED_SEASONS = Object.keys(MISSED).map(Number);
const missedSets = new Map<string, Set<number>>();
const missedOf = (season: number, team: string, key: string) => {
  const k = `${season}:${team}:${key}`;
  let s = missedSets.get(k);
  if (!s) {
    s = parseRuns(MISSED[String(season)]?.[team]?.[key] ?? "");
    missedSets.set(k, s);
  }
  return s;
};

/** A past season's games (games.json order) with who sat, against that season's rosters. */
export function pastAbsences(
  season: number,
  games: readonly Played[],
  rosters: ReadonlyMap<string, readonly RotationPlayer[]>,
): GameAbsences[] {
  const out = sides(games, rosters, (team, key, n) => missedOf(season, team, key).has(n));
  sameCounts(games, COUNTS[String(season)] ?? {}, `games_missed.json ${season}`);
  return out;
}

// ---------- This season ----------

const PLAYED = playedData.played as Record<string, Record<string, string>>;
export const PLAYED_SOURCE = { asOf: playedData.asOf, season: playedData.season };
const playedSets = new Map<string, Set<number>>();
const playedOf = (team: string, espnId: string) => {
  const k = `${team}:${espnId}`;
  let s = playedSets.get(k);
  if (!s) {
    s = parseRuns(PLAYED[team]?.[espnId] ?? "");
    playedSets.set(k, s);
  }
  return s;
};

/** ESPN id of a player on a team's books, from the contracts data, by name. */
export function espnIdOf(team: string, name: string): string | undefined {
  const roster = contracts.teams.find((t) => t.team === team)?.players ?? [];
  const like = roster.filter((p) => sameName(p.name, name));
  return like.length === 1 ? (like[0]!.espnId ?? undefined) : undefined;
}

/** A player on today's books, by card key, with his projected Game Score. */
export interface BookPlayer extends RotationPlayer {
  name: string;
}

/** Card key → ESPN id, for everyone on today's books whose name the contracts data knows. */
export function bookIds(books: ReadonlyMap<string, readonly BookPlayer[]>): Map<string, string> {
  const ids = new Map<string, string>();
  for (const [team, ps] of books)
    for (const p of ps) {
      const id = espnIdOf(team, p.name);
      if (id) ids.set(p.key, id);
    }
  return ids;
}

/**
 * This season's games with who sat, against today's books: a player on them sat every game of
 * his team's he didn't play, hurt, resting or not yet on the team. A player whose ESPN id isn't
 * known is taken to have played every game.
 */
export function currentAbsences(
  games: readonly Played[],
  books: ReadonlyMap<string, readonly BookPlayer[]>,
): GameAbsences[] {
  sameCounts(games, playedData.games as Record<string, number>, "season_played.json");
  const ids = bookIds(books);
  return sides(games, books, (team, key, n) => {
    const id = ids.get(key);
    return id !== undefined && !playedOf(team, id).has(n);
  });
}

/**
 * Who is out on the morning of each team's next game after the first `index` games: whoever sat
 * its last game before (or, for a team yet to play, its first game), and when each is back: the
 * date of the first later game he played, else `fallback(team, key)`, else not counted.
 */
export function outsBefore(
  games: readonly Played[],
  absences: readonly GameAbsences[],
  index: number,
  fallback: (team: string, key: string) => string | undefined,
): Map<string, { key: string; until: string }[]> {
  const sideOf = (i: number, team: string) => {
    const [, h, a] = games[i]!;
    return h === team ? absences[i]!.home : a === team ? absences[i]!.away : undefined;
  };
  const lastSide = new Map<string, { side: Side; from: number }>();
  for (let i = 0; i < games.length; i++) {
    const [, h, a] = games[i]!;
    for (const [team, side] of [
      [h, absences[i]!.home],
      [a, absences[i]!.away],
    ] as const)
      if (i < index || !lastSide.has(team)) lastSide.set(team, { side, from: Math.max(index, i) });
  }
  const out = new Map<string, { key: string; until: string }[]>();
  for (const [team, { side, from }] of lastSide) {
    const list: { key: string; until: string }[] = [];
    for (const key of side.sat) {
      let until: string | undefined;
      for (let i = from; i < games.length && !until; i++) {
        const s = sideOf(i, team);
        if (s && !s.sat.has(key)) until = games[i]![0];
      }
      until ??= fallback(team, key);
      if (until) list.push({ key, until });
    }
    if (list.length) out.set(team, list);
  }
  return out;
}
