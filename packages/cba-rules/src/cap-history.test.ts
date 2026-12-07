import { describe, expect, it } from "vitest";
import { CAP_BY_SEASON, recentCapGrowth } from "./cap-history";

// Cap growth assumed for later seasons: the average yearly rise over the last few published caps.
// docs/cba/cap-and-tax.md T6 (growth is a scenario input; this is its default).

describe("recentCapGrowth", () => {
  it("is the compound yearly rise over the last three caps", () => {
    // 2023-24 $136,021,000 → 2026-27 $164,961,000 over three years.
    expect(recentCapGrowth(3)).toBeCloseTo((164_961_000 / 136_021_000) ** (1 / 3) - 1, 10);
    expect(recentCapGrowth(3)).toBeCloseTo(0.066, 3);
  });

  it("over one year is that year's rise", () => {
    expect(recentCapGrowth(1)).toBeCloseTo(
      CAP_BY_SEASON["2026-27"]! / CAP_BY_SEASON["2025-26"]! - 1,
      10,
    );
  });

  it("can't reach past the history it has", () => {
    expect(() => recentCapGrowth(10)).toThrow();
  });
});
