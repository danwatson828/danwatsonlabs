/**
 * Play-by-play from Gus Glass, the app's fictional commentator (PRD: "The commentator").
 *
 * A pure function of the event log, the line bank and the presentation stream (model spec,
 * section 9). It reads the log and never changes it, so rewording a line can't change a game.
 * Lines use players' names, never pronouns, and players never speak.
 */
import { rng } from "@dwl/player-model/sim";
import { gameSeed } from "./random";
import type { GameEvent, GameLog, Move } from "./types";

/** What a line can describe. A shot splits by what happened. */
export type Cue = "make" | "miss" | "block" | "foul" | "turnover" | "offReb" | "end";

/** Facts a line can require: the log's tags (runs as "run"), plus "shutout" for an 11–0 end
 * and "gameWinner" for the last basket (which replaces every other fact). */
export type Need =
  | "firstScore"
  | "run"
  | "leadChange"
  | "tied"
  | "winBy2"
  | "cap"
  | "shutoutAlive"
  | "signature"
  | "longShot"
  | "scalabrineFactor"
  | "shutout"
  | "gameWinner";

export interface Line {
  cue: Cue;
  needs?: Need[];
  /** Placeholders: {off} has the ball, {def} defends, {winner}, {loser}, {move}, {pct}, {score}, {run}. */
  text: string;
}

