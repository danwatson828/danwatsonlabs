import { describe, expect, it } from "vitest";
import { rosterStrength, type Projection } from "./index";

const proj = (id: number, team: string, mpg: number, gameScore: number): Projection => ({
  id,
  name: `P${id}`,
  position: "",
  team,
  season: 2026,
  mpg,
  games: 70,
  perGame: {} as Projection["perGame"],
  gameScore,
  seasonsUsed: [2025],
});

describe("rosterStrength", () => {
  it("sums the top N players by minutes, not by Game Score", () => {
    const [a] = rosterStrength(
      [proj(1, "A", 34, 20), proj(2, "A", 30, 10), proj(3, "A", 5, 30)],
      2,
    );
    expect(a!.strength).toBe(30);
    expect(a!.players.map((p) => p.id)).toEqual([1, 2]);
  });

  it("ranks teams by strength and skips players with no team", () => {
    const r = rosterStrength([proj(1, "A", 30, 5), proj(2, "B", 30, 9), proj(3, "", 30, 99)]);
    expect(r.map((t) => t.team)).toEqual(["B", "A"]);
  });
});
