import { describe, expect, it } from "vitest";
import { LEAGUE_2026_27 as L } from "./league";
import { projectLeagueYears } from "./outlook";
import { applyMoves, compareScenario, payrollBySeason, type ScenarioPlayer } from "./scenario";

// docs/cba/scenarios.md SC1–SC6. Art. VII §4(a)(1)(i), §7(d)(6); Art. XII §1–2.

const M = 1_000_000;
const SEASONS = ["2026-27", "2027-28", "2028-29", "2029-30", "2030-31"] as const;
const p = (name: string, ...cells: [number, ScenarioPlayer["seasons"][number]["status"]?][]) => ({
  name,
  seasons: cells.map(([salary, status], i) => ({
    season: SEASONS[i]!,
    salary: salary * M,
    status: status ?? "guaranteed",
  })),
});
const pay = (players: ScenarioPlayer[]) => payrollBySeason(players, [...SEASONS]).map((x) => x / M);

describe("applyMoves", () => {
  it("SC1: waiving keeps guaranteed and player-option money as dead money", () => {
    const team = [p("A", [20], [22, "player"], [24, "team"])];
    const { players } = applyMoves(team, [{ kind: "waive", name: "A" }], { league: L });
    expect(pay(players)).toEqual([20, 22, 0, 0, 0]);
    expect(players[0]!.seasons.every((s) => s.status === "dead")).toBe(true);
  });

  it("SC2: waiving and stretching in the offseason spreads it over 2n + 1 seasons", () => {
    const team = [p("A", [30], [30])];
    const { players } = applyMoves(team, [{ kind: "waive", name: "A", stretch: true }], {
      league: L,
      when: "offseason",
    });
    expect(pay(players)).toEqual([12, 12, 12, 12, 12]);
  });

  it("SC2: a stretch that isn't allowed counts as a plain waive", () => {
    // Final season, waived during the season: S3 says no stretch.
    const { players, notes } = applyMoves(
      [p("A", [20])],
      [{ kind: "waive", name: "A", stretch: true }],
      { league: L, when: "season" },
    );
    expect(pay(players)).toEqual([20, 0, 0, 0, 0]);
    expect(notes.join(" ")).toMatch(/can't be stretched|stretched only/i);
  });

  it("SC3: a trade swaps contracts season by season", () => {
    const team = [p("Out", [30], [30]), p("Stay", [10], [10], [10])];
    const { players } = applyMoves(
      team,
      [{ kind: "trade", out: ["Out"], in: [p("In", [25], [25], [25])] }],
      { league: L },
    );
    expect(pay(players)).toEqual([35, 35, 35, 0, 0]);
  });

  it("SC4: signing adds a contract with raises on the first-year salary", () => {
    const { players } = applyMoves(
      [],
      [{ kind: "sign", name: "New", salary: 10 * M, seasons: 3, raise: 0.05, from: "2026-27" }],
      { league: L },
    );
    expect(pay(players)).toEqual([10, 10.5, 11, 0, 0]);
  });

  it("SC5: declining an option drops that season and the rest", () => {
    const team = [p("A", [10], [11, "team"], [12])];
    const { players } = applyMoves(team, [{ kind: "decline", name: "A", season: "2027-28" }], {
      league: L,
    });
    expect(pay(players)).toEqual([10, 0, 0, 0, 0]);
  });

  it("notes a move it couldn't apply instead of failing", () => {
    const { notes } = applyMoves([], [{ kind: "waive", name: "Nobody" }], { league: L });
    expect(notes[0]).toMatch(/Nobody/);
  });
});

describe("compareScenario (SC6)", () => {
  it("shows each season before and after, against that season's lines", () => {
    const years = projectLeagueYears(L, 0.05, 1);
    const team = [p("Core", [195], [195]), p("Dump", [15], [15])];
    const rows = compareScenario(team, [{ kind: "trade", out: ["Dump"], in: [] }], years, {
      league: L,
    });
    expect(rows[0]).toMatchObject({
      season: "2026-27",
      before: 210 * M,
      after: 195 * M,
      change: -15 * M,
    });
    expect(rows[0]!.beforeOutlook.position.overTax).toBeGreaterThan(0);
    expect(rows[0]!.afterOutlook.position.overTax).toBe(0);
    expect(rows).toHaveLength(2);
  });
});
