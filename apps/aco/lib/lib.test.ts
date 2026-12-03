import { calculatePayment, applyRiskCap } from "@dwl/mssp-rules";
import { describe, expect, it } from "vitest";
import y2022 from "../../../data/aco/json/2022.json";
import y2023 from "../../../data/aco/json/2023.json";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import models from "../../../data/aco/model_results.json";
import { engineMatches, grossModel, paymentInput, riskProfile } from "./baseline";
import { compactDollars, dollars, percent } from "./format";
import { median, peersOf } from "./peers";
import {
  choosePeers,
  compareAll,
  metricOf,
  METRICS,
  ordinal,
  peersOn,
  spread,
  standing,
  type Comparison,
  type Row,
} from "./performance";
import { qualityTable, splitColumn } from "./quality";
import { rowsOf } from "./rows";
import type { AcoYear } from "./types";

const files = { 2022: y2022, 2023: y2023, 2024: y2024, 2025: y2025 };
const all = Object.fromEntries(
  Object.entries(files).map(([y, f]) => [y, rowsOf(f) as unknown as AcoYear[]]),
) as Record<string, AcoYear[]>;

describe("baseline", () => {
  it("matches CMS's final payment, including disaster relief, for all but six ACO-years", () => {
    const misses = Object.values(all)
      .flat()
      .filter(
        (r) => !engineMatches(r.earned_savings_loss, calculatePayment(paymentInput(r)).netSavings),
      );
    expect(misses.map((r) => `${r.aco_id} ${r.period}`).sort()).toMatchInlineSnapshot(`
      [
        "A1070 2022",
        "A1080 2022",
        "A1241 2023",
        "A4627 2023",
        "A4924 2025",
        "A5293 2023",
      ]
    `);
  });

  it("offers the risk lever only to agreements from 2024", () => {
    for (const r of Object.values(all).flat()) {
      if (r.current_start_date < "2024-01-01") expect(riskProfile(r)).toBeUndefined();
    }
  });

  it.each([
    ["2024", 6, 125, 140],
    ["2025", 59, 305, 332],
    // The plan's pilot counted 63 at the cap in PY2025 by including ACOs with suppressed scores.
  ])(
    "PY%s: %i at the risk cap, of %i with published inputs, of %i eligible",
    (y, n, usable, of) => {
      const eligible = all[y]!.filter((r) => r.current_start_date >= "2024-01-01");
      const profiles = eligible.map(riskProfile).filter((p) => p !== undefined);
      expect(eligible).toHaveLength(of);
      expect([profiles.length, profiles.filter((p) => applyRiskCap(p).capped).length]).toEqual([
        usable,
        n,
      ]);
    },
  );
});

describe("peers", () => {
  const aco = all["2025"]![0]!;
  it("never includes the ACO itself and shares its group", () => {
    const peers = peersOf(aco, all["2025"]!);
    expect(peers.length).toBeGreaterThan(10);
    expect(peers.some((p) => p.aco_id === aco.aco_id)).toBe(false);
    expect(new Set(peers.map((p) => p.revenue_category))).toEqual(new Set([aco.revenue_category]));
  });
  it("median handles even, odd and empty", () => {
    expect([median([3, 1]), median([3, 1, 9]), median([])]).toEqual([2, 3, null]);
  });
});

describe("format", () => {
  it("keeps signs and rolls over units", () => {
    expect(compactDollars(-1_250_000)).toBe("−$1.3M");
    expect(compactDollars(999_999)).toBe("$1.0M");
    expect(dollars(-5)).toBe("−$5");
    expect(percent(0.0485)).toBe("4.9%");
  });
});

describe("gross model", () => {
  it("matches the covariance order the pipeline writes", () => {
    const fit = models.changes.gross;
    const m = grossModel(fit);
    expect(Object.keys(fit.coefficients).slice(0, 3)).toEqual([
      "admissions",
      "snf_discharges",
      "ed_not_admitted",
    ]);
    expect(Math.sqrt(m.covariance[1]![1]!)).toBeCloseTo(fit.coefficients.snf_discharges.se, 2);
  });
});

describe("quality measures", () => {
  const info = {
    QualityID_001: { name: "A1c", lower_is_better: true, unit: "percent_or_score" as const },
    CAHPS_1: { name: "Timely", lower_is_better: false, unit: "percent_or_score" as const },
  };
  const ids = Array.from({ length: 11 }, (_, i) => `A${i}`);
  const file = {
    aco_id: ids,
    CAHPS_1: ids.map((_, i) => i * 10),
    QualityID_001_eCQM: ids.map((_, i) => i * 10),
    QualityID_001_MedicareCQM: ids.map((_, i) => (i < 5 ? i : null)),
  };

  it("splits the collection type from the measure", () => {
    expect(splitColumn("QualityID_001_MedicareCQM")).toEqual({
      measure: "QualityID_001",
      collection: "Medicare CQM",
    });
    expect(splitColumn("CAHPS_11")).toEqual({ measure: "CAHPS_11", collection: null });
  });

  it("ranks within one reporting method, with 100 always best", () => {
    const rows = qualityTable(file, "A10", info);
    expect(rows.map((r) => [r.column, r.percentile])).toEqual([
      ["CAHPS_1", 100],
      ["QualityID_001_eCQM", 0],
    ]);
  });

  it("gives no percentile with fewer than ten others, and nothing for an unknown ACO", () => {
    const few = qualityTable(file, "A0", info).find((r) => r.column.endsWith("MedicareCQM"))!;
    expect([few.reporting, few.percentile]).toEqual([5, null]);
    expect(qualityTable(file, "nope", info)).toEqual([]);
  });
});

