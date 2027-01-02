import { describe, expect, it } from "vitest";
import file from "../../../data/aco/renewal.json";
import y2023 from "../../../data/aco/json/2023.json";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import { rowsOf } from "./rows";
import type { AcoYear } from "./types";
import { beats, priceOptions, renewalOf, type RenewalFile } from "./renewal";

// data.ts is server-only, so the files are read directly.
const YEARS = [y2023, y2024, y2025].map((f) => rowsOf(f) as unknown as AcoYear[]);
const now = YEARS[2]!;
const history = (id: string) => YEARS.flatMap((rows) => rows.filter((r) => r.aco_id === id));
const own = { minimumSavingsRate: 0, programCost: 0 };
const all = now.flatMap((r) => {
  const x = renewalOf(history(r.aco_id), file as RenewalFile);
  return x ? [{ r, x, priced: priceOptions(x, own) }] : [];
});

describe("what each ACO could sign next", () => {
  it("covers every ACO with a full 2025", () => {
    expect(all.length).toBe(now.filter((r) => !r.mid_year_termination).length);
  });
  it("every test the figures rest on passed", () => {
    for (const m of Object.values(file.models))
      expect(Object.values(m.test.passes).every(Boolean)).toBe(true);
  });
  it("offers staying only while the agreement lasts", () => {
    for (const { r, x } of all) {
      const start = Number(r.current_start_date.slice(0, 4));
      expect(x.year, r.aco_id).toBe(start === 2022 ? 2027 : 2028);
      expect(
        x.options.some((o) => o.key === "stay"),
        r.aco_id,
      ).toBe(start >= 2024);
    }
  });
  it("offers ENHANCED only to ACOs with 5,000 people", () => {
    for (const { r, x } of all)
      expect(x.options.some((o) => o.key === "enhanced")).toBe(r.assigned_beneficiaries >= 5000);
  });
  it("keeps every figure in order and under its contract's cap", () => {
    for (const { r, priced } of all)
      for (const p of priced) {
        expect(p.low, r.aco_id).toBeLessThanOrEqual(p.expected);
        expect(p.expected, r.aco_id).toBeLessThanOrEqual(p.high + 1e6);
        expect(-p.low, r.aco_id).toBeLessThanOrEqual(p.mostOwed + 1);
        expect(Number.isFinite(p.adjustment), r.aco_id).toBe(true);
      }
  });
  it("a one-sided contract never owes", () => {
    for (const { priced } of all)
      for (const p of priced)
        if (p.option.track === "BASIC_A" || p.option.track === "BASIC_B") expect(p.owes).toBe(0);
  });
  it("prices Level E and ENHANCED on the same years", () => {
    const { priced } = all.find((a) => a.priced.length === 3)!;
    const [, e, enhanced] = priced;
    expect(beats(enhanced!, e!)).toBeGreaterThan(0.5);
    expect(beats(e!, e!)).toBe(0);
  });
});

it("program-wide figures quoted in docs/methods/aco-renewal.md", () => {
  const both = all.flatMap(({ priced }) => {
    const e = priced.find((p) => p.option.key === "level_e")!;
    const n = priced.find((p) => p.option.key === "enhanced");
    return n ? [{ e, n }] : [];
  });
  const stay = all.flatMap(({ priced }) => {
    const s = priced.find((p) => p.option.key === "stay");
    return s
      ? [{ s, best: Math.max(...priced.filter((p) => p !== s).map((p) => p.expected)) }]
      : [];
  });
  const share = (n: number, of: number) => Math.round((100 * n) / of);
  expect([both.length, stay.length]).toEqual([454, 332]);
  expect(share(both.filter(({ e, n }) => n.expected > e.expected).length, both.length)).toBe(100);
  expect(share(both.filter(({ e, n }) => n.low < e.low).length, both.length)).toBe(54);
  expect(share(stay.filter(({ s, best }) => s.expected > best).length, stay.length)).toBe(54);
});
