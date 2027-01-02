import { describe, expect, it } from "vitest";
import {
  LEAGUE_2026_27 as L,
  minimumSalary,
  projectLeagueYears,
  rookieCapHold,
  rookieContract,
  signingOptions,
  summerAfter,
  summerPlan,
  type SummerPlan,
} from "./index";

// A team's summer, added up in the order it happens. Docs: docs/cba/summer.md.
// Team Salary: Art. VII §4(a), holds §4(d), first-round picks §4(e), empty spots §4(f).
// Apron Team Salary leaves holds, unsigned picks and empty spots out: §2(e)(1).

const AVG = 14_000_000;
const men = (n: number, salary: number) =>
  Array.from({ length: n }, (_, i) => ({ name: `P${i}`, salary }));
const plan = (p: Partial<SummerPlan>): SummerPlan => ({
  contracts: [],
  dead: 0,
  own: [],
  picks: [],
  signings: [],
  averageSalary: AVG,
  ...p,
});
const bird = { bird: "full", yearsOfService: 8 } as const;

describe("before anyone signs", () => {
  it("adds a rookie minimum for every spot under 12 (§4(f)(1))", () => {
    const r = summerPlan(plan({ contracts: men(8, 10_000_000) }), L);
    expect(r.emptySpots).toBe(4);
    expect(r.opening).toBe(80_000_000 + 4 * minimumSalary(0, L));
    expect(r.room).toBe(L.salaryCap - r.opening);
  });

  it("counts held free agents and unsigned first-rounders toward the 12 (§4(f)(2))", () => {
    const own = [{ name: "FA", ...bird, priorSalary: 20_000_000, plan: "hold" as const }];
    const r = summerPlan(plan({ contracts: men(8, 10_000_000), own, picks: [5] }), L);
    expect(r.emptySpots).toBe(2);
    expect(r.holds).toEqual([{ name: "FA", amount: 30_000_000 }]); // 150% of last salary
    expect(r.opening).toBe(80_000_000 + 30_000_000 + rookieCapHold(5, L) + 2 * minimumSalary(0, L));
  });

  it("a renounced free agent counts nothing, and his spot is empty (§4(g))", () => {
    const own = [{ name: "FA", ...bird, priorSalary: 20_000_000, plan: "release" as const }];
    const r = summerPlan(plan({ contracts: men(8, 10_000_000), own }), L);
    expect(r.holds).toEqual([]);
    expect(r.emptySpots).toBe(4);
  });

  it("holds a minimum player at no more than the two-year minimum (§4(d)(4))", () => {
    const own = [
      { name: "Vet", bird: "none", yearsOfService: 9, priorSalary: 2_500_000, plan: "hold" },
    ] as SummerPlan["own"];
    const r = summerPlan(plan({ contracts: men(12, 15_000_000), own }), L);
    expect(r.holds[0]!.amount).toBe(minimumSalary(2, L));
  });
});

