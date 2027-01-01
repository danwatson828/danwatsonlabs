import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { FREE_AGENTS, NEXT_CAP, NEXT_SEASON, OPTIONS, ROOM } from "@/lib/free-agents";

describe("next summer's free agents", () => {
  it("are players with no salary on the books next season, best first", () => {
    expect(FREE_AGENTS.length).toBeGreaterThan(50);
    for (const f of FREE_AGENTS)
      expect(
        f.card.years.some((y) => y.season === NEXT_SEASON),
        f.card.name,
      ).toBe(false);
    const w = FREE_AGENTS.flatMap((f) => f.worth ?? []);
    expect(w).toEqual(w.toSorted((a, b) => b - a));
  });

  it("don't include anyone who has an option", () => {
    const free = new Set(FREE_AGENTS.map((f) => f.card.key));
    expect(OPTIONS.filter((o) => free.has(o.card.key))).toEqual([]);
  });
});

it("room is the cap minus what's committed, and turning down options only adds to it", () => {
  expect(ROOM).toHaveLength(30);
  for (const r of ROOM) {
    expect(r.room + r.committed).toBe(NEXT_CAP);
    expect(r.most).toBeGreaterThanOrEqual(r.room);
  }
});
