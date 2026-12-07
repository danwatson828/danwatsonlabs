import { describe, expect, it } from "vitest";
import {
  checkStepien,
  drawLottery,
  draftOrder,
  lotteryOdds,
  resolveDraft,
  type DraftPick,
  type Holding,
} from "./draft";

// docs/cba/draft-picks.md

const seeded = (seed: number) => () => {
  // mulberry32
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe("L1. Lottery odds (NBA draft lottery, since 2019)", () => {
  const odds = lotteryOdds();
  const pct = (seed: number, pick: number) => Math.round(odds[seed - 1]![pick - 1]! * 1000) / 10;

  it("the three worst teams each have a 14% chance at No. 1", () => {
    expect([pct(1, 1), pct(2, 1), pct(3, 1)]).toEqual([14, 14, 14]);
    expect(pct(14, 1)).toBe(0.5);
  });

  it("matches the published table for the worst team: 14.0, 13.4, 12.7, 12.0, then 47.9 at No. 5", () => {
    expect([1, 2, 3, 4, 5].map((p) => pct(1, p))).toEqual([14, 13.4, 12.7, 12, 47.9]);
  });

  it("the worst team can fall no further than No. 5; the 14th no further than No. 14", () => {
    expect(odds[0]!.slice(5).every((p) => p === 0)).toBe(true);
    expect(pct(14, 14)).toBe(97.6);
  });

  it("every row and column sums to 1", () => {
    for (const row of odds) expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    for (let p = 0; p < 14; p++) expect(odds.reduce((a, r) => a + r[p]!, 0)).toBeCloseTo(1, 10);
  });

  it("a drawn lottery puts four teams on top and the rest in record order", () => {
    const order = Array.from({ length: 14 }, (_, i) => `T${i + 1}`);
    const result = drawLottery(order, seeded(7));
    expect(new Set(result).size).toBe(14);
    const rest = result.slice(4);
    expect(rest).toEqual(order.filter((t) => !result.slice(0, 4).includes(t)));
  });

  it("drawn lotteries match the odds over many draws", () => {
    const order = Array.from({ length: 14 }, (_, i) => `T${i + 1}`);
    const rand = seeded(11);
    let worstFirst = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) if (drawLottery(order, rand)[0] === "T1") worstFirst++;
    expect(worstFirst / n).toBeGreaterThan(0.13);
    expect(worstFirst / n).toBeLessThan(0.15);
  });
});

describe("L2. Draft order: lottery for the 14 non-playoff teams, then record", () => {
  const standings = Array.from({ length: 30 }, (_, i) => ({
    team: `T${String(i + 1).padStart(2, "0")}`,
    wins: 20 + i,
    playoff: i >= 14,
    tiebreak: 0,
  }));

  it("playoff teams pick 15-30 from the worst record up; round 2 is record order", () => {
    const { first, second } = draftOrder(standings, seeded(3));
    expect(first.slice(14)).toEqual(standings.slice(14).map((s) => s.team));
    expect(new Set(first.slice(0, 14))).toEqual(new Set(standings.slice(0, 14).map((s) => s.team)));
    expect(second).toEqual(standings.map((s) => s.team));
  });

  it("a playoff team with a worse record than a lottery team still picks after it", () => {
    const s = standings.map((x) => ({ ...x }));
    s[14]!.wins = 10; // made the playoffs with the fewest wins
    const { first, second } = draftOrder(s, seeded(3));
    expect(first[14]).toBe("T15");
    expect(second[0]).toBe("T15");
  });
});

const ORDER_2027 = {
  first:
    "ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS".split(
      " ",
    ),
};
const order = (first: string[]) => ({ first, second: first });
const pick = (year: number, original: string, terms: DraftPick["terms"], round = 1): DraftPick => ({
  year,
  round,
  original,
  text: "",
  holders: [],
  terms,
});
const holderOf = (r: ReturnType<typeof resolveDraft>, year: number, original: string, round = 1) =>
  r.find((x) => x.year === year && x.original === original && x.round === round)!;