describe("signing", () => {
  it("uses cap room first, then his small hold turns into a big contract (§6(b)(1))", () => {
    // $100M in 10 contracts, a Bird player held at 190% of $10M = $19M, one empty spot.
    const own = [
      { name: "Ours", ...bird, priorSalary: 10_000_000, plan: "sign", salary: 40_000_000 },
    ] as SummerPlan["own"];
    const signings = [{ name: "Star", salary: 45_000_000, yearsOfService: 8 }];
    const r = summerPlan(plan({ contracts: men(10, 10_000_000), own, signings }), L);
    expect(r.opening).toBe(100_000_000 + 19_000_000 + minimumSalary(0, L));
    expect(r.moves.map((m) => [m.name, m.how])).toEqual([
      ["Star", "cap_room"],
      ["Ours", "bird"],
    ]);
    // Over the cap at the end, which is the point.
    expect(r.payroll).toBe(185_000_000);
    expect(r.payroll).toBeGreaterThan(L.salaryCap);
  });

  it("gives back the empty-spot charge of the man who fills it", () => {
    // Room with the charge in is $X; the signing may use $X plus one rookie minimum.
    const contracts = men(11, 14_000_000);
    const room = L.salaryCap - 154_000_000;
    expect(room).toBeLessThan(15_044_443 + 5_476_705); // so it's an exceptions team
    const contracts2 = men(11, 10_000_000);
    const most = L.salaryCap - 110_000_000;
    const sign = (salary: number, c = contracts2) =>
      summerPlan(plan({ contracts: c, signings: [{ name: "A", salary, yearsOfService: 10 }] }), L)
        .moves[0]!.how;
    expect(sign(most)).toBe("cap_room");
    expect(sign(most + 1)).toBe(null);
    expect(sign(10_000_000, contracts)).toBe("non_taxpayer_mle");
  });

  it("after using cap room, only the room mid-level and minimums are left (§6(n))", () => {
    const signings = [
      { name: "A", salary: 54_900_000, yearsOfService: 8 },
      { name: "B", salary: 9_000_000, yearsOfService: 8 },
      { name: "C", salary: 5_000_000, yearsOfService: 8 },
    ];
    const r = summerPlan(plan({ contracts: men(11, 10_000_000), signings }), L);
    expect(r.moves.map((m) => m.how)).toEqual(["cap_room", "room_mle", null]);
  });

  it("the full mid-level hard-caps the team at the first apron, counting re-signings (§2(e)(4))", () => {
    const own = [
      { name: "Ours", ...bird, priorSalary: 20_000_000, plan: "sign", salary: 30_000_000 },
    ] as SummerPlan["own"];
    const signings = [{ name: "A", salary: 15_000_000, yearsOfService: 8 }];
    const under = summerPlan(plan({ contracts: men(10, 16_000_000), own, signings }), L);
    expect(under.moves[0]).toMatchObject({ how: "non_taxpayer_mle" });
    expect(under.hardCap).toBe("first");
    // $5M more on the books and the same plan would pass the first apron.
    const over = summerPlan(plan({ contracts: men(10, 16_500_000), own, signings }), L);
    expect(over.payroll + 15_000_000).toBeGreaterThan(L.firstApron);
    expect(over.moves[0]!.how).toBe(null);
  });

  it("an offer above his Bird limit needs room or an exception like anyone else's", () => {
    const own = [
      {
        name: "Ours",
        bird: "none",
        yearsOfService: 5,
        priorSalary: 5_000_000,
        plan: "sign",
        salary: 12_000_000,
      },
    ] as SummerPlan["own"];
    const r = summerPlan(plan({ contracts: men(12, 14_000_000), own }), L);
    expect(r.moves).toMatchObject([{ name: "Ours", how: "non_taxpayer_mle" }]);
    expect(r.holds).toEqual([]);
  });

  it("minimum contracts always fit under the aprons (§6(i))", () => {
    const signings = [{ name: "Vet", salary: minimumSalary(3, L), yearsOfService: 3 }];
    const r = summerPlan(plan({ contracts: men(13, 17_000_000), signings }), L);
    expect(r.moves[0]!.how).toBe("minimum");
  });
});

describe("what is left to spend", () => {
  const left = (n: number, salary: number, signings: SummerPlan["signings"] = []) =>
    summerPlan(plan({ contracts: men(n, salary), signings }), L).left;

  it("room and the room mid-level, for a team under the cap", () => {
    expect(left(12, 10_000_000)).toEqual([
      { how: "cap_room", most: L.salaryCap - 120_000_000 },
      { how: "room_mle", most: 0.05678 * L.salaryCap },
    ]);
  });
  it("the mid-level and bi-annual over the cap, never past the first apron they bring", () => {
    expect(left(12, 14_000_000).map((o) => o.how)).toEqual(["non_taxpayer_mle", "bi_annual"]);
    const near = left(12, 17_000_000); // $5.0M under the first apron
    expect(near[0]).toEqual({ how: "non_taxpayer_mle", most: L.firstApron - 204_000_000 });
  });
  it("the taxpayer mid-level between the aprons, nothing past the second", () => {
    expect(left(12, 17_800_000).map((o) => o.how)).toEqual(["taxpayer_mle"]);
    expect(left(12, 19_000_000)).toEqual([]);
  });
  it("drops what has been used", () => {
    const signings = [{ name: "A", salary: 15_044_000, yearsOfService: 8 }];
    expect(left(12, 14_000_000, signings).map((o) => o.how)).toEqual(["bi_annual"]);
  });
});

describe("where it ends up", () => {
  it("payroll leaves out holds and empty spots, and counts a pick at his hold (§2(e)(1))", () => {
    const own = [{ name: "FA", ...bird, priorSalary: 20_000_000, plan: "hold" as const }];
    const r = summerPlan(
      plan({ contracts: men(8, 10_000_000), dead: 1_000_000, own, picks: [5] }),
      L,
    );
    expect(r.payroll).toBe(81_000_000 + rookieCapHold(5, L));
    expect(r.players).toBe(9);
  });
});

