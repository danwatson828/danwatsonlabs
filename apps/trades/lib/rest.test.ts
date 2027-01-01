import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { BACK_TO_BACKS, GAMES_THAT_MATTER, REST_CHECK, REST_COST } from "@/lib/season";

it("counting back-to-backs makes single-game calls better on seasons it hadn't seen", () => {
  for (const at of new Set(REST_CHECK.rows.map((r) => r.at))) {
    const rows = REST_CHECK.rows.filter((r) => r.at === at);
    const total = (k: number) => rows.reduce((a, r) => a + r.n * r.logLoss[k]!, 0);
    expect(total(1), `${at} games in`).toBeLessThan(total(0));
    expect(total(3), `${at} games in, who sat known`).toBeLessThan(total(2));
  }
});

it("costs a tired team between one and four points", () => {
  expect(REST_COST.perGs).toBeGreaterThan(1);
  expect(REST_COST.perGs).toBeLessThan(4);
});

it("covers every team, and only flags a team that's playing", () => {
  expect(BACK_TO_BACKS.size).toBe(30);
  for (const g of GAMES_THAT_MATTER) if (g.tired) expect([g.home, g.away]).toContain(g.tired);
});