export const LINES: readonly Line[] = [
  // Makes
  { cue: "make", text: "{off} with the {move}. Money." },
  { cue: "make", text: "{off} scores on the {move}. {score}." },
  { cue: "make", text: "Clean {move} from {off}. {def} can only watch." },
  {
    cue: "make",
    text: "{off} cashes the {move}. That's a {pct}% shot, and {off} made it look like a layup drill.",
  },
  { cue: "make", needs: ["firstScore"], text: "{off} draws first blood with a {move}." },
  {
    cue: "make",
    needs: ["firstScore"],
    text: "First bucket of the day goes to {off}. I wrote it on the clipboard.",
  },
  {
    cue: "make",
    needs: ["firstScore"],
    text: "{off} opens the scoring. {def} has some thinking to do.",
  },
  {
    cue: "make",
    needs: ["longShot"],
    text: "That's a {pct}% shot. Didn't matter. {off} buries it.",
  },
  {
    cue: "make",
    needs: ["longShot"],
    text: "{off} had no business making that {move}. {pct}%! It went in anyway.",
  },
  {
    cue: "make",
    needs: ["longShot"],
    text: "The numbers said no. {pct}%. {off} hit it anyway and the net still moved.",
  },
  {
    cue: "make",
    needs: ["signature"],
    text: "There it is, the {move}. {off} has been doing that for years.",
  },
  {
    cue: "make",
    needs: ["signature"],
    text: "Signature {move} from {off}. You know it's coming and you still can't stop it.",
  },
  {
    cue: "make",
    needs: ["signature"],
    text: "{off} goes to the bread and butter: the {move}. Automatic.",
  },
  {
    cue: "make",
    needs: ["run"],
    text: "{off} has {run} straight. Somebody call a timeout. Oh, right, no timeouts.",
  },
  {
    cue: "make",
    needs: ["run"],
    text: "That's {run} in a row for {off}. {def} needs a stop, badly.",
  },
  { cue: "make", needs: ["run"], text: "{off} on a {run}-point run. I've seen this movie before." },
  { cue: "make", needs: ["leadChange"], text: "{off} takes the lead with a {move}. {score}." },
  {
    cue: "make",
    needs: ["leadChange"],
    text: "And the lead changes hands. {off} in front, {score}.",
  },
  {
    cue: "make",
    needs: ["leadChange"],
    text: "{off} flips it! {score}, and {def} is chasing now.",
  },
  { cue: "make", needs: ["tied"], text: "{off} ties it up. {score}." },
  { cue: "make", needs: ["tied"], text: "All square at {score}. {off} answers." },
  { cue: "make", needs: ["tied"], text: "{off} with the {move} to even it. {score}. Here we go." },
  { cue: "make", needs: ["winBy2"], text: "Win by two, and {off} keeps it alive. {score}." },
  { cue: "make", needs: ["winBy2"], text: "Past ten-all now. {off} hits the {move}. {score}." },
  { cue: "make", needs: ["winBy2"], text: "Nobody's going home yet. {off} scores, {score}." },
  {
    cue: "make",
    needs: ["shutoutAlive"],
    text: "{score}. {def} hasn't scored. I'm not saying the word. I'm thinking it.",
  },
  {
    cue: "make",
    needs: ["shutoutAlive"],
    text: "{off} again. {def} still looking for a first bucket at {score}.",
  },
  {
    cue: "make",
    needs: ["shutoutAlive"],
    text: "The shutout is alive. {score}, and {off} isn't letting up.",
  },
  {
    cue: "make",
    needs: ["scalabrineFactor"],
    text: "By every law of physics that was off. It was not off. {off} scores.",
  },
  {
    cue: "make",
    needs: ["scalabrineFactor"],
    text: "{pct}% on paper. 100% for {off}. The Scalabrine factor strikes again.",
  },
  {
    cue: "make",
    needs: ["scalabrineFactor"],
    text: "{def} played it perfectly and it didn't matter. {off} is simply built different.",
  },

  { cue: "make", needs: ["gameWinner"], text: "{off} wins it with the {move}! {score}." },
  { cue: "make", needs: ["gameWinner"], text: "Game over. {off} finishes it with a {move}." },
  { cue: "make", needs: ["gameWinner"], text: "{off} for the win... got it! {score}." },

  // Misses
  { cue: "miss", text: "{off} misses the {move}." },
  { cue: "miss", text: "No good from {off}. {def} holds." },
  { cue: "miss", text: "{off} rims out the {move}." },
  { cue: "miss", text: "Off the glass and out. {off} comes up empty." },
  {
    cue: "miss",
    needs: ["scalabrineFactor"],
    text: "{off} had that {move} dead to rights. {def} willed it out.",
  },
  {
    cue: "miss",
    needs: ["scalabrineFactor"],
    text: "A {pct}% look for {off}, and it rattles out. That's the Scalabrine factor.",
  },
  {
    cue: "miss",
    needs: ["scalabrineFactor"],
    text: "Science says that's good. The rim disagrees. {def} wins that one.",
  },

  // Blocks
  { cue: "block", text: "Stuffed! {def} sends the {move} back." },
  { cue: "block", text: "{def} gets a hand on it. Blocked." },
  { cue: "block", text: "Get that out of here! {def} rejects {off}." },

  // Fouls (on a miss: the ball goes back)
  { cue: "foul", text: "Foul on {def}. {off} checks it again." },
  { cue: "foul", text: "{def} got all arm on that one. {off} keeps the ball." },
  { cue: "foul", text: "Hack! {off} misses the {move} but gets it back up top." },

  // Turnovers
  { cue: "turnover", text: "Turnover. {def} picks {off}'s pocket." },
  { cue: "turnover", text: "{off} loses the handle. {def} takes it back." },
  { cue: "turnover", text: "Sloppy from {off}. {def} clears it." },
  {
    cue: "turnover",
    needs: ["scalabrineFactor"],
    text: "{def} pokes it loose. Nobody saw it coming except {def}.",
  },
  {
    cue: "turnover",
    needs: ["scalabrineFactor"],
    text: "{off} had a tight handle. {def} took it anyway. The factor.",
  },
  {
    cue: "turnover",
    needs: ["scalabrineFactor"],
    text: "How did {def} get that? Doesn't matter. {def} got that.",
  },

  // Offensive rebounds
  { cue: "offReb", text: "{off} grabs the offensive board." },
  { cue: "offReb", text: "Second chance for {off}. {def} didn't box out." },
  { cue: "offReb", text: "{off} keeps it alive on the glass." },
  {
    cue: "offReb",
    needs: ["scalabrineFactor"],
    text: "{off} somehow comes down with it. Positioning, apparently.",
  },
  {
    cue: "offReb",
    needs: ["scalabrineFactor"],
    text: "{def} had inside position. {off} had the factor.",
  },
  { cue: "offReb", needs: ["scalabrineFactor"], text: "The ball found {off}. It usually does." },

  // The end
  { cue: "end", text: "Ballgame. {winner} wins it, {score}." },
  { cue: "end", text: "That's the game. {winner} over {loser}, {score}." },
  {
    cue: "end",
    text: "{winner} closes it out, {score}. {loser} wants a rematch. Everybody wants a rematch.",
  },
  {
    cue: "end",
    needs: ["cap"],
    text: "Fifteen ends it. {winner} survives, {score}. My whistle needs a rest.",
  },
  { cue: "end", needs: ["cap"], text: "Hard cap! {winner} takes a marathon, {score}." },
  {
    cue: "end",
    needs: ["cap"],
    text: "Nobody could pull away, so the cap did. {winner} wins {score}.",
  },
  {
    cue: "end",
    needs: ["shutout"],
    text: "{score}. {winner} pitched a shutout. {loser}, I'm sorry.",
  },
  {
    cue: "end",
    needs: ["shutout"],
    text: "A clean sweep. {winner} over {loser}, {score}. Write it down.",
  },
  {
    cue: "end",
    needs: ["shutout"],
    text: "{loser} never got on the board. {winner} wins {score}.",
  },
];

