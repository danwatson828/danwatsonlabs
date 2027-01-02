import { expect, it } from "vitest";
import { TEAMS } from "@/lib/league";
import { repeaterNow, taxHistoryOf } from "@/lib/tax-history";
import { teamView } from "@/lib/team-view";

it("finds the seven repeaters the source names for 2026-27", () => {
  expect(
    TEAMS.map((t) => t.code)
      .filter(repeaterNow)
      .sort(),
  ).toEqual(["BOS", "DEN", "GSW", "LAC", "LAL", "MIL", "PHX"]);
});

it("uses codes the league has: 9, 8, 10 and 7 taxpayers", () => {
  const counts = (["2022-23", "2023-24", "2024-25", "2025-26"] as const).map(
    (s) => TEAMS.filter((t) => taxHistoryOf(t.code)[s]).length,
  );
  expect(counts).toEqual([9, 8, 10, 7]);
});

it("every team's page charges the rate its history calls for", () => {
  for (const t of TEAMS) expect(teamView(t.code)!.outlook[0]!.repeater).toBe(repeaterNow(t.code));
});
