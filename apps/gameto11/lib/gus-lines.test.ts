import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fromExport, narrate, playGame, type ExportedProfile } from "@dwl/gameto11-engine";
import index from "../../../data/gameto11/index.json";
import shaq from "../../../data/gameto11/players/shaq.json";
import curry from "../../../data/gameto11/players/curry.json";
import { buildBeats } from "./beats";
import { callClips, calloutParts } from "./callouts";
import { clipName, voiceKey, voiceLines } from "./gus-lines";

const PUBLIC = join(__dirname, "..", "public");

describe("Gus's recorded voice", () => {
  it("has a clip for every line and every player's name", () => {
    const missing = [
      ...voiceLines().map((k) => `voice/lines/${clipName(k)}.aac`),
      ...index.index.map((p) => `voice/names/${p.slug}.aac`),
    ].filter((f) => !existsSync(join(PUBLIC, f)));
    // Record them with `node scripts/render-voice.mjs` (on a Mac).
    expect(missing).toEqual([]);
  });

  it("has a clip for every piece of every call in real games", () => {
    const a = fromExport(shaq as unknown as ExportedProfile, "peak");
    const b = fromExport(curry as unknown as ExportedProfile, "peak");
    const hops = { a: { heightIn: 85, vertical: 80 }, b: { heightIn: 74, vertical: 60 } };
    const slugs = { a: "shaq", b: "curry" };
    const missing = new Set<string>();
    for (let seed = 1; seed <= 150; seed++) {
      const log = playGame(a, b, seed);
      for (const beat of buildBeats(log, narrate(log, { a: "Shaq", b: "Curry" }))) {
        const parts = calloutParts(beat, hops);
        if (!parts) continue;
        for (const url of callClips(parts, slugs))
          if (!existsSync(join(PUBLIC, url))) missing.add(url);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("reads scores out and keeps different takes apart", () => {
    expect(voiceKey(" takes the lead, 7–5!")).toBe("takes the lead, 7 to 5!");
    expect(voiceKey("!")).toBeNull();
    expect(clipName("Drop step,")).not.toBe(clipName("Drop step."));
    expect(clipName("Layup's good by")).toBe("layups-good-by");
  });
});