const MOVE_WORDS: Record<Move, string> = {
  drive: "drive",
  post: "post-up",
  floater: "floater",
  pullup: "pull-up",
  fadeaway: "fadeaway",
  three: "deep shot",
  putback: "putback",
};

export interface PlayByPlay {
  /** The event this line describes. */
  i: number;
  poss: number;
  text: string;
}

function cueOf(e: GameEvent): Cue | null {
  switch (e.type) {
    case "shot":
      if (e.made) return "make";
      if (e.blocked) return "block";
      return e.foul ? "foul" : "miss";
    case "turnover":
      return "turnover";
    case "rebound":
      return e.offensive ? "offReb" : null;
    case "end":
      return "end";
    default:
      return null;
  }
}

/**
 * The play-by-play for a game. `names` are the display names for sides a and b.
 * `salt` changes only which lines get picked.
 */
export function narrate(
  log: GameLog,
  names: { a: string; b: string },
  opts: { salt?: number; lines?: readonly Line[] } = {},
): PlayByPlay[] {
  const bank = opts.lines ?? LINES;
  const pick = rng(gameSeed((log.seed ^ 0x3c6ef372) >>> 0, opts.salt ?? 0));
  const lastUsed = new Map<Cue, string>();
  const out: PlayByPlay[] = [];
  let lastShot: Extract<GameEvent, { type: "shot" }> | null = null;

  for (const e of log.events) {
    if (e.type === "shot") lastShot = e;
    const cue = cueOf(e);
    if (!cue) continue;

    const facts = new Set<Need>(
      (e.tags ?? []).map((t) => (t.startsWith("run:") ? "run" : t) as Need),
    );
    const [sa, sb] = e.score;
    if (e.type === "end" && Math.min(sa, sb) === 0) facts.add("shutout");
    if (e.type === "shot" && e.made && log.events[e.i + 1]?.type === "end") {
      facts.clear();
      facts.add("gameWinner");
    }

    // The most specific lines that fit win; then a different line from last time if possible.
    const fits = bank.filter((l) => l.cue === cue && (l.needs ?? []).every((n) => facts.has(n)));
    const best = Math.max(...fits.map((l) => (l.needs ?? []).length));
    let choices = fits.filter((l) => (l.needs ?? []).length === best);
    const fresh = choices.filter((l) => l.text !== lastUsed.get(cue));
    if (fresh.length) choices = fresh;
    const line = choices[Math.floor(pick() * choices.length)];
    if (!line) continue;
    lastUsed.set(cue, line.text);

    const off = e.off === "a" ? names.a : names.b;
    const def = e.off === "a" ? names.b : names.a;
    const winner = sa >= sb ? names.a : names.b;
    const loser = sa >= sb ? names.b : names.a;
    const move = e.type === "shot" ? e.move : lastShot?.move;
    const pct = e.type === "shot" ? Math.round(e.pMake * 100) : null;
    const run = [...(e.tags ?? [])].find((t) => t.startsWith("run:"))?.slice(4);
    // Leader first, the way a score is said out loud.
    const score = `${Math.max(sa, sb)}–${Math.min(sa, sb)}`;
    const text = line.text.replace(/\{(\w+)\}/g, (m, k: string) => {
      const v: Record<string, string | undefined> = {
        off,
        def,
        winner,
        loser,
        move: move ? MOVE_WORDS[move] : undefined,
        pct: pct === null ? undefined : String(pct),
        score,
        run,
      };
      return v[k] ?? m;
    });
    out.push({ i: e.i, poss: e.poss, text });
  }
  return out;
}
