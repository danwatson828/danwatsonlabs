import { calculatePayment, applyRiskCap } from "@dwl/mssp-rules";
import { describe, expect, it } from "vitest";
import y2022 from "../../../data/aco/json/2022.json";
import y2023 from "../../../data/aco/json/2023.json";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import models from "../../../data/aco/model_results.json";
import { engineMatches, grossModel, paymentInput, riskProfile, scenarioBaseline } from "./baseline";
import { fairReach, matchBest, reachPreset, reachTopQuarter } from "./match";
import { line, tenths, times, typicalMove } from "./drivers";
import { compactDollars, dollars, percent } from "./format";
import { median } from "./peers";
import {
  atPercentile,
  choosePeers,
  compareAll,
  DEFAULT_CRITERIA,
  metricOf,
  METRICS,
  ordinal,
  peersOn,
  presetRate,
  spread,
  standing,
  toRow,
  type Comparison,
  type Row,
} from "./performance";
import { qualityTable, splitColumn } from "./quality";
import { rowsOf } from "./rows";
import { parseView, viewPatch } from "./view";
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

  it("offers the risk lever wherever CMS published its weights: PY2024 on, every agreement", () => {
    for (const r of Object.values(all).flat()) {
      const p = riskProfile(r);
      if (r.performance_year < 2024) expect(p).toBeUndefined();
      else if (p)
        expect(p.rule).toBe(r.current_start_date >= "2024-01-01" ? "demographic" : "pathways");
    }
  });

  it.each([
    ["2024", "demographic", 6, 125, 140],
    ["2025", "demographic", 59, 305, 332],
    // The plan's pilot counted 63 at the cap in PY2025 by including ACOs with suppressed scores.
    ["2024", "pathways", 90, 303, 336],
    ["2025", "pathways", 31, 127, 140],
  ])(
    "PY%s, %s cap: %i at the cap, of %i with published inputs, of %i eligible",
    (y, rule, n, usable, of) => {
      const eligible = all[y]!.filter((r) =>
        rule === "demographic"
          ? r.current_start_date >= "2024-01-01"
          : r.current_start_date < "2024-01-01",
      );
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
  it("median handles even, odd and empty", () => {
    expect([median([3, 1]), median([3, 1, 9]), median([])]).toEqual([2, 3, null]);
  });
});

describe("shared links", () => {
  const every = { contract: true, patients: true, modeled: true };
  const read = (q: string, available = every) => parseView(new URLSearchParams(q), available);
  const write = (change: Parameters<typeof viewPatch>[0]) => viewPatch(change);

  it("reads back what it wrote, and leaves defaults out", () => {
    for (const criteria of [["state"], ["family", "era"], [], DEFAULT_CRITERIA] as const) {
      const peers = write({ criteria: [...criteria] }).peers;
      expect(read(peers === null ? "" : `peers=${peers}`).criteria.toSorted()).toEqual(
        [...criteria].toSorted(),
      );
    }
    expect(write({ basis: "contract", criteria: DEFAULT_CRITERIA })).toEqual({
      basis: null,
      peers: null,
    });
    expect(read("basis=patients&metric=admissions")).toMatchObject({
      basis: "patients",
      metric: "admissions",
    });
  });
  it("ignores what it doesn't know and bases this ACO can't use", () => {
    expect(read("basis=zip&peers=nope&metric=x")).toEqual({
      basis: "contract",
      criteria: DEFAULT_CRITERIA,
      metric: null,
    });
    expect(read("basis=patients", { ...every, patients: false }).basis).toBe("contract");
  });
});

describe("drivers", () => {
  it("takes a typical year's move from the middle of the changes, not the extremes", () => {
    const quantiles = Array.from({ length: 101 }, (_, i) => (i - 50) / 100);
    quantiles[100] = 99;
    expect(typicalMove(quantiles, 200)).toBeCloseTo(68);
    expect(times({ estimate: -2, low: -3, high: -1 }, 10)).toEqual({
      estimate: -20,
      low: -30,
      high: -10,
    });
  });
  it("shows a falling pattern in tenths even where extreme points flatten the line", () => {
    const usual = Array.from({ length: 100 }, (_, i) => ({ x: i, y: -i }));
    const extreme = Array.from({ length: 5 }, () => ({ x: 1000, y: 50 }));
    expect(line(usual).slope).toBeCloseTo(-1);
    expect(line([...usual, ...extreme]).slope).toBeGreaterThan(0);
    const t = tenths([...usual, ...extreme]);
    expect(t).toHaveLength(10);
    expect(t.slice(0, 9).every((p, i) => i === 0 || p.y < t[i - 1]!.y)).toBe(true);
  });
  it("gives every driver four answers and one verdict", () => {
    for (const d of models.savings_rate_drivers) {
      const fits = [d, ...Object.values(d.checks)];
      const found = fits.map((f) => f.detectable);
      const signs = new Set(fits.map((f) => f.points_per_sd > 0));
      expect(d.verdict).toBe(
        found.every(Boolean) && signs.size === 1
          ? "holds"
          : found.some(Boolean)
            ? "outliers"
            : "none",
      );
    }
  });
});

