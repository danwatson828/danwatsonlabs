import type { ListRow, Year } from "./types";

type Cell = string | number | boolean | null;

/** RFC 4180. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function toCsv(rows: Cell[][]): string {
  const cell = (v: Cell) => {
    if (v === null) return "";
    if (typeof v !== "string") return String(v);
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return rows.map((r) => `${r.map(cell).join(",")}\r\n`).join("");
}

/** Money in dollars, rates as fractions, quality 0 to 100. */
const COLUMNS: [string, (r: ListRow) => Cell][] = [
  ["aco_id", (r) => r.aco_id],
  ["aco_name", (r) => r.aco_name],
  ["track", (r) => r.track],
  ["risk_model", (r) => r.risk_model],
  ["revenue_category", (r) => r.revenue_category],
  ["service_area_states", (r) => r.service_area_states?.join(" ") ?? null],
  ["assigned_beneficiaries", (r) => r.assigned_beneficiaries],
  ["savings_rate", (r) => r.savings_rate],
  ["gross_savings", (r) => r.benchmark_minus_expenditure],
  ["earned_savings_loss", (r) => r.earned_savings_loss],
  ["quality_score", (r) => r.quality_score],
  ["met_quality_standard", (r) => r.met_quality_standard],
  ["modeled_upside", (r) => r.upside],
  ["modeled_upside_reality_check", (r) => r.upside_observed],
  ["largest_lever", (r) => r.upside_lever],
];

export const listCsv = (rows: ListRow[], year: Year): string =>
  toCsv([
    [...COLUMNS.map(([name]) => name), "performance_year", "source"],
    ...rows.map((r) => [
      ...COLUMNS.map(([, of]) => of(r)),
      year,
      `CMS results_${year}.csv; upside modeled`,
    ]),
  ]);
