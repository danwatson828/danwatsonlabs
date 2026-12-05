import { describe, expect, it } from "vitest";
import { exceptionAmounts, LEAGUE_2026_27 as L, signingOptions, type SigningTeam } from "./index";

// Exceptions for signing free agents: Art. VII §6(d) bi-annual, §6(e) non-taxpayer MLE,
// §6(f) taxpayer MLE, §6(g) room MLE, §6(i) minimum, §6(n)(1) who may use them,
// §2(e)(4) rows A, B, K (hard caps). Docs: docs/cba/exceptions.md.

const k = (n: number) => Math.round(n / 1000) * 1000;
const find = (r: ReturnType<typeof signingOptions>, e: string) =>
  r.options.find((o) => o.exception === e)!;

describe("exceptionAmounts (2026-27)", () => {
  it("matches the league's published MLE figures, to the thousand", () => {
    const a = exceptionAmounts(L);
    expect(k(a.nonTaxpayerMle)).toBe(15_044_000); // §6(e)(1): 9.12% of the cap
    expect(k(a.taxpayerMle)).toBe(6_064_000); // §6(f)(1): $5M × cap ÷ 2023-24 cap
    expect(k(a.roomMle)).toBe(9_366_000); // §6(g)(1): 5.678% of the cap
  });

  it("bi-annual is 3.32% of the cap (§6(d)(1)), derived, not published", () => {
    expect(exceptionAmounts(L).biAnnual).toBeCloseTo(0.0332 * L.salaryCap, 0);
  });
});

const overCap: SigningTeam = { teamSalary: 180_000_000 };

describe("over the cap, under the first apron", () => {
  it("can use the non-taxpayer MLE and bi-annual, both hard-capping at the first apron", () => {
    const r = signingOptions(overCap, { firstYearSalary: 10_000_000, years: 3 }, L);
    const mle = find(r, "non_taxpayer_mle");
    expect(mle.fits).toBe(true);
    expect(mle.hardCapAfter).toBe("first");
    expect(mle.rules).toContain("Art. VII §2(e)(4) row B");
    expect(find(r, "bi_annual").fits).toBe(false); // $10M is over the bi-annual
    expect(find(r, "cap_room").available).toBe(false);
  });

  it("the non-taxpayer MLE is capped at four seasons (§6(e)(2)), the bi-annual at two (§6(d)(2))", () => {
    const r = signingOptions(overCap, { firstYearSalary: 4_000_000, years: 5 }, L);
    expect(find(r, "non_taxpayer_mle").fits).toBe(false);
    expect(find(r, "bi_annual").fits).toBe(false);
    expect(find(r, "bi_annual").maxYears).toBe(2);
  });

  it("can't use an MLE signing that would take Apron Team Salary over the first apron", () => {
    const r = signingOptions(
      { teamSalary: 205_000_000 },
      { firstYearSalary: 10_000_000, years: 2 },
      L,
    );
    const mle = find(r, "non_taxpayer_mle");
    expect(mle.fits).toBe(false);
    expect(mle.reason).toMatch(/first apron/);
  });

  it("subtracts what's already been used this season", () => {
    const r = signingOptions(
      { teamSalary: 180_000_000, used: { nonTaxpayerMle: 12_000_000 } },
      { firstYearSalary: 4_000_000, years: 2 },
      L,
    );
    expect(find(r, "non_taxpayer_mle").maxFirstYear).toBeCloseTo(
      exceptionAmounts(L).nonTaxpayerMle - 12_000_000,
      0,
    );
    expect(find(r, "non_taxpayer_mle").fits).toBe(false);
  });

  it("can't use the bi-annual two seasons running (§6(d)(3))", () => {
    const r = signingOptions(
      { teamSalary: 180_000_000, usedBiAnnualLastSeason: true },
      { firstYearSalary: 2_000_000, years: 1 },
      L,
    );
    expect(find(r, "bi_annual").available).toBe(false);
  });
});

