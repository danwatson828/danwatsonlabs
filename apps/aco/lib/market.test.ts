import { describe, expect, it, vi } from "vitest";
import marketFile from "../../../data/aco/market.json";
import { marketProof } from "./case-mix";
import { acosIn, marketOf, models } from "./data";
import { inSentence } from "./format";
import {
  against,
  halfSpan,
  marketFailures,
  marketWhy,
  MARKET_LABELS,
  notShown,
  place,
  ratiosOf,
  type MarketKey,
} from "./market";
import { YEARS } from "./types";

vi.mock("server-only", () => ({}));

const verdicts = models.market.measures;
const keys = Object.keys(verdicts) as MarketKey[];
const spot = (id: string, year: (typeof YEARS)[number]) => marketOf(id, year);

describe("an ACO's local market", () => {
  it("gives every ACO a figure or a reason, never both", () => {
    for (const year of YEARS)
      for (const { aco_id } of acosIn(year)) {
        const m = spot(aco_id, year);
        const has = m.ids.includes(aco_id);
        expect(has ? m.reason === null : m.reason !== null, `${aco_id} ${year}`).toBe(true);
      }
  });

  it("shows only measures that passed, and for PY2025 only those that may be a year old", () => {
    for (const year of YEARS) {
      const m = spot(acosIn(year)[0]!.aco_id, year);
      const rule = year === 2025 ? "may_lag" : "shown";
      expect(m.keys).toEqual(keys.filter((k) => verdicts[k][rule]));
      expect(m.marketYear).toBe(Math.min(year, 2024));
    }
  });

  // docs/methods/aco-market.md, "What the app may show".
  it.each([
    [
      2024,
      [
        "admissions",
        "snf_discharges",
        "snf_length_of_stay",
        "spend_snf",
        "spend_outpatient",
        "spend_home_health",
        "spend_hospice",
      ],
    ],
    [
      2025,
      [
        "admissions",
        "snf_discharges",
        "spend_snf",
        "spend_outpatient",
        "spend_home_health",
        "spend_hospice",
      ],
    ],
  ] as const)("PY%i shows what the method page says", (year, expected) => {
    expect(spot(acosIn(year)[0]!.aco_id, year).keys).toEqual(expected);
  });

  it("is never shown for an ACO that left mid-year", () => {
    for (const year of YEARS)
      for (const r of acosIn(year).filter((x) => x.mid_year_termination))
        expect(spot(r.aco_id, year).reason).toBe("not_tested");
  });

  it("says which measures are left out, and why", () => {
    const failed = ["ER visits", "Total spend", "Acute hospital spending"];
    expect(notShown(verdicts, false)).toEqual({ failed, stale: [] });
    expect(notShown(verdicts, true)).toEqual({
      failed,
      stale: ["Nursing-facility length of stay"],
    });
  });

  it("takes each ratio from the file, matched on ACO ID", () => {
    const t = marketFile["2025"];
    const i = 7;
    const m = spot(t.aco_id[i]!, 2025);
    const p = ratiosOf(m, "admissions").find((x) => x.id === t.aco_id[i])!;
    expect(p).toEqual({
      id: t.aco_id[i],
      name: acosIn(2025).find((r) => r.aco_id === t.aco_id[i])!.aco_name,
      aco: t.measures.admissions.aco[i],
      market: t.measures.admissions.market[i],
    });
    expect(spot(p.id, 2025).ownShare).toBe(t.own_share[i]);
  });

  it("puts the typical ACO at 1.00", () => {
    for (const year of YEARS) {
      const m = spot(acosIn(year)[0]!.aco_id, year);
      for (const k of m.keys)
        for (const side of ["aco", "market"] as const) {
          const logs = ratiosOf(m, k).map((p) => Math.log(p[side]));
          expect(Math.abs(logs.reduce((a, b) => a + b, 0) / logs.length)).toBeLessThan(0.001);
        }
    }
  });
});

describe("what it says in words", () => {
  it.each([
    [1.12, "12% above typical"],
    [0.875, "13% below typical"],
    [1.125, "13% above typical"],
    [1.02, "about typical"],
    [0.98, "about typical"],
    [1.026, "3% above typical"],
  ])("%f is %s", (ratio, text) => expect(against(ratio)).toBe(text));

  it.each([
    [1.2, 1.1, "Higher, in a higher area"],
    [1.2, 0.9, "Higher, in a lower area"],
    [0.8, 1.1, "Lower, in a higher area"],
    [0.8, 0.9, "Lower, in a lower area"],
    [1.01, 0.9, "Typical, in a lower area"],
    [1.2, 1, "Higher, in a typical area"],
  ])("%f and %f is %s", (aco, market, text) => expect(place({ aco, market })).toBe(text));

  it("never says a gap is the area's or the ACO's doing", () => {
    for (const aco of [0.8, 1, 1.2])
      for (const market of [0.8, 1, 1.2])
        expect(place({ aco, market })).not.toMatch(/because|due|explain|cause|despite|though/i);
  });

  it("lowers a label inside a sentence, but not an abbreviation", () => {
    expect(Object.values(MARKET_LABELS).map(inSentence)).toEqual([
      "admissions",
      "nursing-facility stays",
      "nursing-facility length of stay",
      "ER visits",
      "total spend",
      "acute hospital spending",
      "nursing-facility spending",
      "hospital outpatient spending",
      "home health spending",
      "hospice spending",
    ]);
  });

  it("names every measure that was tested", () => {
    expect(Object.keys(MARKET_LABELS).sort()).toEqual([...keys].sort());
  });
});

describe("the axes", () => {
  const rest = Array.from({ length: 99 }, (_, i) => 0.9 + i * 0.002);
  it("aren't stretched by one extreme ACO", () => {
    expect(halfSpan([...rest, 20], 1)).toBeLessThan(Math.log(1.15));
  });
  it("always reach this ACO", () => {
    expect(halfSpan([...rest, 20], 20)).toBeGreaterThan(Math.log(20));
    expect(halfSpan([...rest, 0.1], 0.1)).toBeGreaterThan(-Math.log(0.1));
  });
});

describe("the verdicts, in words", () => {
  const of = (k: MarketKey) => marketProof.measures.find((m) => m.key === k)!.result;
  it("gives a reason exactly when a measure isn't shown", () => {
    for (const { result } of marketProof.measures)
      expect(marketFailures(result).length === 0).toBe(result.shown);
  });
  it("words every rule the pipeline has", () => {
    const broken = Object.fromEntries(
      Object.keys({ ...of("admissions").rules, ...of("admissions").added_rules }).map((k) => [
        k,
        false,
      ]),
    );
    const said = marketFailures({ ...of("admissions"), rules: broken, added_rules: {} });
    expect(said.filter((t) => t in broken)).toEqual([]);
  });
  // docs/methods/aco-market.md, Results.
  it.each([
    ["ed_visits", "0.736"],
    ["spend_total", "0.749"],
  ] as const)("%s failed narrowly, and says how narrowly", (k, ratio) => {
    expect(marketWhy(of(k))).toBe(
      `Not shown: keeps ${ratio} of its slope with the ACO's own people taken out, against 0.75 needed. It passed every rule set before the fit.`,
    );
  });
  it("says why length of stay stops a year early", () => {
    expect(marketWhy(of("snf_length_of_stay"))).toContain("correlates 0.949 and 0.942");
    expect(marketWhy(of("admissions"))).toBe("Passed every rule.");
  });
});