// Findings typed out on /drivers. A data refresh that contradicts one should fail here, not ship.
describe("what the drivers page says in words", () => {
  const driver = (key: string) => models.savings_rate_drivers.find((d) => d.driver === key)!;
  const joint = (key: string) => models.joint_drivers.drivers.find((d) => d.driver === key)!;
  const gross = models.sensitivity.gross;
  const clear = (c: { low: number; high: number }) => c.low > 0 || c.high < 0;

  it("admissions, SNF stays and ED visits depend on the extremes, and are negative without them", () => {
    for (const key of ["admissions", "snf_discharges", "ed_not_admitted"]) {
      expect(driver(key).verdict).toBe("outliers");
      expect(driver(key).checks.without_outliers.points_per_sd).toBeLessThan(0);
      expect(driver(key).checks.without_outliers.detectable).toBe(true);
      // "Nursing-home ACOs are part of that, not all of it."
      const without = driver(key).checks.without_nursing_homes;
      expect(without.points_per_sd).toBeLessThan(driver(key).points_per_sd);
      expect(without.detectable).toBe(false);
    }
  });
  it("longer SNF stays go with saving more alone, and not once everything is in", () => {
    expect(driver("snf_length_of_stay").verdict).toBe("holds");
    expect(driver("snf_length_of_stay").points_per_sd).toBeGreaterThan(0);
    expect(joint("snf_length_of_stay").verdict).toBe("none");
  });
  it("dual share goes with saving more, and more so in the joint model", () => {
    const alone = driver("percent_dual").checks.without_outliers.points_per_sd;
    expect(alone).toBeGreaterThan(0);
    expect(joint("percent_dual").verdict).toBe("holds");
    expect(joint("percent_dual").checks.without_outliers.points_per_sd).toBeGreaterThan(alone);
  });
  it("primary care links to savings between ACOs but not within one", () => {
    expect(joint("primary_care_visits").verdict).toBe("holds");
    expect(clear(models.changes.gross.coefficients.primary_care_visits)).toBe(false);
  });
  it("most of the spend that goes with admissions shows up in the benchmark", () => {
    const { spend, benchmark } = models.changes;
    const share =
      benchmark.coefficients.admissions.estimate / spend.coefficients.admissions.estimate;
    expect(share).toBeGreaterThan(0.5);
    expect(models.changes.gross.coefficients.admissions.estimate).toBeLessThan(0);
  });
  it("admissions and SNF keep their direction in every refit; SNF loses about three quarters", () => {
    const all = models.changes.gross.coefficients;
    for (const fit of Object.values(gross)) {
      expect(fit.coefficients.admissions.estimate).toBeLessThan(0);
      expect(fit.coefficients.snf_discharges.estimate).toBeLessThan(0);
    }
    const left =
      gross.without_outliers.coefficients.snf_discharges.estimate / all.snf_discharges.estimate;
    expect(left).toBeGreaterThan(0.2);
    expect(left).toBeLessThan(0.3);
  });
  it("a savings model explains little of a year it never saw; a spend model explains much", () => {
    expect(models.holdout_2025.gross.r2_out_of_sample).toBeLessThan(0.25);
    expect(models.holdout_2025.spend.r2_out_of_sample).toBeGreaterThan(0.5);
    const { in_range, every_aco } = models.joint_drivers.holdout_2025;
    expect(in_range.r2).toBeLessThan(0.25);
    expect(every_aco.r2).toBeLessThan(in_range.r2);
  });
  it("the link that held is the one that counts some of the same admissions", () => {
    const held = models.quality_measures.tests.filter((t) => t.holds_up);
    expect(held.map((t) => [t.column, t.outcome])).toEqual([["Measure_484", "admissions"]]);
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

  it("never sets a preset target worse than the ACO already does", () => {
    // Its 99.5 sits between peers at 99 and 101, so the interpolated 75th percentile is past it.
    const near = Array.from({ length: 11 }, (_, i) =>
      make(i, { value: { ...me.value, admissions: i < 3 ? 99 : 101 } }),
    );
    const s = standing(
      { ...me, value: { ...me.value, admissions: 99.5 } },
      near,
      metricOf("admissions"),
    )!;
    expect(s.percentile).toBeLessThan(75);
    expect(atPercentile(s, 75)).toBeGreaterThan(s.value);
    expect(presetRate(s, 75)).toBe(s.value);
    expect(presetRate(s, 90)).toBe(99);
    expect(presetRate(s, 50)).toBe(s.value);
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

  it("prices reaching the peers' top quarter, and never asks an ACO to get worse", () => {
    const ed = models.changes.spend.coefficients.ed_not_admitted;
    const observed = [grossModel(models.changes.gross)];
    const priced = all["2025"]!.filter((r) => !r.mid_year_termination)
      .slice(0, 40)
      .map((aco) => {
        const baseline = scenarioBaseline(aco);
        const own = toRow(aco, null, {}, null);
        // Peers run from 60% to 140% of its own rates, so the 75th percentile is better than it.
        const peers = Array.from({ length: 21 }, (_, i) => ({
          ...own,
          id: `P${i}`,
          value: Object.fromEntries(
            METRICS.map((m) => [m.key, (own.value[m.key] ?? 0) * (0.6 + 0.04 * i)]),
          ) as Row["value"],
        }));
        const worse = peers.filter((p) => p.value.admissions! > own.value.admissions!);
        return {
          reach: reachTopQuarter(own, peers, baseline, ed, observed)!,
          none: reachTopQuarter(own, worse, baseline, ed, observed)!,
          few: reachTopQuarter(own, peers.slice(0, 9), baseline, ed, observed),
        };
      });
    for (const p of priced) {
      expect(p.reach.net).toBeGreaterThanOrEqual(0);
      expect(p.reach.gaps.map((g) => g.change).every((c) => Math.abs(c + 0.2) < 0.02)).toBe(true);
      expect(p.none).toEqual({ net: 0, observed: null, gaps: [] });
      // The observed model is fit on admissions, SNF stays and ED visits, which all have gaps here.
      expect(p.reach.observed).not.toBeNull();
      expect(p.few).toBeNull();
    }
    expect(priced.some((p) => p.reach.net > 0)).toBe(true);
  });

  it("prices the peer median and the best tenth the same way, and a higher bar is worth more", () => {
    const ed = models.changes.spend.coefficients.ed_not_admitted;
    const observed = [grossModel(models.changes.gross)];
    for (const aco of all["2025"]!.filter((r) => !r.mid_year_termination).slice(0, 20)) {
      const baseline = scenarioBaseline(aco);
      const own = toRow(aco, null, {}, null);
      // Peers run from 60% to 140% of its own rates: their median is its own rate, their best
      // tenth (type 7 quantile of 21 values) is 68% of it.
      const peers = Array.from({ length: 21 }, (_, i) => ({
        ...own,
        id: `P${i}`,
        value: Object.fromEntries(
          METRICS.map((m) => [m.key, (own.value[m.key] ?? 0) * (0.6 + 0.04 * i)]),
        ) as Row["value"],
      }));
      const at = (p: 50 | 75 | 90) => reachPreset(own, peers, baseline, ed, observed, p)!;
      expect(at(75)).toEqual(reachTopQuarter(own, peers, baseline, ed, observed));
      expect(at(90).gaps.every((g) => Math.abs(g.change + 0.32) < 0.02)).toBe(true);
      expect(Math.abs(at(50).net)).toBeLessThan(1);
      expect(at(90).net).toBeGreaterThanOrEqual(at(75).net);
      expect(at(75).net).toBeGreaterThanOrEqual(at(50).net);
    }
  });

  it("takes the smaller upside, and none without a fair match on patients", () => {
    const big = { net: 9, observed: null, gaps: [] };
    const small = { net: 4, observed: null, gaps: [] };
    expect(fairReach(big, small)).toBe(small);
    expect(fairReach(small, big)).toBe(small);
    expect(fairReach(big, null)).toBeNull();
    expect(fairReach(null, small)).toBeNull();
  });

  it("prices matching the best of a group, and nothing for whoever already is", () => {
    const aco = all["2025"]!.find((r) => r.aco_id === "A1001")!;
    const mine = make(1, { id: "A1001" });
    mine.value = { ...mine.value, admissions: aco.admissions, snf_discharges: aco.snf_discharges };
    const leader = make(2, { id: "L" });
    leader.value = { ...mine.value, admissions: aco.admissions * 0.9 };
    const ed = models.changes.spend.coefficients.ed_not_admitted;
    const price = (me: Row) => matchBest(me, [mine, leader], scenarioBaseline(aco), ed, []);
    expect(price(mine).gaps.map((g) => [g.metric, g.best.id])).toEqual([["admissions", "L"]]);
    expect(price(mine).gaps[0]!.change).toBeCloseTo(-0.1);
    expect(price(mine).gaps[0]!.gross).toBeGreaterThan(0);
    expect(price(mine).net).toBeGreaterThan(0);
    expect(price(leader)).toEqual({ net: 0, gaps: [] });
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
