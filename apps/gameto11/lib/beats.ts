/**
 * The animation's script, read from the event log: one beat per play-by-play line, with where
 * each player stands and where the ball goes. Presentation only; the log decides everything.
 */
import type { GameEvent, GameLog, Move, PlayByPlay, Side, Tag } from "@dwl/gameto11-engine";

export interface Pos {
  x: number;
  y: number;
}

export interface Beat {
  line: PlayByPlay;
  off: Side;
  kind: "make" | "miss" | "block" | "foul" | "turnover" | "offReb" | "end";
  /** The move this play came from, when there was one. */
  move?: Move;
  tags: readonly Tag[];
  offPos: Pos;
  defPos: Pos;
  /** Where the ball flies during the action, and where it ends up. */
  ballTo: Pos;
  ballEnd: Pos;
  pop: { main: string; sub?: string; at: Pos };
  score: [number, number];
  /** Who has the ball once the beat is over. */
  next: Side;
}

const HOOP: Pos = { x: 0, y: 0 };
const TOP: Pos = { x: 0, y: 23 };
const GAP = { open: 6, contested: 3.5, smothered: 2.2 } as const;
const TURNOVER_WORDS: Record<string, string> = {
  strip: "STRIPPED!",
  "lost handle": "LOST IT!",
  travel: "TRAVEL!",
  charge: "CHARGE!",
};
const MAKE_WORDS = ["BUCKET!", "SWISH!", "COUNT IT!", "MONEY!"];

function defenderFor(spot: Pos, level: keyof typeof GAP): Pos {
  const d = Math.hypot(spot.x, spot.y);
  if (d < 3) return { x: spot.x + (spot.x >= 0 ? -2.4 : 2.4), y: spot.y + 1.8 };
  const g = Math.min(GAP[level], d * 0.6);
  return { x: spot.x - (spot.x / d) * g, y: spot.y - (spot.y / d) * g };
}

const other = (s: Side): Side => (s === "a" ? "b" : "a");

export function buildBeats(log: GameLog, pbp: readonly PlayByPlay[]): Beat[] {
  const ev = log.events;
  return pbp.map((line) => {
    const e = ev[line.i]!;
    let move: Extract<GameEvent, { type: "move" }> | undefined;
    let level: keyof typeof GAP = "contested";
    for (let k = line.i; k >= 0; k--) {
      const x = ev[k]!;
      if (x.poss !== e.poss) break;
      if (x.type === "separation" && !move) level = x.level;
      if (x.type === "move") {
        move = x;
        break;
      }
    }
    const offPos = move ? { x: move.x, y: Math.max(move.y, 0.6) } : TOP;
    const defPos = defenderFor(offPos, level);
    const base = {
      line,
      off: e.off,
      offPos,
      defPos,
      score: e.score,
      next: e.off,
      move: e.type === "shot" ? e.move : move?.move,
      tags: e.tags ?? [],
    };
    switch (e.type) {
      case "shot": {
        const reb = ev
          .slice(line.i + 1)
          .find((x) => x.type === "rebound" || x.type === "check" || x.type === "end");
        if (e.made)
          return {
            ...base,
            kind: "make",
            ballTo: HOOP,
            ballEnd: { x: 0, y: 1.2 },
            pop: {
              main: `+${e.pts}`,
              sub: MAKE_WORDS[line.i % MAKE_WORDS.length],
              at: { x: 0, y: -1 },
            },
            // make-it-take-it
            next: e.off,
          };
        if (e.blocked)
          return {
            ...base,
            kind: "block",
            ballTo: { x: (offPos.x + defPos.x) / 2, y: (offPos.y + defPos.y) / 2 - 1 },
            ballEnd: {
              x: Math.max(-22, Math.min(22, offPos.x + (offPos.x >= 0 ? 7 : -7))),
              y: offPos.y + 4,
            },
            pop: { main: "REJECTED!", at: defPos },
            next: reb?.type === "rebound" ? reb.by : other(e.off),
          };
        if (e.foul)
          return {
            ...base,
            kind: "foul",
            ballTo: HOOP,
            ballEnd: offPos,
            pop: { main: "FOUL!", sub: "Ball back", at: offPos },
          };
        const by = reb?.type === "rebound" ? reb.by : other(e.off);
        const side = line.i % 2 ? 1 : -1;
        return {
          ...base,
          kind: "miss",
          ballTo: HOOP,
          ballEnd: { x: side * 4, y: 5 },
          pop: { main: "CLANK!", at: { x: 0, y: -1 } },
          next: by,
        };
      }
      case "turnover":
        return {
          ...base,
          kind: "turnover",
          ballTo: defPos,
          ballEnd: defPos,
          pop: { main: TURNOVER_WORDS[e.kind] ?? "TURNOVER!", at: offPos },
          next: other(e.off),
        };
      case "rebound": {
        const spot = { x: line.i % 2 ? 3 : -3, y: 3.5 };
        return {
          ...base,
          kind: "offReb",
          offPos: spot,
          defPos: defenderFor(spot, "contested"),
          ballTo: spot,
          ballEnd: spot,
          pop: { main: "SECOND CHANCE!", at: spot },
        };
      }
      default:
        return {
          ...base,
          kind: "end",
          ballTo: HOOP,
          ballEnd: { x: 0, y: 1.2 },
          pop: { main: "GAME!", at: { x: 0, y: 8 } },
          next: log.final.winner,
        };
    }
  });
}
