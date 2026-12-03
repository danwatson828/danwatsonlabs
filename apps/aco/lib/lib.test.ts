import { calculatePayment, applyRiskCap } from "@dwl/mssp-rules";
import { describe, expect, it } from "vitest";
import y2022 from "../../../data/aco/json/2022.json";
import y2023 from "../../../data/aco/json/2023.json";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import models from "../../../data/aco/model_results.json";
import { engineMatches, grossModel, paymentInput, riskProfile } from "./baseline";
import { compactDollars, dollars, percent } from "./format";
import { gaps, median, peersOf } from "./peers";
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
  it("sizes gaps in dollars per year", () => {
    const inpatient = gaps(aco, [{ ...aco, spend_inpatient: aco.spend_inpatient - 10 }]).spend.find(
      (g) => g.label === "Inpatient",
    )!;
    expect(inpatient.dollars).toBeCloseTo(10 * aco.person_years, 4);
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
  const file = {
    aco_id: ["A1", "A2", "A3"],
    CAHPS_1: [90, 80, 70],
    QualityID_001_eCQM: [30, 20, null],
    QualityID_001_MedicareCQM: [null, 5, 9],
  };

  it("splits the collection type from the measure", () => {
    expect(splitColumn("QualityID_001_MedicareCQM")).toEqual({
      measure: "QualityID_001",
      collection: "Medicare CQM",
    });
    expect(splitColumn("CAHPS_11")).toEqual({ measure: "CAHPS_11", collection: null });
  });

  it("compares only with ACOs reporting the same way, and knows which direction is better", () => {
    const rows = qualityTable(file, "A1", info);
    expect(rows.map((r) => [r.column, r.median, r.reporting, r.better])).toEqual([
      ["CAHPS_1", 80, 3, true],
      ["QualityID_001_eCQM", 25, 2, false],
    ]);
  });

  it("calls a tie neither better nor worse, and has nothing for an unknown ACO", () => {
    expect(qualityTable(file, "A2", info)[0]!.better).toBeNull();
    expect(qualityTable(file, "nope", info)).toEqual([]);
  });
});