describe("peer performance", () => {
  const make = (i: number, over: Partial<Row> = {}): Row => ({
    id: `P${i}`,
    name: `Peer ${i}`,
    family: "BASIC",
    revenue: "low",
    size: "under 10,000",
    states: ["NH"],
    era: "before 2024",
    value: Object.fromEntries(METRICS.map((m) => [m.key, 100 + i])) as Row["value"],
    expected: {},
    composition: null,
    ...over,
  });
  const me = make(0, { id: "ME" });
  const peers = Array.from({ length: 20 }, (_, i) => make(i + 1));

  it("matches on every chosen criterion and never includes itself", () => {
    const all = [me, ...peers, make(99, { revenue: "high" }), make(98, { states: ["ME", "NH"] })];
    expect(choosePeers(me, all, ["family", "revenue", "size"])).toHaveLength(21);
    expect(choosePeers(me, all, [])).toHaveLength(22);
    expect(choosePeers(me, all, ["state"])).toHaveLength(22);
    expect(choosePeers({ ...me, states: ["ME"] }, all, ["state"]).map((r) => r.id)).toEqual([
      "P98",
    ]);
  });

  it("is 100th when it has the lowest admissions, and 0th on savings", () => {
    expect(standing(me, peers, metricOf("admissions"))!.percentile).toBe(100);
    expect(standing(me, peers, metricOf("savings_rate"))!.percentile).toBe(0);
  });

  it("shows no standing with fewer than ten peers", () => {
    expect(standing(me, peers.slice(0, 9), metricOf("admissions"))).toBeNull();
  });

  it("restates peers at this ACO's case mix", () => {
    // Every peer runs exactly at expected, and this ACO's own expected rate is 200.
    const sick = { ...me, expected: { admissions: 200 } };
    const even = peers.map((p) => ({ ...p, expected: { admissions: p.value.admissions } }));
    const s = standing(sick, even, metricOf("admissions"), true)!;
    expect(s.median).toBe(200);
    expect(s.percentile).toBe(100);
    expect(s.value).toBe(100);
  });

  it("falls back to published rates where nothing is expected", () => {
    const s = standing(me, peers, metricOf("admissions"), true)!;
    expect(s.adjusted).toBe(false);
    expect(s.median).toBe(110.5);
  });

  const none = { similar: null, noise: {}, modeledNoise: {} };

  it("compares with the most similar patients whatever the contract", () => {
    const all = [me, ...peers.map((p) => ({ ...p, family: "ENHANCED" }))];
    const mine = { ...none, similar: peers.slice(0, 12).map((p) => p.id) };
    expect(peersOn("contract", me, all, ["family"], mine)).toHaveLength(0);
    expect(peersOn("patients", me, all, ["family"], mine)).toHaveLength(12);
    expect(peersOn("patients", me, all, ["family"], none)).toEqual([]);
  });

  it("shows a modeled standing only where a model passed", () => {
    const modeled = (key: "admissions" | "ed_not_admitted") =>
      compareAll(sick, [sick, ...even], [], none, metricOf(key)).find((c) => c.basis === "modeled")!
        .standing;
    const sick = { ...me, expected: { ed_not_admitted: 200 } };
    const even = peers.map((p) => ({ ...p, expected: { ed_not_admitted: 100 } }));
    expect(modeled("ed_not_admitted")!.adjusted).toBe(true);
    expect(modeled("admissions")).toBeNull();
  });

  it("widens a percentile by its own sampling noise, and only if that is known", () => {
    const mine = { ...none, noise: { admissions: 0.05 } };
    const s = standing(
      { ...me, value: peers[9]!.value },
      peers,
      metricOf("admissions"),
      false,
      mine,
    )!;
    expect(s.range!.low).toBeLessThan(s.percentile);
    expect(s.range!.high).toBeGreaterThan(s.percentile);
    expect(standing(me, peers, metricOf("savings_rate"), false, mine)!.range).toBeNull();
  });

  it("measures how far apart the comparisons put it", () => {
    const of = (p: number) => ({ basis: "contract", standing: { percentile: p } }) as Comparison;
    expect(spread([of(30), of(72)])).toEqual({ low: 30, high: 72 });
    expect(spread([of(30), { basis: "modeled", standing: null }])).toBeNull();
  });

  it("writes percentiles as ordinals from 1st to 99th", () => {
    // Rounded down, so 74.9 never reads as the top quarter.
    expect([0, 1, 2, 3, 11, 12, 13, 22, 74.9, 100].map(ordinal)).toEqual([
      "1st",
      "1st",
      "2nd",
      "3rd",
      "11th",
      "12th",
      "13th",
      "22nd",
      "74th",
      "99th",
    ]);
  });
});
