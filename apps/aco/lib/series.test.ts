import { describe, expect, it } from "vitest";
import { periodLabel, summarize, type SeriesPoint } from "./series";

const pt = (period: string, value: number | null, typical: number | null = null): SeriesPoint => ({
  period,
  label: periodLabel(period),
  value,
  typical,
});

describe("summarize", () => {
  const run = [
    pt("2021", 0.02, 0.03),
    pt("2022", null, 0.03),
    pt("2023", 0.06, 0.04),
    pt("2024", 0.01, 0.04),
    pt("2025", 0.05, 0.04),
  ];

  it("finds the best, worst and last two years, skipping gaps", () => {
    const s = summarize(run, "higher");
    expect(s.years).toBe(4);
    expect(s.best?.period).toBe("2023");
    expect(s.worst?.period).toBe("2024");
    expect(s.latest?.period).toBe("2025");
    expect(s.previous?.period).toBe("2024");
  });

  it("counts years it beat the typical ACO, the right way round", () => {
    expect(summarize(run, "higher")).toMatchObject({ beatTypical: 2, compared: 4 });
    expect(summarize(run, "lower")).toMatchObject({ beatTypical: 2, compared: 4 });
    expect(summarize(run, "lower").best?.period).toBe("2024");
  });

  it("names no best or worst when neither direction is better", () => {
    const s = summarize(run, null);
    expect(s.best).toBeNull();
    expect(s.worst).toBeNull();
    expect(s.beatTypical).toBe(0);
  });

  it("stops at the year being viewed, so a past page doesn't know the future", () => {
    const s = summarize(run, "higher", "2023");
    expect(s.latest?.period).toBe("2023");
    expect(s.years).toBe(2);
  });

  it("has no worst with a single year", () => {
    const s = summarize([pt("2025", 0.03)], "higher");
    expect(s.best?.period).toBe("2025");
    expect(s.worst).toBeNull();
    expect(s.previous).toBeNull();
  });
});

describe("periodLabel", () => {
  it("tells the two 2019 periods apart", () => {
    expect(periodLabel("2019")).toBe("2019, from Jan");
    expect(periodLabel("2019A")).toBe("2019, from July");
    expect(periodLabel("2024")).toBe("2024");
  });
});
