/**
 * Care use, spending, population and network figures. Definitions: CMS PY2024 data dictionary
 * (UPDATE-DD-Medicare_SSP-PY_Financial_and_Quality_Results_2024_Rerun_20250925.pdf), pp. 18-25.
 */
import { describe, expect, it } from "vitest";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import {
  CARE_METRICS,
  careMetric,
  careStat,
  GROUPS,
  NETWORK,
  networkKind,
  POPULATION,
  riskScore,
  showCare,
  spendMix,
  SPEND_PARTS,
} from "./care";
import { rowsOf } from "./rows";
import type { AcoYear } from "./types";

const rows2025 = rowsOf(y2025) as AcoYear[];
const rows2024 = rowsOf(y2024) as AcoYear[];
const pbaco = rows2025.find((r) => r.aco_id === "A1001")!;
const none = { readmissions: null, uamcc: null };

describe("care metrics", () => {
  it("has unique keys, and every group has metrics", () => {
    expect(new Set(CARE_METRICS.map((m) => m.key)).size).toBe(CARE_METRICS.length);
    for (const g of GROUPS) expect(CARE_METRICS.some((m) => m.group === g.key)).toBe(true);
  });

  it("reads every results-file figure for a real ACO", () => {
    const fromResults = CARE_METRICS.filter((m) => !["readmissions", "uamcc"].includes(m.key));
    for (const m of fromResults) expect(m.of(pbaco, none), m.key).not.toBeNull();
  });

  it("takes readmissions and the chronic-conditions rate from the quality file", () => {
    const q = { readmissions: 15.2, uamcc: 33.1 };
    expect(careMetric("readmissions").of(pbaco, q)).toBe(15.2);
    expect(careMetric("uamcc").of(pbaco, q)).toBe(33.1);
  });

  it("counts ER visits sent home as all visits less those admitted (dictionary p.22)", () => {
    const r = { ...pbaco, ed_visits: 600, ed_visits_admitted: 180 } as AcoYear;
    expect(careMetric("ed_not_admitted").of(r, none)).toBe(420);
    expect(careMetric("ed_admit_share").of(r, none)).toBeCloseTo(0.3);
  });

  it("splits primary care four ways that add to the total, for every 2025 ACO", () => {
    const parts = [
      "primary_care_visits",
      "primary_care_np_pa",
      "primary_care_specialist",
      "primary_care_fqhc_rhc",
    ];
    for (const r of rows2025) {
      const total = careMetric("primary_care_services").of(r, none);
      if (total === null) continue;
      const known = parts.map((k) => careMetric(k).of(r, none));
      const sum = known.reduce<number>((t, v) => t + (v ?? 0), 0);
      // CMS blanks a cell of 1 to 10; then the parts it did publish can't pass the total.
      if (known.includes(null)) expect(sum).toBeLessThanOrEqual(total + 1);
      else expect(Math.abs(sum - total)).toBeLessThanOrEqual(total * 0.001 + 1);
    }
  });

  it("warns on Measure_484 only for tracks CMS names", () => {
    const m = careMetric("uamcc");
    expect(m.caveat!({ ...pbaco, track: "ENHANCED" } as AcoYear)).toMatch(/may not represent/);
    expect(m.caveat!({ ...pbaco, track: "BASIC_E" } as AcoYear)).toMatch(/may not represent/);
    expect(m.caveat!({ ...pbaco, track: "BASIC_C" } as AcoYear)).toBeNull();
  });

  it("formats each kind of figure", () => {
    expect(showCare("rate", 1234.4)).toBe("1,234");
    expect(showCare("share", 0.304)).toBe("30%");
    expect(showCare("percent", 15.23)).toBe("15.2%");
    expect(showCare("dollars", 14250.2)).toBe("$14,250");
    expect(showCare("days", 24.06)).toBe("24.1");
  });
});

describe("careStat", () => {
  const others = Array.from({ length: 20 }, (_, i) => 100 + i * 10); // 100..290

  it("puts the lowest value at the top when lower is better", () => {
    const s = careStat(90, others, "lower");
    expect(s.percentile).toBe(100);
    expect(s.median).toBe(195);
    expect(s.vsMedian).toBeCloseTo(90 / 195 - 1);
  });

  it("puts the highest value at the top when higher is better", () => {
    expect(careStat(300, others, "higher").percentile).toBe(100);
    expect(careStat(300, others, "lower").percentile).toBe(0);
  });

  it("reports the share below it when neither direction is better", () => {
    expect(careStat(195, others, null).percentile).toBe(50);
  });

  it("gives no standing against fewer than ten others", () => {
    const s = careStat(100, others.slice(0, 9), "lower");
    expect(s.percentile).toBeNull();
    expect(s.median).toBeNull();
    expect(s.n).toBe(9);
  });

  it("ignores others with no figure", () => {
    expect(careStat(100, [...others, null, null], "lower").n).toBe(20);
  });
});

