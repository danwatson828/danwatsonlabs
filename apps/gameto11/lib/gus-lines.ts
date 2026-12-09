/**
 * Every line Gus Glass says, as templates: {n} is the ball handler, {d} his defender, {w} the
 * winner, {s} the score after the play ("7–5") and {t} a tied score. The written calls
 * (callouts.ts) and the recorded voice (scripts/render-voice.mjs) both read this list, so
 * every line Gus can say has a clip. No imports: the render script loads this file into Node.
 */
export const LINES = {
  driveDunk: ["{n} with the slam!", "{n} throws it down!", "Slam dunk, {n}!"],
  drive: ["{n} to the hole!", "Layup's good by {n}!", "{n} gets to the rim!"],
  postDunk: ["Drop step. {n} throws it down!", "{n} spins baseline. Slam!"],
  post: ["{n} backs him down. Scores!", "Drop step, {n}!", "{n} in the post. Too strong!"],
  floater: ["Floater's good by {n}!", "{n} with the teardrop!"],
  pullup: ["{n} pulls up. Got it!", "Pull-up J, {n}!"],
  fadeaway: ["Fadeaway is good by {n}!", "{n} fades away. Money!"],
  three: ["{n} from downtown!", "From way out. {n}!", "{n} lets it fly. Yes!"],
  putbackDunk: ["Putback slam, {n}!", "{n} flushes the miss!"],
  putback: ["{n} cleans it up!", "Putback, {n}!"],
  score: ["{n} scores!"],
  boom: ["Boomshakalaka!"],
  onFire: ["{n} is on fire!"],
  heatingUp: ["{n} is heating up!"],
  gamePoint: ["Game point, {s}!"],
  lead: ["{n} takes the lead, {s}!"],
  tied: ["All tied at {t}!"],
  end: ["Game over! {w} wins it!", "That's the game! {w}!"],
  block: ["Rejected by {d}!", "{d} says no!", "Get that outta here!"],
  steal: ["{d} picks his pocket!", "Steal, {d}!"],
  travel: ["Travel on {n}!"],
  charge: ["Charge! That's on {n}."],
  lost: ["{n} loses it!"],
  miss: ["Off the iron!", "{n} can't get it to go!", "Brick!"],
  foul: ["Foul! Ball back to {n}."],
  offReb: ["{n} grabs the board!"],
} as const;

export type LineKind = keyof typeof LINES;

/** The names in a template: everything else is recorded as is. */
export const NAME_SLOT = /\{[ndw]\}/;

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * The scores Gus can read out. Game point comes once the scorer has 10 or more (one more basket
 * wins); a lead change is a basket that puts him up by 1 or 2; a tie is anything up to 14 all.
 */
const SCORES: Partial<Record<LineKind, string[]>> = {
  gamePoint: range(10, 14).flatMap((m) => range(0, m).map((t) => `${m}–${t}`)),
  lead: range(1, 15).flatMap((m) => [m - 1, m - 2].filter((t) => t >= 0).map((t) => `${m}–${t}`)),
  tied: range(1, 14).map(String),
};

/**
 * What a piece of a call sounds like, as the key for its clip: scores read "7 to 5", leading
 * punctuation and spaces go. Null for a piece with nothing to say (a lone "!").
 */
export function voiceKey(text: string): string | null {
  const key = text
    .replace(/(\d+)\s*[–-]\s*(\d+)/g, "$1 to $2")
    .replace(/^[\s.,!?]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return /[a-z0-9]/i.test(key) ? key : null;
}

/** The clip's file name: "Drop step," and "Drop step." are different takes. */
export function clipName(key: string): string {
  return key
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/,/g, "_c")
    .replace(/\./g, "_p")
    .replace(/!/g, "_x")
    .replace(/[^a-z0-9_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-_/g, "_");
}

/** Every piece of every line, with each score Gus can read: what scripts/render-voice.mjs records. */
export function voiceLines(): string[] {
  const out = new Set<string>();
  for (const [kind, list] of Object.entries(LINES) as [LineKind, readonly string[]][]) {
    for (const tpl of list) {
      for (const piece of tpl.split(NAME_SLOT)) {
        const filled = SCORES[kind]?.map((s) => piece.replace(/\{[st]\}/, s)) ?? [piece];
        for (const text of filled) {
          const key = voiceKey(text);
          if (key) out.add(key);
        }
      }
    }
  }
  return [...out].sort();
}
