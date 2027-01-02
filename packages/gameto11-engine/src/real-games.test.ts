/**
 * Real one-on-one games against the engine (docs/evals/gameto11-real-games-v0.md). Set
 * WRITE_REAL_GAMES=1 to write data/gameto11/real/results.json, which the app reads.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MODEL_VERSION, RULES } from "./params";
import { call, readGames, score, target, type Called, type RealGame } from "./real-games";

const REAL = new URL("../../../data/gameto11/real/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, REAL), "utf8");
const games = readGames(read("games.csv"));

const game = (over: Partial<RealGame>): RealGame => ({
  event: "2025",
  round: "1",
  winner: "A",
  loser: "B",
  winnerSeed: 1,
  loserSeed: 2,
  score: [11, 5],
  ...over,
});
const called = (over: Partial<Called>): Called => ({
  ...game({}),
  chance: 0.7,
  margin: 2,
  better: 1,
  ...over,
});

it("has all 52 games, each won by the player with more points", () => {
  expect(games).toHaveLength(52);
  expect(games.filter((g) => !g.score)).toHaveLength(1);
  for (const g of games) {
    if (!g.score) continue;
    expect(g.score[0]).toBeGreaterThan(g.score[1]);
    expect(g.score[0]).toBeGreaterThanOrEqual(target(g));
    // A three from one point short is the most anyone can finish with.
    expect(g.score[0]).toBeLessThanOrEqual(target(g) + 2);
  }
});

it("scores a made-up record by hand", () => {
  const s = score([called({ chance: 0.8 }), called({ chance: 0.4, winner: "C" })], 200);
  expect(s.brier).toBeCloseTo((0.04 + 0.36) / 2, 3);
  expect(s.model).toEqual({ right: 1, games: 2 });
  // 0.8 and 0.6 favorites: one or none right is everything but both, 1 - 0.48.
  expect(s.expected.orFewer).toBeCloseTo(0.52, 3);
  expect(s.favorites.map((f) => f.games)).toEqual([1, 0, 1]);
});

it("matches the committed results, and leaves the app's rules alone", () => {
  const players = JSON.parse(read("players.json"));
  const before = { ...RULES };
  const rows = games.map((g) => call(g, players));
  expect(RULES).toEqual(before);
  const result = {
    modelVersion: MODEL_VERSION,
    summary: score(rows),
    games: rows.map((r) => ({
      event: r.event,
      round: r.round,
      winner: r.winner,
      loser: r.loser,
      winnerSeed: r.winnerSeed,
      loserSeed: r.loserSeed,
      score: r.score,
      chance: Math.round(r.chance * 1000) / 1000,
      margin: Math.round(r.margin * 10) / 10,
    })),
  };
  if (process.env.WRITE_REAL_GAMES)
    writeFileSync(new URL("results.json", REAL), JSON.stringify(result) + "\n");
  expect(JSON.parse(read("results.json"))).toEqual(result);
}, 60_000);
