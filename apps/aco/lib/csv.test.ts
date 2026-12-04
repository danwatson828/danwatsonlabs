import { describe, expect, it } from "vitest";
import { listCsv, toCsv } from "./csv";
import type { ListRow } from "./types";

const row: ListRow = {
  aco_id: "A1",
  aco_name: 'Care, "Better" LLC',
  track: "BASIC_E",
  risk_model: "two_sided",
  revenue_category: "low",
  service_area_states: ["MA", "NH"],
  assigned_beneficiaries: 7930,
  savings_rate: 0.0567,
  benchmark_minus_expenditure: -7400000.5,
  earned_savings_loss: 0,
  quality_score: 82.9,
  met_quality_standard: true,
  upside: null,
  upside_observed: null,
  upside_lever: null,
  rates: [],
};

describe("csv", () => {
  it("quotes what needs it and leaves missing values empty, not zero", () => {
    expect(
      toCsv([
        ["a", "b"],
        ['x, "y"', null],
        ["line\nbreak", 0],
      ]),
    ).toBe('a,b\r\n"x, ""y""",\r\n"line\nbreak",0\r\n');
  });
  it("stops text from running as a formula in a spreadsheet, and leaves negative numbers alone", () => {
    expect(toCsv([["=1+1", "@x", "+x", "-x", -5]])).toBe("'=1+1,'@x,'+x,'-x,-5\r\n");
  });
  it("names the source file and year on every row", () => {
    const [head, first] = listCsv([row], 2025).trimEnd().split("\r\n");
    const keys = head!.split(",");
    expect(keys.at(-1)).toBe("source");
    expect(keys.at(-2)).toBe("performance_year");
    expect(first!.endsWith(",2025,CMS results_2025.csv; upside modeled")).toBe(true);
    expect(
      first!.startsWith('A1,"Care, ""Better"" LLC",BASIC_E,two_sided,low,MA NH,7930,0.0567,'),
    ).toBe(true);
  });
});
