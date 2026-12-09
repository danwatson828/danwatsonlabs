/**
 * What the arena sounds like at each moment of a beat. Pure: it reads the beat and its tags,
 * like everything else on screen, so the same link always sounds the same. The synth that plays
 * these lives in sound.ts.
 */
import type { Tag } from "@dwl/gameto11-engine";
import type { Beat } from "./beats";

export type Cue =
  | "dribble"
  | "swish"
  | "rim"
  | "block"
  | "whistle"
  | "cheer"
  | "roar"
  | "groan"
  | "ooh"
  | "bounce"
  | "buzzer";

/** Plays that get the crowd on its feet. */
const BIG: ReadonlySet<string> = new Set(["leadChange", "gamePoint", "winBy2", "tied"]);

const isBig = (tags: readonly Tag[]) =>
  tags.some((t) => BIG.has(t) || (t.startsWith("run:") && Number(t.slice(4)) >= 3));

/**
 * Sounds for one phase of a beat. Phase 0 sets up the move, phase 1 is the action, phase 2 the
 * result (when Gus's line appears and the score changes).
 */
export function cuesFor(beat: Beat, phase: number, tags: readonly Tag[] = []): Cue[] {
  if (beat.kind === "end") return phase === 2 ? ["buzzer", "roar"] : [];
  if (phase === 0) return beat.kind === "offReb" ? [] : ["dribble", "dribble"];
  if (phase === 1) return beat.kind === "block" ? ["block"] : [];
  switch (beat.kind) {
    case "make":
      return ["swish", isBig(tags) ? "roar" : "cheer"];
    case "miss":
      return ["rim", "groan"];
    case "block":
      return ["ooh"];
    case "foul":
      return ["whistle"];
    case "turnover":
      // Travels and charges get a whistle; a strip or a lost handle gets the crowd.
      return /TRAVEL|CHARGE/.test(beat.pop.main) ? ["whistle"] : ["ooh"];
    case "offReb":
      return ["bounce"];
  }
}

/** How loud the crowd hums, 0 to 1: louder late and close. */
export function crowdLevel(score: readonly [number, number]): number {
  const top = Math.max(score[0], score[1]);
  const close = Math.abs(score[0] - score[1]) <= 2;
  return Math.min(1, 0.35 + top * 0.04 + (close && top >= 7 ? 0.2 : 0));
}

/** Gus's line as the voice should read it: scores like 7–5 read as "7 to 5". */
export function spoken(text: string): string {
  return text
    .replace(/(\d+)\s*[–-]\s*(\d+)/g, "$1 to $2")
    .replace(/\s+/g, " ")
    .trim();
}
