// Replays every PY2022–25 ACO in data/aco through the engine and compares it with CMS's payment.
import { describe, expect, it } from "vitest";
import y2022 from "../../../data/aco/json/2022.json";
import y2023 from "../../../data/aco/json/2023.json";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import { calculatePayment } from "./payment";
import type { PaymentInput, Track } from "./types";

type Cell = string | number | boolean | null;
type Columns = Record<string, Cell[]>;

function rows(file: unknown): Record<string, Cell>[] {
  const cols = file as Columns;
  return cols.aco_id!.map((_, i) =>
    Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, v[i] ?? null])),
  );
}

function toInput(r: Record<string, Cell>): PaymentInput {
  return {
    performanceYear: r.performance_year as PaymentInput["performanceYear"],
    track: r.track as Track,
    benchmark: r.benchmark_total as number,
    expenditure: r.expenditure_total as number,
    minimumSavingsRate: r.minimum_savings_rate as number,
    quality: {
      standard: r.met_quality_standard
        ? "met"
        : r.met_alternative_standard
          ? "alternative"
          : "not_met",
      score: r.quality_score as number,
    },
    assignedBeneficiaries: r.assigned_beneficiaries as number,
    lowRevenue: r.revenue_category === "low",
    agreementStart: r.current_start_date as string,
    guardrail: r.guardrail === true,
  };
}

/**
 * ACOs whose published loss is below the benchmark limit and below rate × loss. Participant revenue
 * is not public, so the revenue-based limit (425.605(d)(1)(iii)–(v)) is the likely, unproven cause.
 */
const LIKELY_REVENUE_LIMITED: Record<number, string[]> = {
  2022: ["A1070"],
  2023: ["A1241", "A4627", "A5293"],
  2025: ["A4924"],
};
/** Left the program mid-year, so CMS paid nothing (425.221). Not modelled. */
const TERMINATED: Record<number, string[]> = { 2022: ["A1080"] };

/** CMS publishes the disaster reduction in dollars, so add it back to compare before relief. */
const beforeRelief = (r: Record<string, Cell>) =>
  (r.earned_savings_loss as number) +
  ((r.generated_savings_loss as number) < 0 ? (r.disaster_adjustment as number) : 0);

describe.each([
  [2022, y2022],
  [2023, y2023],
  [2024, y2024],
  [2025, y2025],
])("PY%d", (year, file) => {
  const all = rows(file).map((r) => ({ r, out: calculatePayment(toInput(r)) }));

  const misses = all
    .filter(({ r, out }) => {
      const actual = beforeRelief(r);
      return Math.abs(out.netSavings - actual) > Math.max(100, 0.005 * Math.abs(actual));
    })
    .map(({ r, out }) => ({
      id: r.aco_id,
      track: r.track,
      rate: r.savings_rate,
      msr: r.minimum_savings_rate,
      terminated: r.mid_year_termination,
      cms: beforeRelief(r),
      engine: Math.round(out.netSavings),
      rule: out.rule,
      basis: out.lossLimitBasis,
    }));

  it("matches CMS for every ACO but the named exceptions", () => {
    const known = [...(LIKELY_REVENUE_LIMITED[year] ?? []), ...(TERMINATED[year] ?? [])];
    expect(misses.map((m) => m.id).sort()).toEqual(known.sort());
  });

  it("overstates losses only where the result warns that revenue is missing", () => {
    for (const id of LIKELY_REVENUE_LIMITED[year] ?? []) {
      const m = misses.find((x) => x.id === id)!;
      expect(m.basis).toBe("benchmark_only");
      expect(m.engine).toBeLessThan(m.cms);
    }
  });

  it("reproduces CMS's rates", () => {
    for (const { r, out } of all) {
      if (out.outcome === "none") continue;
      const published = out.outcome === "earned" ? r.final_sharing_rate : r.final_loss_rate;
      if (typeof published === "number")
        expect(out.rate, String(r.aco_id)).toBeCloseTo(published, 3);
    }
  });
});
