/**
 * What Gus shouts over a highlight: short, loud, arcade-style. The written play-by-play keeps
 * the full sentences; these are for the voice and the caption. Pure: the variant comes from the
 * play's place in the log, so the same link always gets the same calls. The lines themselves
 * live in gus-lines.ts, where the recorded voice reads them too.
 */
import type { Side } from "@dwl/gameto11-engine";
import type { Beat } from "./beats";
import { isDunk, type Hops } from "./dunks";
import { clipName, LINES, voiceKey } from "./gus-lines";

export interface CallNames {
  a: string;
  b: string;
}

/** A call, in pieces: a player's name, or words. */
export type Part = { name: Side } | { text: string };

const pick = (options: readonly string[], i: number) => options[i % options.length]!;
const other = (s: Side): Side => (s === "a" ? "b" : "a");
const run = (b: Beat) =>
  Math.max(0, ...b.tags.filter((t) => t.startsWith("run:")).map((t) => Number(t.slice(4))));

/** A template with its name slots kept as names, and the score filled in. */
function fill(tpl: string, who: Record<"n" | "d" | "w", Side>, score = ""): Part[] {
  return tpl
    .split(/(\{[ndw]\})/)
    .filter(Boolean)
    .map((s) => {
      const slot = /^\{([ndw])\}$/.exec(s)?.[1] as "n" | "d" | "w" | undefined;
      return slot ? { name: who[slot] } : { text: s.replace(/\{[st]\}/, score) };
    });
}

function shotLines(b: Beat, dunk: boolean): readonly string[] {
  switch (b.move) {
    case "drive":
      return dunk ? LINES.driveDunk : LINES.drive;
    case "post":
      return dunk ? LINES.postDunk : LINES.post;
    case "floater":
      return LINES.floater;
    case "pullup":
      return LINES.pullup;
    case "fadeaway":
      return LINES.fadeaway;
    case "three":
      return LINES.three;
    case "putback":
      return dunk ? LINES.putbackDunk : LINES.putback;
    default:
      return LINES.score;
  }
}

/**
 * Gus's call for one play, in pieces, or null for plays he lets go by. `hops` decide dunks
 * (lib/dunks.ts).
 */
export function calloutParts(b: Beat, hops: Record<Side, Hops>): Part[] | null {
  const i = b.line.i;
  const who = { n: b.off, d: other(b.off), w: b.next };
  const say = (list: readonly string[], score = "") => fill(pick(list, i), who, score);
  switch (b.kind) {
    case "end":
      return say(LINES.end);
    case "make": {
      const t = new Set(b.tags);
      const dunk = isDunk(b, hops[b.off]);
      // The big call and the streak calls land once each, when they first apply.
      const big = t.has("leadChange") || t.has("gamePoint") || run(b) === 3;
      const call = dunk && big ? say(LINES.boom) : say(shotLines(b, dunk));
      const and = (more: Part[]): Part[] => [...call, { text: " " }, ...more];
      const streak = run(b);
      // The score goes in when it's the story, like a TV highlight voice-over.
      const k = b.off === "a" ? 0 : 1;
      const mine = b.score[k];
      const theirs = b.score[1 - k];
      if (streak === 4) return and(say(LINES.onFire));
      if (streak === 3) return and(say(LINES.heatingUp));
      if (t.has("gamePoint")) return and(say(LINES.gamePoint, `${mine}–${theirs}`));
      if (t.has("leadChange")) return and(say(LINES.lead, `${mine}–${theirs}`));
      if (t.has("tied")) return and(say(LINES.tied, `${mine}`));
      return call;
    }
    case "block":
      return say(LINES.block);
    case "turnover":
      if (/STRIPPED/.test(b.pop.main)) return say(LINES.steal);
      if (/TRAVEL/.test(b.pop.main)) return say(LINES.travel);
      if (/CHARGE/.test(b.pop.main)) return say(LINES.charge);
      return say(LINES.lost);
    case "miss":
      return say(LINES.miss);
    case "foul":
      return say(LINES.foul);
    case "offReb":
      return say(LINES.offReb);
  }
}

/** A call as text, with the names in. */
export const callText = (parts: readonly Part[], names: CallNames): string =>
  parts.map((p) => ("name" in p ? names[p.name] : p.text)).join("");

/** Gus's call for one play, or null for plays he lets go by. */
export function callout(b: Beat, names: CallNames, hops: Record<Side, Hops>): string | null {
  const parts = calloutParts(b, hops);
  return parts && callText(parts, names);
}

/**
 * The recorded clips for a call, in order: each name, then each piece of the line
 * (scripts/render-voice.mjs records them). A piece with nothing to say (a lone "!") is skipped.
 */
export function callClips(parts: readonly Part[], slugs: Record<Side, string>): string[] {
  return parts.flatMap((p) => {
    if ("name" in p) return [`/voice/names/${slugs[p.name]}.aac`];
    const key = voiceKey(p.text);
    return key ? [`/voice/lines/${clipName(key)}.aac`] : [];
  });
}
