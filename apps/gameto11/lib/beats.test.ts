import { describe, expect, it } from "vitest";
import { fromExport, narrate, playGame, type ExportedProfile } from "@dwl/gameto11-engine";
import jordan from "../../../data/gameto11/players/jordan.json";
import lebron from "../../../data/gameto11/players/lebron.json";
import { buildBeats } from "./beats";

describe("buildBeats", () => {
  it("one beat per line, ending on the final score", () => {
    const a = fromExport(jordan as unknown as ExportedProfile, "peak");
    const b = fromExport(lebron as unknown as ExportedProfile, "peak");
    for (const seed of [1, 2, 3]) {
      const log = playGame(a, b, seed);
      const pbp = narrate(log, { a: "Jordan", b: "James" });
      const beats = buildBeats(log, pbp);
      expect(beats).toHaveLength(pbp.length);
      expect(beats[beats.length - 1]!.kind).toBe("end");
      expect(beats[beats.length - 1]!.score).toEqual(log.final.score);
      for (const bt of beats)
        for (const p of [bt.offPos, bt.defPos, bt.ballEnd])
          expect(Math.abs(p.x)).toBeLessThanOrEqual(26);
    }
  });
});