describe("P1. Who gets each pick once the order is known", () => {
  const o = { 2027: order(ORDER_2027.first) };

  it("own, owed, frozen and forfeited picks", () => {
    const r = resolveDraft(
      [
        pick(2027, "ATL", { type: "own" }),
        pick(2027, "BOS", { type: "owed", to: "SAS" }),
        pick(2027, "BKN", { type: "frozen" }),
        pick(2027, "CHA", { type: "forfeited" }),
      ],
      o,
    );
    expect(holderOf(r, 2027, "ATL")).toMatchObject({ slot: 1, holder: "ATL" });
    expect(holderOf(r, 2027, "BOS")).toMatchObject({ slot: 2, holder: "SAS" });
    expect(holderOf(r, 2027, "BKN").holder).toBe("BKN");
    expect(holderOf(r, 2027, "CHA").holder).toBeNull();
  });

  it("a protected pick (split by slot): DAL keeps 1-2, CHA gets 3-30", () => {
    const terms: DraftPick["terms"] = {
      type: "split",
      split: [
        { team: "DAL", from: 1, to: 2 },
        { team: "CHA", from: 3, to: 30 },
      ],
    };
    const atSeven = resolveDraft([pick(2027, "DAL", terms)], o);
    expect(holderOf(atSeven, 2027, "DAL")).toMatchObject({ slot: 7, holder: "CHA" });
    const first = ["DAL", ...ORDER_2027.first.filter((t) => t !== "DAL")];
    const atOne = resolveDraft([pick(2027, "DAL", terms)], { 2027: order(first) });
    expect(holderOf(atOne, 2027, "DAL")).toMatchObject({ slot: 1, holder: "DAL" });
  });

  it("a rolling protection settles once: after DEN conveys to OKC, later years stay with DEN", () => {
    const terms = (unlessSettled: boolean): DraftPick["terms"] => ({
      type: "split",
      split: [
        { team: "DEN", from: 1, to: 5 },
        { team: "OKC", from: 6, to: 30 },
      ],
      ...(unlessSettled ? { unlessSettled: true } : {}),
    });
    const r = resolveDraft([pick(2027, "DEN", terms(false)), pick(2028, "DEN", terms(true))], {
      2027: order(ORDER_2027.first),
      2028: order(ORDER_2027.first),
    });
    expect(holderOf(r, 2027, "DEN").holder).toBe("OKC"); // 8th
    expect(holderOf(r, 2028, "DEN").holder).toBe("DEN"); // already settled
  });

  it("a pick that conveys only if an earlier one didn't (MIA to CHA, 2027 then 2028)", () => {
    const y27: DraftPick["terms"] = {
      type: "split",
      split: [
        { team: "MIA", from: 1, to: 14 },
        { team: "CHA", from: 15, to: 30 },
      ],
    };
    const y28: DraftPick["terms"] = {
      type: "conditional",
      to: "CHA",
      if: { on: { year: 2027, original: "MIA", to: "CHA" }, conveyed: false },
    };
    const lottery = ["MIA", ...ORDER_2027.first.filter((t) => t !== "MIA")];
    const kept = resolveDraft([pick(2027, "MIA", y27), pick(2028, "MIA", y28)], {
      2027: order(lottery),
      2028: order(lottery),
    });
    expect(holderOf(kept, 2027, "MIA").holder).toBe("MIA");
    expect(holderOf(kept, 2028, "MIA").holder).toBe("CHA");
    const conveyed = resolveDraft([pick(2027, "MIA", y27), pick(2028, "MIA", y28)], {
      2027: order(ORDER_2027.first), // MIA 16th
      2028: order(ORDER_2027.first),
    });
    expect(holderOf(conveyed, 2027, "MIA").holder).toBe("CHA");
    expect(holderOf(conveyed, 2028, "MIA").holder).toBe("MIA");
  });

  it("a swap: HOU takes BKN's pick only when it is better", () => {
    const terms: DraftPick["terms"] = { type: "swap", holder: "HOU", with: "BKN" };
    const r = resolveDraft([pick(2027, "BKN", terms), pick(2027, "HOU", terms)], o);
    // BKN picks 3rd, HOU 11th: HOU swaps.
    expect(holderOf(r, 2027, "BKN")).toMatchObject({ slot: 3, holder: "HOU" });
    expect(holderOf(r, 2027, "HOU")).toMatchObject({ slot: 11, holder: "BKN" });
    const reversed = resolveDraft([pick(2027, "BKN", terms), pick(2027, "HOU", terms)], {
      2027: order([...ORDER_2027.first].reverse()),
    });
    expect(holderOf(reversed, 2027, "BKN").holder).toBe("BKN");
    expect(holderOf(reversed, 2027, "HOU").holder).toBe("HOU");
  });

  it("a protected swap: SAS can swap for BOS's 2028 pick only if it is 2-30", () => {
    const terms: DraftPick["terms"] = { type: "swap", holder: "SAS", with: "BOS", from: 2, to: 30 };
    const bosFirst = ["BOS", ...ORDER_2027.first.filter((t) => t !== "BOS")];
    const r = resolveDraft([pick(2028, "BOS", terms), pick(2028, "SAS", terms)], {
      2028: order(bosFirst),
    });
    expect(holderOf(r, 2028, "BOS").holder).toBe("BOS");
    const bosSecond = ["ATL", "BOS", ...ORDER_2027.first.filter((t) => t !== "ATL" && t !== "BOS")];
    const r2 = resolveDraft([pick(2028, "BOS", terms), pick(2028, "SAS", terms)], {
      2028: order(bosSecond),
    });
    expect(holderOf(r2, 2028, "BOS").holder).toBe("SAS");
    expect(holderOf(r2, 2028, "SAS").holder).toBe("BOS");
  });

  it("a pool: CLE, MIN and UTA's picks go best to MEM, middle to UTA, worst to PHX", () => {
    const terms: DraftPick["terms"] = {
      type: "pool",
      pool: "2027-1-CLE-MIN-UTA",
      members: [{ team: "CLE" }, { team: "MIN" }, { team: "UTA" }],
      assign: [
        { place: 1, team: "MEM" },
        { place: 2, team: "UTA" },
        { place: 3, team: "PHX" },
      ],
    };
    const r = resolveDraft(
      ["CLE", "MIN", "UTA"].map((t) => pick(2027, t, terms)),
      o,
    );
    // CLE 6th, MIN 18th, UTA 29th
    expect(holderOf(r, 2027, "CLE").holder).toBe("MEM");
    expect(holderOf(r, 2027, "MIN").holder).toBe("UTA");
    expect(holderOf(r, 2027, "UTA").holder).toBe("PHX");
  });

  it("a pool member with a range stays with its team outside the range", () => {
    const terms: DraftPick["terms"] = {
      type: "pool",
      pool: "x",
      members: [{ team: "CLE" }, { team: "MIN", from: 6, to: 30 }, { team: "UTA" }],
      assign: [
        { place: 1, team: "UTA" },
        { place: 2, team: "UTA" },
        { place: 3, team: "PHX" },
      ],
    };
    const minTop = ["MIN", ...ORDER_2027.first.filter((t) => t !== "MIN")];
    const r = resolveDraft(
      ["CLE", "MIN", "UTA"].map((t) => pick(2027, t, terms)),
      { 2027: order(minTop) },
    );
    expect(holderOf(r, 2027, "MIN").holder).toBe("MIN");
    expect(holderOf(r, 2027, "CLE").holder).toBe("UTA");
    expect(holderOf(r, 2027, "UTA").holder).toBe("UTA");
  });

  it("second-round slots are 31-60", () => {
    const r = resolveDraft(
      [
        pick(
          2027,
          "BOS",
          {
            type: "split",
            split: [{ team: "SAS", from: 31, to: 45 }],
          },
          2,
        ),
      ],
      o,
    );
    expect(holderOf(r, 2027, "BOS", 2)).toMatchObject({ slot: 32, holder: "SAS" });
  });
});

