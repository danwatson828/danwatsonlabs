import { describe, expect, it } from "vitest";
import { daysBetween, KEY_DATES_2026_27, LEAGUE_2026_27, seasonPhase, upcoming } from "./index";

// Dates: NBA.com key dates (updated Dec 7, 2026). Rules: docs/cba/trade-rules.md D1, C1, D6;
// docs/cba/cap-and-tax.md (tax set at the last regular-season game).

describe("daysBetween", () => {
  it("counts calendar days (Art. XLII §2)", () => {
    expect(daysBetween("2026-12-07", "2027-02-11")).toBe(66);
    expect(daysBetween("2027-02-11", "2027-02-11")).toBe(0);
    expect(daysBetween("2027-02-12", "2027-02-11")).toBe(-1);
  });
});

describe("2026-27 key dates", () => {
  it("are in order, each once", () => {
    const dates = KEY_DATES_2026_27.map((d) => d.date);
    expect(dates).toEqual([...dates].sort());
    const ids = KEY_DATES_2026_27.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("put the deadline where the league year does", () => {
    const deadline = KEY_DATES_2026_27.find((d) => d.id === "deadline")!;
    expect(deadline.date).toBe(LEAGUE_2026_27.tradeDeadline);
  });

  it("name a source for every date", () => {
    for (const d of KEY_DATES_2026_27) expect(d.source.length).toBeGreaterThan(0);
  });
});

describe("upcoming", () => {
  it("starts at today and keeps an event still under way", () => {
    const next = upcoming(KEY_DATES_2026_27, "2027-02-20");
    expect(next[0]!.id).toBe("allstar"); // Feb 19–24
    expect(next.every((d) => (d.end ?? d.date) >= "2027-02-20")).toBe(true);
  });
});

describe("seasonPhase", () => {
  it("is the early season before Dec 15: summer signings can't be traded yet (D1)", () => {
    const p = seasonPhase(KEY_DATES_2026_27, "2026-12-07");
    expect(p.phase).toBe("early");
    expect(p.next!.id).toBe("dec15");
    expect(p.daysToNext).toBe(8);
    expect(p.daysToDeadline).toBe(66);
  });

  it("is trade season from Dec 15 through deadline day (D6: the day itself counts)", () => {
    expect(seasonPhase(KEY_DATES_2026_27, "2026-12-15").phase).toBe("trade");
    expect(seasonPhase(KEY_DATES_2026_27, "2027-02-11").phase).toBe("trade");
    expect(seasonPhase(KEY_DATES_2026_27, "2027-02-11").daysToDeadline).toBe(0);
  });

  it("is the stretch run after the deadline, and has no deadline count", () => {
    const p = seasonPhase(KEY_DATES_2026_27, "2027-02-12");
    expect(p.phase).toBe("stretch");
    expect(p.daysToDeadline).toBeUndefined();
  });

  it("is the preseason before opening night and the postseason after the last game", () => {
    expect(seasonPhase(KEY_DATES_2026_27, "2026-10-01").phase).toBe("preseason");
    expect(seasonPhase(KEY_DATES_2026_27, "2027-04-12").phase).toBe("postseason");
  });
});
