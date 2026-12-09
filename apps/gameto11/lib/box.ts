/** The box score and shot chart of one game, read from its event log. */
import { MOVES, type GameLog, type Move, type Side } from "@dwl/gameto11-engine";

export interface Line {
  pts: number;
  made: number;
  tried: number;
  byMove: Record<Move, { made: number; tried: number }>;
  blocks: number;
  steals: number;
  offReb: number;
  fouled: number;
}

export interface ShotSpot {
  side: Side;
  move: Move;
  x: number;
  y: number;
  made: boolean;
  blocked: boolean;
}

function empty(): Line {
  const byMove = Object.fromEntries(MOVES.map((m) => [m, { made: 0, tried: 0 }])) as Line["byMove"];
  return { pts: 0, made: 0, tried: 0, byMove, blocks: 0, steals: 0, offReb: 0, fouled: 0 };
}

export function boxScore(log: GameLog): { a: Line; b: Line; shots: ShotSpot[] } {
  const lines = { a: empty(), b: empty() };
  const shots: ShotSpot[] = [];
  let spot = { x: 0, y: 0 };
  for (const e of log.events) {
    const other: Side = e.off === "a" ? "b" : "a";
    if (e.type === "move") spot = { x: e.x, y: e.y };
    if (e.type === "shot") {
      const l = lines[e.off];
      l.tried++;
      l.byMove[e.move].tried++;
      if (e.made) {
        l.made++;
        l.byMove[e.move].made++;
        l.pts += e.pts;
      }
      if (e.blocked) lines[other].blocks++;
      if (e.foul) l.fouled++;
      shots.push({ side: e.off, move: e.move, ...spot, made: e.made, blocked: e.blocked });
    }
    if (e.type === "turnover") lines[other].steals++;
    if (e.type === "rebound" && e.offensive) lines[e.off].offReb++;
  }
  return { ...lines, shots };
}
