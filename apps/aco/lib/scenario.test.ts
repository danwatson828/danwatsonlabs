// Answers: docs/evals/aco-qa/questions.json, worked in Python from 42 CFR 425.605 and 425.610.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import y2022 from "../../../data/aco/json/2022.json";
import y2023 from "../../../data/aco/json/2023.json";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import models from "../../../data/aco/model_results.json";
import { grossModel } from "./baseline";
import { rowsOf } from "./rows";
import { scenarioReply } from "./scenario";
import type { AcoYear, Year } from "./types";

const EVALS = new URL("../../../docs/evals/aco-qa/", import.meta.url);
interface Question {
  id: string;
  type: string;
  tools: { arguments: Record<string, string | number> }[];
  numbers: { value: number }[];
}
const questions = (
  JSON.parse(readFileSync(new URL("questions.json", EVALS), "utf8")) as Question[]
).filter((q) => q.type === "scenario");

const years: Record<Year, AcoYear[]> = {
  2022: rowsOf(y2022) as unknown as AcoYear[],
  2023: rowsOf(y2023) as unknown as AcoYear[],
  2024: rowsOf(y2024) as unknown as AcoYear[],
  2025: rowsOf(y2025) as unknown as AcoYear[],
};
const data = {
  find: (id: string, year: Year) => years[year].find((r) => r.aco_id === id),
  ed: models.changes.spend.coefficients.ed_not_admitted,
  observed: [
    grossModel(models.changes.gross),
    grossModel(models.sensitivity.gross.without_outliers),
  ],
};
const ask = (query: string) => scenarioReply(new URLSearchParams(query), data);
/** The query services/api sends: sorted, so it is also the key in scenarios.json. */
const queryOf = ({ arguments: a }: Question["tools"][number]) => {
  const { aco_id, period, ...levers } = a;
  const all = { aco: aco_id!, year: period!, ...levers };
  return Object.entries(all)
    .sort(([x], [y]) => (x < y ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
};

describe("the answer key", () => {
  it("has scenario questions", () => expect(questions.length).toBeGreaterThan(10));

  it.each(questions.map((q) => [q.id, q] as const))("%s", (_, q) => {
    const { status, body } = ask(queryOf(q.tools[0]!));
    expect(status).toBe(200);
    const [net, change] = q.numbers.map((n) => n.value);
    // The reply is rounded to the cent.
    expect(Math.abs((body.net as number) - net!)).toBeLessThan(0.01);
    expect(Math.abs((body.change as number) - change!)).toBeLessThan(0.01);
  });

  // The API's tests and the grader read this file instead of calling the route.
  // After a change on purpose: pnpm --filter @dwl/aco test -u
  it("matches the committed engine results, which the API's tests use", async () => {
    const path = new URL("scenarios.json", EVALS);
    const kept = existsSync(path)
      ? Object.keys(JSON.parse(readFileSync(path, "utf8")) as object)
      : [];
    const keys = [...new Set([...kept, ...questions.map((q) => queryOf(q.tools[0]!))])].sort();
    const now = Object.fromEntries(keys.map((k) => [k, ask(k).body]));
    await expect(`${JSON.stringify(now, null, 2)}\n`).toMatchFileSnapshot(path.pathname);
  });
});

describe("requests", () => {
  const code = (query: string) => {
    const { status, body } = ask(query);
    return [status, (body.error as { code: string }).code];
  };

  it.each([
    ["aco=A0000&year=2025&admissions=-0.1", 404, "unknown_aco"],
    ["year=2025&admissions=-0.1", 404, "unknown_aco"],
    ["aco=A1001&year=2021&admissions=-0.1", 400, "unsupported_year"],
    ["aco=A3677&year=2025&admissions=-0.1", 422, "left_mid_year"],
    ["aco=A1063&year=2025&risk_score=0.01", 422, "risk_not_available"],
    ["aco=A1001&year=2025", 400, "bad_request"],
    ["aco=A1001&year=2025&admission=-0.1", 400, "bad_request"],
    ["aco=A1001&year=2025&admissions=-0.1&admissions=-0.2", 400, "bad_request"],
    ["aco=A1001&year=2025&admissions=-2", 400, "bad_request"],
    ["aco=A1001&year=2025&admissions=", 400, "bad_request"],
    ["aco=A1001&year=2025&admissions=NaN", 400, "bad_request"],
    ["aco=A1001&year=2025&program_cost=Infinity", 400, "bad_request"],
    ["aco=A1001&year=2025&program_cost=1e300", 400, "bad_request"],
    ["aco=A1001&year=2025&program_cost=-5", 400, "bad_request"],
    ["aco=A1001&year=2025&quality_score=101", 400, "bad_request"],
    ["aco=A1001&year=2025&quality_standard=great", 400, "bad_request"],
    ["aco=A1001&year=2022&quality_standard=alternative", 400, "bad_request"],
  ])("%s is refused", (query, status, name) => {
    expect(code(query)).toEqual([status, name]);
  });

  it("is the same every time, and says what it read", () => {
    const query = "aco=A1001&year=2025&admissions=-0.1&quality_standard=met";
    expect(ask(query)).toEqual(ask(query));
    expect(ask(query).body.levers).toEqual({ admissions: -0.1, quality_standard: "met" });
  });
});

// PRD evals: "scenario monotonicity".
describe("every ACO in PY2025", () => {
  const whole = years[2025].filter((r) => !r.mid_year_termination);

  it("never loses by using less, or gains by using more", () => {
    for (const r of whole) {
      for (const lever of ["admissions", "snf_stays", "ed_visits"]) {
        const less = ask(`aco=${r.aco_id}&year=2025&${lever}=-0.05`).body;
        const more = ask(`aco=${r.aco_id}&year=2025&${lever}=0.05`).body;
        expect(less.change, `${r.aco_id} ${lever}`).toBeGreaterThanOrEqual(0);
        expect(more.change, `${r.aco_id} ${lever}`).toBeLessThanOrEqual(0);
        expect(less.low as number).toBeLessThanOrEqual(less.high as number);
      }
    }
  }, 60_000);
});