describe("over the first apron", () => {
  const taxTeam: SigningTeam = { teamSalary: 212_000_000 };

  it("gets only the taxpayer MLE: two seasons, hard cap at the second apron (row K)", () => {
    const r = signingOptions(taxTeam, { firstYearSalary: 5_000_000, years: 2 }, L);
    const t = find(r, "taxpayer_mle");
    expect(t.fits).toBe(true);
    expect(t.hardCapAfter).toBe("second");
    expect(find(r, "non_taxpayer_mle").available).toBe(false);
    expect(find(r, "bi_annual").available).toBe(false);
  });

  it("a team already hard-capped at the first apron can't use the taxpayer MLE", () => {
    const r = signingOptions(
      { teamSalary: 205_000_000, hardCappedAt: "first" },
      { firstYearSalary: 5_000_000, years: 1 },
      L,
    );
    expect(find(r, "taxpayer_mle").available).toBe(false);
  });

  it("can't sign past the second apron with the taxpayer MLE", () => {
    const r = signingOptions(
      { teamSalary: 219_000_000 },
      { firstYearSalary: 5_000_000, years: 1 },
      L,
    );
    expect(find(r, "taxpayer_mle").fits).toBe(false);
  });
});

describe("under the cap", () => {
  it("a team with lots of room uses room and the room MLE, not the other exceptions (§6(n)(1), §6(g)(1))", () => {
    const r = signingOptions(
      { teamSalary: 120_000_000 },
      { firstYearSalary: 30_000_000, years: 4 },
      L,
    );
    expect(find(r, "cap_room").fits).toBe(true);
    expect(find(r, "cap_room").maxFirstYear).toBe(L.salaryCap - 120_000_000);
    expect(find(r, "room_mle").available).toBe(true);
    expect(find(r, "room_mle").maxYears).toBe(3);
    expect(find(r, "non_taxpayer_mle").available).toBe(false);
  });

  it("using the room MLE rules out the other MLEs and the bi-annual (§6(g)(3))", () => {
    const r = signingOptions(
      { teamSalary: 160_000_000, used: { roomMle: 1 } },
      { firstYearSalary: 2_000_000, years: 1 },
      L,
    );
    expect(find(r, "non_taxpayer_mle").available).toBe(false);
    expect(find(r, "bi_annual").available).toBe(false);
  });

  it("a team just under the cap, by less than its exceptions, keeps the MLE (§6(n)(1)(ii))", () => {
    const r = signingOptions(
      { teamSalary: 160_000_000 },
      { firstYearSalary: 8_000_000, years: 2 },
      L,
    );
    expect(find(r, "non_taxpayer_mle").available).toBe(true);
    expect(find(r, "room_mle").available).toBe(false);
  });
});

describe("minimum exception (§6(i))", () => {
  it("is always there for up to two seasons, subject to a hard cap", () => {
    const r = signingOptions(
      { teamSalary: 221_000_000, hardCappedAt: "second" },
      { firstYearSalary: 1_300_000, years: 2, minimum: true },
      L,
    );
    expect(find(r, "minimum").fits).toBe(false); // would cross the second apron
    const ok = signingOptions(overCap, { firstYearSalary: 1_300_000, years: 2, minimum: true }, L);
    expect(find(ok, "minimum").fits).toBe(true);
    expect(find(ok, "minimum").maxYears).toBe(2);
  });
});

describe("summary", () => {
  it("names the best fitting exception first", () => {
    const r = signingOptions(overCap, { firstYearSalary: 5_000_000, years: 2 }, L);
    expect(r.best?.exception).toBe("non_taxpayer_mle");
    expect(r.headline).toMatch(/can sign/);
  });

  it("says so when nothing fits", () => {
    const r = signingOptions(
      { teamSalary: 212_000_000 },
      { firstYearSalary: 20_000_000, years: 4 },
      L,
    );
    expect(r.best).toBeUndefined();
    expect(r.headline).toMatch(/can't sign/);
  });
});