describe("spending by setting", () => {
  it("leaves ambulance out: it is inside Part B (dictionary p.20)", () => {
    expect(SPEND_PARTS.map((p) => p.field)).not.toContain("CapAnn_AmbPay");
    expect(SPEND_PARTS).toHaveLength(7);
  });

  it("adds to within truncation of total spending per person, for every 2025 ACO", () => {
    for (const r of rows2025) {
      const total = r.expenditure_total / r.person_years;
      const parts = spendMix(r, []).reduce((t, p) => t + (p.value ?? 0), 0);
      if (total > 0) expect(parts / total).toBeGreaterThan(0.95);
      if (total > 0) expect(parts / total).toBeLessThan(1.07);
    }
  });

  it("gives the median of the others for each setting", () => {
    const mix = spendMix(pbaco, rows2025);
    const values = rows2025.map((r) => r.spend_snf).sort((a, b) => a - b);
    const mid = values.length / 2;
    expect(mix.find((p) => p.key === "spend_snf")!.typical).toBeCloseTo(
      (values[mid - 1]! + values[mid]!) / 2,
    );
  });
});

describe("who it serves", () => {
  it("has age, sex and race shares that each add to one, for every 2024 and 2025 ACO", () => {
    for (const r of [...rows2024, ...rows2025]) {
      for (const g of ["Age", "Sex", "Race and ethnicity"] as const) {
        const shares = POPULATION.filter((p) => p.group === g).map((p) => p.of(r));
        const total = shares.reduce<number>((t, v) => t + (v ?? 0), 0);
        // CMS blanks a group of 1 to 10, and sometimes a second group so the first can't be
        // worked out by subtraction (cell size policy, dictionary p.31). Then only the published
        // groups are checked, and they can't pass the whole.
        if (shares.includes(null)) expect(total, `${r.aco_id} ${g}`).toBeLessThanOrEqual(1.001);
        else expect(total, `${r.aco_id} ${g}`).toBeCloseTo(1, 3);
      }
    }
  });

  it("weights each enrollment type's risk score by its person-years", () => {
    const r = {
      ...pbaco,
      person_years_esrd: 0,
      person_years_dis: 100,
      person_years_agdu: 100,
      person_years_agnd: 800,
      hcc_esrd_py: null,
      hcc_dis_py: 1.2,
      hcc_agdu_py: 1.1,
      hcc_agnd_py: 0.9,
    } as AcoYear;
    expect(riskScore(r)).toBeCloseTo((120 + 110 + 720) / 1000);
  });

  it("has no risk score where a type with people has no score", () => {
    const r = { ...pbaco, person_years_dis: 50, hcc_dis_py: null } as AcoYear;
    expect(riskScore(r)).toBeNull();
  });

  it("puts the typical 2025 ACO near the national level of 1.0", () => {
    const scores = rows2025.flatMap((r) => riskScore(r) ?? []).sort((a, b) => a - b);
    const mid = scores[Math.floor(scores.length / 2)]!;
    expect(mid).toBeGreaterThan(0.85);
    expect(mid).toBeLessThan(1.15);
  });
});

describe("its network", () => {
  it("reads clinician and site counts, and ratios that need a doctor to divide by", () => {
    for (const f of NETWORK) expect(f.of(pbaco), f.key).not.toBeNull();
    const none = { ...pbaco, clinicians_pcp: 0 } as AcoYear;
    expect(NETWORK.find((f) => f.key === "people_per_pcp")!.of(none)).toBeNull();
  });

  it("calls a network hospital-led when any hospital takes part", () => {
    expect(
      networkKind({
        ...pbaco,
        hospitals: 0,
        critical_access_hospitals: 0,
        eta_hospitals: 0,
      } as AcoYear),
    ).toBe("physician");
    expect(
      networkKind({
        ...pbaco,
        hospitals: 0,
        critical_access_hospitals: 1,
        eta_hospitals: 0,
      } as AcoYear),
    ).toBe("hospital");
  });
});
