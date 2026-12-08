import { readFileSync } from "node:fs";
import { calculatePayment } from "@dwl/mssp-rules";
import { describe, expect, it, vi } from "vitest";
import { engineMatches, paymentInput } from "./baseline";
import { marketProof } from "./case-mix";
import { acosIn, caseMixOf, listRows, models } from "./data";
import { compactDollars, count, percent } from "./format";
import { median } from "./peers";
import { YEARS } from "./types";

vi.mock("server-only", () => ({}));

// The case study is prose on another site. Its numbers come from here, so they are checked here.
const text = readFileSync(
  new URL("../../web/content/projects/aco.mdx", import.meta.url),
  "utf8",
).replace(/\s+/g, " ");
const says = (claim: string) => expect(text).toContain(claim);
const NAMES: Record<string, string> = {
  percent_dual: "share dually eligible",
  risk_ratio_aged_nondual: "risk score growth",
  low_revenue: "being low revenue",
  primary_care_visits: "primary care visits",
};

describe("the case study's numbers", () => {
  it("counts ACO-years the engine matches", () => {
    const all = YEARS.flatMap((y) => acosIn(y));
    const matched = all.filter((r) =>
      engineMatches(r.earned_savings_loss, calculatePayment(paymentInput(r)).netSavings),
    );
    says(
      `replays ${count(all.length)} published ACO-years and matches CMS on ${count(matched.length)} of them`,
    );
  });
  it("counts ACOs with no fair match", () => {
    const year = YEARS[0];
    const acos = acosIn(year);
    const none = acos.filter((r) => caseMixOf(r.aco_id, year).similar === null).length;
    says(`${none} of ${acos.length} ACOs in PY${year} have no fair match`);
  });
  it("gives the median upside and its reality check", () => {
    const rows = listRows(YEARS[0]);
    const middle = (key: "upside" | "upside_observed") =>
      compactDollars(median(rows.flatMap((r) => r[key] ?? []))!);
    says(`takes ${middle("upside")} down to ${middle("upside_observed")}`);
  });
  it("reports the returning-care test as it came out", () => {
    const { assumed, levers } = models.returning_care;
    says(`${percent(assumed.base, 0)} of avoided hospital and SNF spend`);
    for (const lever of Object.values(levers)) {
      says(`${lever.n.toLocaleString("en-US")} year-to-year county changes`);
      expect(Object.values(lever.rules)).toContain(false);
      expect(lever.range).toEqual(assumed);
    }
  });
  it("reports how often ACOs behind caught up", () => {
    const { levers, every_lever } = models.gap_closing;
    const one = every_lever.horizons["1"];
    says(`A year on, ${one.reached} of ${count(one.followed)} were at the top quarter`);
    expect(one.reached / one.followed).toBeLessThan(one.beyond_chance.backward_reached_share);
    const shares = Object.values(levers).flatMap((l) =>
      Object.values(l.horizons).map((h) => h.reached_share),
    );
    says(`${percent(Math.min(...shares), 0)} to ${percent(Math.max(...shares), 0)} get there`);
    for (const l of Object.values(levers)) {
      for (const h of Object.values(l.horizons)) {
        const [low, high] = h.beyond_chance.reached_ci;
        expect(low! < 0 && high! > 0).toBe(true);
      }
    }
  });
  it("counts quality tests", () => {
    const { tests, n_tests } = models.quality_measures;
    const firm = tests.filter((t) => t.detectable && t.trimmed_detectable);
    says(`${firm.length} of ${n_tests} quality tests`);
    expect(tests.filter((t) => t.holds_up)).toHaveLength(1);
  });
  it("names the drivers that hold in the joint model, and how little they explain", () => {
    const holds = models.joint_drivers.drivers.filter((d) => d.verdict === "holds");
    expect(holds.map((d) => NAMES[d.driver]).sort()).toEqual(Object.values(NAMES).sort());
    for (const name of Object.values(NAMES)) says(name);
    const { in_range, every_aco } = models.joint_drivers.holdout_2025;
    says(
      `the ten explain ${percent(in_range.r2, 0)} of the differences between ACOs in the usual range in PY2025, and ${percent(every_aco.r2, 0)} across all of them`,
    );
  });
  it("says which local market measures passed, and how narrowly two failed", () => {
    const { measures, ownShare } = marketProof;
    // Part 1's five, then part 2's five settings under the same rules.
    expect(measures).toHaveLength(10);
    expect(measures.every((m) => Object.values(m.result.rules).every(Boolean))).toBe(true);
    expect(measures.slice(0, 5).filter((m) => m.result.shown)).toHaveLength(3);
    expect(measures.filter((m) => m.result.shown)).toHaveLength(7);
    const kept = (k: string) => {
      const r = measures.find((m) => m.key === k)!.result;
      return (r.slope_without_itself.estimate / r.slope.estimate).toFixed(3);
    };
    says(`a median ${percent(ownShare, 0)} of its counties`);
    says(`ED visits at ${kept("ed_visits")} and total spend at ${kept("spend_total")}`);
  });
});
