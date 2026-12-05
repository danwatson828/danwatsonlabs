import { describe, expect, it } from "vitest";
import { LEAGUE_2026_27 as L, stretchWaived } from "./index";

// Stretch provision: Art. VII §7(d)(6)(i)(A)–(B), (iii)(A). docs/cba/waivers-and-stretch.md.

describe("stretchWaived", () => {
  it("July 1–Aug 31: all remaining salary spread over 2 × seasons + 1 (§7(d)(6)(i)(B))", () => {
    const r = stretchWaived({ remaining: [30_000_000, 30_000_000], when: "offseason" }, L);
    expect(r.allowed).toBe(true);
    expect(r.schedule).toHaveLength(5);
    expect(r.schedule.every((s) => s === 12_000_000)).toBe(true);
    expect(r.rule).toBe("Art. VII §7(d)(6)(i)(B)");
  });

  it("Sept 1–June 30: this season stays; later seasons spread over 2 × n + 1 (§7(d)(6)(i)(A))", () => {
    const r = stretchWaived({ remaining: [20_000_000, 21_000_000, 22_000_000], when: "season" }, L);
    expect(r.allowed).toBe(true);
    expect(r.schedule[0]).toBe(20_000_000);
    expect(r.schedule.slice(1)).toEqual(Array(5).fill(8_600_000));
  });

  it("can't stretch during the contract's final season (terminated after the Sept 1 before it)", () => {
    const r = stretchWaived({ remaining: [10_000_000], when: "season" }, L);
    expect(r.allowed).toBe(false);
    expect(r.schedule).toEqual([10_000_000]);
  });

  it("can stretch a final season if waived July 1–Aug 31 before it: three years", () => {
    const r = stretchWaived({ remaining: [9_000_000], when: "offseason" }, L);
    expect(r.schedule).toEqual([3_000_000, 3_000_000, 3_000_000]);
  });

  it("is refused if waived players would pass 15% of the cap in a future year (§7(d)(6)(iii)(A))", () => {
    // 15% of $164,961,000 = $24,744,150.
    const r = stretchWaived(
      {
        remaining: [30_000_000, 30_000_000],
        when: "offseason",
        existingDeadMoney: [0, 14_000_000],
      },
      L,
    );
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/15%/);
  });
});
