import { describe, expect, it } from "vitest";
import jordanJson from "../../../data/gameto11/players/jordan.json";
import lebronJson from "../../../data/gameto11/players/lebron.json";
import scalabrineJson from "../../../data/gameto11/players/scalabrine.json";
import { fromExport, type ExportedProfile } from "./exported";
import { winProbability } from "./winprob";

const FILES: Record<string, unknown> = {
  jordan: jordanJson,
  lebron: lebronJson,
  scalabrine: scalabrineJson,
};
const load = (slug: string) => FILES[slug] as ExportedProfile;

describe("fromExport", () => {
  it("maps a real export to an engine profile for each window", () => {
    const j = load("jordan");
    const peak = fromExport(j, "peak");
    expect(peak.slug).toBe("jordan");
    expect(peak.window).toBe("peak");
    expect(peak.body.heightIn).toBe(j.body.heightIn.v);
    expect(peak.ratings.creation).toBe(j.peak.ratings.creation.z);
    expect(peak.sd.wingspanIn).toBe(j.body.wingspanIn.sd);
    expect(peak.signatureMoves).toEqual(j.signatureMoves.map((m) => m.move));
    expect(
      peak.shotMix.rim +
        peak.shotMix.post +
        peak.shotMix.floater +
        peak.shotMix.mid +
        peak.shotMix.three,
    ).toBeCloseTo(1, 2);
    expect(fromExport(j, "career").ratings.creation).toBe(j.career.ratings.creation.z);
  });

  it("only Scalabrine carries the factor, and real profiles play a game", () => {
    expect(fromExport(load("scalabrine"), "peak").scalabrineFactor).toBeGreaterThan(0);
    expect(fromExport(load("jordan"), "peak").scalabrineFactor).toBe(0);
    const r = winProbability(
      fromExport(load("jordan"), "peak"),
      fromExport(load("lebron"), "peak"),
      {
        games: 500,
        seed: 1,
      },
    );
    expect(r.pA).toBeGreaterThan(0);
    expect(r.pA).toBeLessThan(1);
  });
});