describe("a season the league hasn't set yet", () => {
  const next = projectLeagueYears(L, 0.07, 1)[1]!;
  it("grows the minimum and rookie scales with the projected cap (Art. I (jj), Exhibit B)", () => {
    const g = next.salaryCap / L.salaryCap;
    expect(minimumSalary(0, next)).toBeCloseTo(minimumSalary(0, L) * g, -1);
    expect(rookieCapHold(1, next) / rookieCapHold(1, L)).toBeCloseTo(g, 3);
  });
  it("plans on that season's lines", () => {
    expect(summerPlan(plan({ contracts: men(12, 10_000_000) }), next).room).toBe(
      next.salaryCap - 120_000_000,
    );
  });
});

it("a team that used cap room has no mid-level or bi-annual (signingOptions, §6(n)(2))", () => {
  const r = signingOptions(
    { teamSalary: L.salaryCap, usedRoom: true },
    { firstYearSalary: 9_000_000, years: 1 },
    L,
  );
  expect(r.best?.exception).toBe("room_mle");
});

describe("the season after the plan", () => {
  const [, N, A] = projectLeagueYears(L, 0.07, 2);
  const move = (how: "bird" | "early_bird" | "non_bird" | "cap_room" | "minimum" | null) => ({
    name: how ?? "none",
    salary: 20_000_000,
    how,
    most: 20_000_000,
  });
  const none = { contracts: [], dead: 0, moves: [], picks: [] };

  it("raises Bird and Early Bird deals 8%, every other deal 5% (§5(a)(1)–(2))", () => {
    const moves = [move("bird"), move("early_bird"), move("non_bird"), move("cap_room")];
    const r = summerAfter({ ...none, moves }, N!, A!);
    expect(r.deals.map((d) => d.salary)).toEqual([21_600_000, 21_600_000, 21_000_000, 21_000_000]);
    expect(r.payroll).toBe(85_200_000);
  });

  it("ends minimum deals after one season, and skips signings that don't fit", () => {
    const r = summerAfter({ ...none, moves: [move("minimum"), move(null)] }, N!, A!);
    expect(r.deals).toEqual([]);
    expect(r.players).toBe(0);
  });

  it("pays this summer's first-rounder his second season, on the scale he was drafted on", () => {
    const r = summerAfter({ ...none, picks: [5] }, N!, A!);
    expect(r.payroll).toBe(rookieContract(5, N!).salaries[1]);
  });

  it("counts empty spots against room but not payroll (§4(f)(1))", () => {
    const r = summerAfter({ ...none, contracts: men(5, 10_000_000), dead: 3_000_000 }, N!, A!);
    expect(r.payroll).toBe(53_000_000);
    expect(r.room).toBe(A!.salaryCap - 53_000_000 - 7 * minimumSalary(0, A!));
  });
});

