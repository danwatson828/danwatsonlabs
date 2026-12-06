import { describe, expect, it } from "vitest";
import { LEAGUE_2026_27 } from "./league";
import { capOutlook, projectLeagueYears } from "./outlook";

// docs/cba/cap-and-tax.md T6–T7. Art. VII §2(a)(1), (4)(i)–(iii), (6).

describe("projectLeagueYears (T6)", () => {
  const years = projectLeagueYears(LEAGUE_2026_27, 0.05, 4);

  it("starts with the known season", () => {
    expect(years[0]).toMatchObject({ season: "2026-27", salaryCap: 164_961_000, projected: false });
  });

  it("derives every line from the projected cap, rounded to $1,000", () => {
    expect(years[1]).toMatchObject({
      season: "2027-28",
      salaryCap: 173_209_000,
      minimumTeamSalary: 155_888_000,
      taxLevel: 210_449_000,
      firstApron: 219_466_000,
      secondApron: 232_770_000,
      projected: true,
    });
  });

  it("grows from the rounded prior cap", () => {
    expect(years[2]!.salaryCap).toBe(181_869_000);
  });

  it("holds growth between 0% and 10% (§2(a)(6))", () => {
    expect(projectLeagueYears(LEAGUE_2026_27, 0.15, 1)[1]!.salaryCap).toBe(181_457_000);
    expect(projectLeagueYears(LEAGUE_2026_27, -0.03, 1)[1]!.salaryCap).toBe(164_961_000);
  });

  it("flags seasons past the agreement's last year, 2029-30", () => {
    expect(years.map((y) => y.beyondAgreement)).toEqual([false, false, false, false, true]);
    expect(years[4]!.season).toBe("2030-31");
  });
});

describe("capOutlook (T7)", () => {
  it("places each season's salary against that season's lines", () => {
    const years = projectLeagueYears(LEAGUE_2026_27, 0.05, 1);
    const [row] = capOutlook([{ season: "2027-28", teamSalary: 190_000_000 }], years);
    expect(row!.position.overCap).toBe(16_791_000);
    expect(row!.position.underTax).toBe(20_449_000);
    expect(row!.tax).toBe(0);
  });

  it("charges standard-rate tax over the line", () => {
    const [row] = capOutlook(
      [{ season: "2026-27", teamSalary: LEAGUE_2026_27.taxLevel + 1_000_000 }],
      [projectLeagueYears(LEAGUE_2026_27, 0.05, 0)[0]!],
    );
    expect(row!.tax).toBe(1_000_000);
  });

  it("skips seasons it has no lines for", () => {
    expect(capOutlook([{ season: "2040-41", teamSalary: 1 }], [LEAGUE_2026_27])).toEqual([]);
  });
});
