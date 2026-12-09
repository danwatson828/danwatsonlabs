/**
 * What Gus shouts over a highlight: short, loud, arcade-style. The written play-by-play keeps
 * the full sentences; these are for the voice and the caption. Pure: the variant comes from the
 * play's place in the log, so the same link always gets the same calls.
 */
import type { Side } from "@dwl/gameto11-engine";
import type { Beat } from "./beats";
import { isDunk, type Hops } from "./dunks";

export interface CallNames {
  a: string;
  b: string;
}

const pick = (options: readonly string[], i: number) => options[i % options.length]!;
const other = (s: Side): Side => (s === "a" ? "b" : "a");
const run = (b: Beat) =>
  Math.max(0, ...b.tags.filter((t) => t.startsWith("run:")).map((t) => Number(t.slice(4))));

function shot(b: Beat, n: string, dunk: boolean): string {
  const i = b.line.i;
  switch (b.move) {
    case "drive":
      return dunk
        ? pick([`${n} with the slam!`, `${n} throws it down!`, `Slam dunk, ${n}!`], i)
        : pick([`${n} to the hole!`, `Layup's good by ${n}!`, `${n} gets to the rim!`], i);
    case "post":
      if (dunk) return pick([`Drop step. ${n} throws it down!`, `${n} spins baseline. Slam!`], i);
      return pick(
        [`${n} backs him down. Scores!`, `Drop step, ${n}!`, `${n} in the post. Too strong!`],
        i,
      );
    case "floater":
      return pick([`Floater's good by ${n}!`, `${n} with the teardrop!`], i);
    case "pullup":
      return pick([`${n} pulls up. Got it!`, `Pull-up J, ${n}!`], i);
    case "fadeaway":
      return pick([`Fadeaway is good by ${n}!`, `${n} fades away. Money!`], i);
    case "three":
      return pick([`${n} from downtown!`, `From way out. ${n}!`, `${n} lets it fly. Yes!`], i);
    case "putback":
      return dunk
        ? pick([`Putback slam, ${n}!`, `${n} flushes the miss!`], i)
        : pick([`${n} cleans it up!`, `Putback, ${n}!`], i);
    default:
      return `${n} scores!`;
  }
}

/**
 * Gus's call for one play, or null for plays he lets go by. `hops` decide dunks (lib/dunks.ts).
 */
export function callout(b: Beat, names: CallNames, hops: Record<Side, Hops>): string | null {
  const n = names[b.off];
  const d = names[other(b.off)];
  const i = b.line.i;
  const t = new Set(b.tags);
  switch (b.kind) {
    case "end":
      return pick(
        [`Game over! ${names[b.next]} wins it!`, `That's the game! ${names[b.next]}!`],
        i,
      );
    case "make": {
      const dunk = isDunk(b, hops[b.off]);
      // The big call and the streak calls land once each, when they first apply.
      const big = t.has("leadChange") || t.has("gamePoint") || run(b) === 3;
      const call = dunk && big ? "Boomshakalaka!" : shot(b, n, dunk);
      const streak = run(b);
      // The score goes in when it's the story, like a TV highlight voice-over.
      const k = b.off === "a" ? 0 : 1;
      const mine = b.score[k];
      const theirs = b.score[1 - k];
      if (streak === 4) return `${call} ${n} is on fire!`;
      if (streak === 3) return `${call} ${n} is heating up!`;
      if (t.has("gamePoint")) return `${call} Game point, ${mine}–${theirs}!`;
      if (t.has("leadChange")) return `${call} ${n} takes the lead, ${mine}–${theirs}!`;
      if (t.has("tied")) return `${call} All tied at ${mine}!`;
      return call;
    }
    case "block":
      return pick([`Rejected by ${d}!`, `${d} says no!`, `Get that outta here!`], i);
    case "turnover":
      if (/STRIPPED/.test(b.pop.main)) return pick([`${d} picks his pocket!`, `Steal, ${d}!`], i);
      if (/TRAVEL/.test(b.pop.main)) return `Travel on ${n}!`;
      if (/CHARGE/.test(b.pop.main)) return `Charge! That's on ${n}.`;
      return `${n} loses it!`;
    case "miss":
      return pick(["Off the iron!", `${n} can't get it to go!`, "Brick!"], i);
    case "foul":
      return `Foul! Ball back to ${n}.`;
    case "offReb":
      return `${n} grabs the board!`;
  }
}