// Trades before the signing starts. Matching is checkSalaryMatching (matching.test.ts); these check
// what the summer adds: which salary counts, both teams, and what a trade does to the rest of it.
describe("trades", () => {
  const over = { teamSalary: L.salaryCap + 20e6, apronSalary: L.salaryCap + 20e6 };
  const swap = (out: [string, number][], inc: [string, number][], team = "B") => ({
    team,
    out: out.map(([name, salary]) => ({ name, salary })),
    in: inc.map(([name, salary]) => ({ name, salary })),
  });
  // 12 contracts, $180M: over the cap, under the first apron.
  const full = men(12, 15e6);

  it("swaps the salaries, and the payroll follows", () => {
    const r = summerPlan(
      plan({
        contracts: full,
        trades: [swap([["P0", 15e6]], [["X", 15e6]])],
        partners: { B: over },
      }),
      L,
    );
    expect(r.trades[0]!.status).toBe("legal");
    expect(r.payroll).toBe(180e6);
    expect(r.players).toBe(12);
  });

  it("leaves everything as it was when either team can't match (§6(j)(1))", () => {
    // $15M can bring back about $24M, so $30M doesn't fit here but sending $30M is fine for them.
    const r = summerPlan(
      plan({
        contracts: full,
        trades: [swap([["P0", 15e6]], [["X", 30e6]])],
        partners: { B: over },
      }),
      L,
    );
    expect(r.trades[0]!.status).toBe("not_legal");
    expect(r.trades[0]!.ours.status).toBe("not_legal");
    expect(r.trades[0]!.theirs.status).toBe("legal");
    expect(r.payroll).toBe(180e6);
    const other = summerPlan(
      plan({
        contracts: [...men(11, 13e6), { name: "Big", salary: 37e6 }],
        trades: [swap([["Big", 37e6]], [["X", 15e6]])],
        partners: { B: over },
      }),
      L,
    );
    expect(other.trades[0]!.ours.status).toBe("legal");
    expect(other.trades[0]!.theirs.status).toBe("not_legal");
  });

  it("sends a player into another team's room, which opens room here (§6(j)(1)(v))", () => {
    const contracts = men(12, 13e6);
    const before = summerPlan(plan({ contracts }), L);
    const r = summerPlan(
      plan({
        contracts,
        trades: [swap([["P0", 13e6]], [])],
        partners: { B: { teamSalary: L.salaryCap - 40e6, apronSalary: L.salaryCap - 40e6 } },
      }),
      L,
    );
    expect(r.trades[0]!.status).toBe("legal");
    expect(r.room).toBe(before.room + 13e6 - minimumSalary(0, L));
  });

  it("counts cap holds when it measures room (§4(d))", () => {
    const own = [{ name: "FA", ...bird, priorSalary: 30e6, plan: "hold" as const }];
    const take = { trades: [swap([], [["X", 20e6]])], partners: { B: over } };
    const contracts = men(11, 10e6);
    expect(summerPlan(plan({ contracts, own, ...take }), L).trades[0]!.status).toBe("not_legal");
    expect(
      summerPlan(plan({ contracts, own: [{ ...own[0]!, plan: "release" }], ...take }), L).trades[0]!
        .status,
    ).toBe("legal");
  });

  it("room taken by a trade leaves only the room mid-level (§6(n)(2))", () => {
    const r = summerPlan(
      plan({
        contracts: men(11, 11e6),
        trades: [swap([], [["X", 40e6]])],
        partners: { B: over },
      }),
      L,
    );
    expect(r.trades[0]!.status).toBe("legal");
    expect(r.left.map((o) => o.how)).not.toContain("non_taxpayer_mle");
    expect(r.left.map((o) => o.how)).toContain("room_mle");
  });

  it("taking back more than it sends hard-caps it at the first apron all summer (§2(e)(4) row E)", () => {
    const trades = [swap([["P0", 15e6]], [["X", 20e6]])];
    const r = summerPlan(plan({ contracts: full, trades, partners: { B: over } }), L);
    expect(r.hardCap).toBe("first");
    // The same trade fails if a re-signing would then pass the first apron.
    const own = [{ name: "FA", ...bird, priorSalary: 40e6, plan: "sign" as const, salary: 40e6 }];
    const big = summerPlan(plan({ contracts: full, own, trades, partners: { B: over } }), L);
    expect(big.trades[0]!.status).toBe("not_legal");
    expect(big.trades[0]!.ours.reason).toContain("first apron");
  });

  it("a team under the cap by less than its exceptions matches like a team over it (§6(n)(1))", () => {
    const contracts = [...men(11, 13e6), { name: "Big", salary: L.salaryCap - 143e6 - 5e6 }];
    const r = summerPlan(
      plan({ contracts, trades: [swap([["P0", 13e6]], [["X", 13.1e6]])], partners: { B: over } }),
      L,
    );
    expect(r.trades[0]!.status).toBe("legal");
    expect(r.hardCap).toBeUndefined();
  });

  it("does them in order: a player who came in can go out again", () => {
    const r = summerPlan(
      plan({
        contracts: full,
        trades: [swap([["P0", 15e6]], [["X", 15e6]]), swap([["X", 15e6]], [["Y", 14e6]], "C")],
        partners: { B: over, C: over },
      }),
      L,
    );
    expect(r.trades.map((t) => t.status)).toEqual(["legal", "legal"]);
    expect(r.payroll).toBe(179e6);
  });

  it("moves the other team's books too, so a second trade sees the first", () => {
    const roomy = { teamSalary: L.salaryCap - 40e6, apronSalary: L.salaryCap - 40e6 };
    const r = summerPlan(
      plan({
        contracts: [...men(10, 12e6), { name: "A", salary: 30e6 }, { name: "Z", salary: 30e6 }],
        trades: [swap([["A", 30e6]], []), swap([["Z", 30e6]], [])],
        partners: { B: roomy },
      }),
      L,
    );
    expect(r.trades.map((t) => t.status)).toEqual(["legal", "not_legal"]);
    expect(r.players).toBe(11);
  });

  it("can't send a player who isn't there", () => {
    const r = summerPlan(
      plan({ contracts: full, trades: [swap([["Gone", 15e6]], [])], partners: { B: over } }),
      L,
    );
    expect(r.trades[0]!.status).toBe("not_legal");
  });
});