describe("S1. Stepien rule: never without a first in two straight future drafts", () => {
  const years = [2027, 2028, 2029, 2030];
  const own = (year: number): Holding => ({ year, round: 1, original: "EXA", sure: true });

  it("trading the 2028 first is fine while 2027 and 2029 are kept", () => {
    const before = years.map(own);
    const after = before.filter((h) => h.year !== 2028);
    expect(checkStepien(before, after, years).status).toBe("legal");
  });

  it("trading 2028 and 2029 leaves two straight drafts without a first", () => {
    const before = years.map(own);
    const after = before.filter((h) => h.year !== 2028 && h.year !== 2029);
    const v = checkStepien(before, after, years);
    expect(v.status).toBe("not_legal");
    expect(v.gaps).toEqual([[2028, 2029]]);
  });

  it("another team's first in 2029 fills the gap", () => {
    const before = years.map(own);
    const after = [
      ...before.filter((h) => h.year !== 2028 && h.year !== 2029),
      { year: 2029, round: 1, original: "EXB", sure: true },
    ];
    expect(checkStepien(before, after, years).status).toBe("legal");
  });

  it("a pick that might not convey to you doesn't count; one that might leave does", () => {
    const before = years.map(own);
    const after = [
      ...before.filter((h) => h.year !== 2028 && h.year !== 2029),
      { year: 2029, round: 1, original: "EXB", sure: false },
    ];
    expect(checkStepien(before, after, years).status).toBe("not_legal");
  });

  it("a gap that was already there isn't this trade's fault", () => {
    const before = [own(2027), own(2030)];
    expect(checkStepien(before, before, years).status).toBe("legal");
  });

  it("second-round picks don't count", () => {
    const before = years.map(own);
    const after = [
      ...before.filter((h) => h.year !== 2028 && h.year !== 2029),
      { year: 2028, round: 2, original: "EXA", sure: true },
    ];
    expect(checkStepien(before, after, years).status).toBe("not_legal");
  });
});
