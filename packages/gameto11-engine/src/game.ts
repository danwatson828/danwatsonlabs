/**
 * One game, possession by possession (model spec, section 5; rules in ADR-010).
 *
 * `simulateGame` is the fast path the 10,000-game runs use. `playGame` runs the same loop and
 * also writes the event log the animation and the play-by-play read. Both draw every outcome
 * from the keyed game stream, so with the same players and seed they agree exactly.
 */
import { rng } from "@dwl/player-model/sim";
import { CHOSEN_MOVES, MODEL_VERSION, PARAMS, RIM_MOVES, RULES } from "./params";
import { buildTable, type Table } from "./probabilities";
import { ROLL, gameSeed, roll } from "./random";
import type {
  ChosenMove,
  GameEvent,
  GameLog,
  GameResult,
  Level,
  Move,
  MoveCount,
  Profile,
  Side,
  Tag,
  TurnoverKind,
} from "./types";

const other = (s: Side): Side => (s === "a" ? "b" : "a");
const idx = (s: Side): 0 | 1 => (s === "a" ? 0 : 1);

/** Chances in the log are for display: four decimals is plenty and keeps a log small. */
const r4 = (p: number): number => Math.round(p * 1e4) / 1e4;

/** A possession can't run forever: past this many attempts the game stops (never seen). */
const MAX_ATTEMPTS = 200;

function hasWon(score: readonly [number, number], k: 0 | 1): boolean {
  const me = score[k];
  const them = score[k === 0 ? 1 : 0];
  return me >= RULES.cap || (me >= RULES.to && me - them >= RULES.winBy);
}

function pickMove(t: Table, u: number): ChosenMove {
  let last: ChosenMove = "drive";
  for (let i = 0; i < CHOSEN_MOVES.length; i++) {
    const m = CHOSEN_MOVES[i]!;
    if (t.moveP[m] > 0) last = m;
    if (u < t.moveCum[i]!) return m;
  }
  return last;
}

function pickLevel(p: Record<Level, number>, u: number): Level {
  if (u < p.open) return "open";
  if (u < p.open + p.contested) return "contested";
  return "smothered";
}

const TURNOVER_KINDS = Object.entries(PARAMS.turnover.kinds) as [TurnoverKind, number][];

function pickTurnoverKind(u: number): TurnoverKind {
  let cum = 0;
  for (const [kind, w] of TURNOVER_KINDS) {
    cum += w;
    if (u < cum) return kind;
  }
  return TURNOVER_KINDS[TURNOVER_KINDS.length - 1]![0];
}

/** Per-move attempts and makes, for each side. */
export type MoveStats = [Record<Move, MoveCount>, Record<Move, MoveCount>];

export function emptyMoveStats(): MoveStats {
  const one = () =>
    Object.fromEntries(
      [...CHOSEN_MOVES, "putback"].map((m) => [m, { attempts: 0, made: 0 }]),
    ) as Record<Move, MoveCount>;
  return [one(), one()];
}

/** An event before it gets its index (Omit, applied to each kind of event). */
type NewEvent = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, "i"> : never) : never;

/** Writes the event log. Only `playGame` creates one; the fast path passes null. */
class Recorder {
  readonly events: GameEvent[] = [];
  private scored = false;
  private run: { side: Side; pts: number } | null = null;

  constructor(private readonly pres: () => number) {}

  private push(e: NewEvent, tags: Tag[]): void {
    const ev = { i: this.events.length, ...e } as GameEvent;
    if (tags.length) ev.tags = tags;
    this.events.push(ev);
  }

  start(type: "check" | "clear", poss: number, off: Side, score: [number, number]): void {
    const tags: Tag[] = [];
    const k = idx(off);
    const next: [number, number] = [score[0], score[1]];
    next[k] += RULES.inside;
    if (hasWon(next, k)) tags.push("gamePoint");
    this.push({ type, poss, off, score: [score[0], score[1]] }, tags);
  }

  turnover(
    poss: number,
    off: Side,
    score: [number, number],
    kind: TurnoverKind,
    p: number,
    byFactor: boolean,
  ): void {
    this.push(
      { type: "turnover", poss, off, kind, p: r4(p), score: [score[0], score[1]] },
      byFactor ? ["scalabrineFactor"] : [],
    );
  }

  move(
    poss: number,
    off: Side,
    score: [number, number],
    move: Move,
    signature: boolean,
    p: number,
  ): void {
    const [x, y] = courtSpot(move, this.pres);
    this.push(
      { type: "move", poss, off, move, signature, p: r4(p), x, y, score: [score[0], score[1]] },
      [],
    );
  }

  separation(poss: number, off: Side, score: [number, number], level: Level, p: number): void {
    this.push({ type: "separation", poss, off, level, p: r4(p), score: [score[0], score[1]] }, []);
  }

  shot(
    poss: number,
    off: Side,
    before: [number, number],
    after: [number, number],
    s: {
      move: Move;
      pBlock: number;
      blocked: boolean;
      pFoul: number;
      foul: boolean;
      pMake: number;
      made: boolean;
      pts: number;
      signature: boolean;
      byFactor: boolean;
    },
  ): void {
    const tags: Tag[] = [];
    const k = idx(off);
    const o = k === 0 ? 1 : 0;
    const pMake = r4(s.pMake);
    if (s.made) {
      if (!this.scored) tags.push("firstScore");
      this.scored = true;
      this.run =
        this.run?.side === off
          ? { side: off, pts: this.run.pts + s.pts }
          : { side: off, pts: s.pts };
      if (this.run.pts >= 4) tags.push(`run:${this.run.pts}`);
      if (before[k] < before[o] && after[k] > after[o]) tags.push("leadChange");
      if (after[k] === after[o]) tags.push("tied");
      if (after[0] >= RULES.to - 1 && after[1] >= RULES.to - 1) tags.push("winBy2");
      if (after[o] === 0 && after[k] >= RULES.to - 4) tags.push("shutoutAlive");
      if (s.signature) tags.push("signature");
      if (pMake < 0.3) tags.push("longShot");
    }
    if (s.byFactor) tags.push("scalabrineFactor");
    this.push(
      {
        type: "shot",
        poss,
        off,
        move: s.move,
        pBlock: r4(s.pBlock),
        blocked: s.blocked,
        pFoul: r4(s.pFoul),
        foul: s.foul,
        pMake,
        made: s.made,
        pts: s.pts,
        score: [after[0], after[1]],
      },
      tags,
    );
  }

  check(poss: number, off: Side, score: [number, number]): void {
    this.start("check", poss, off, score);
  }

  rebound(
    poss: number,
    off: Side,
    score: [number, number],
    offensive: boolean,
    p: number,
    byFactor: boolean,
  ): void {
    this.push(
      {
        type: "rebound",
        poss,
        off,
        by: offensive ? off : other(off),
        offensive,
        p: r4(p),
        score: [score[0], score[1]],
      },
      byFactor ? ["scalabrineFactor"] : [],
    );
  }

  end(poss: number, winner: Side, score: [number, number]): void {
    const w = idx(winner);
    const margin = score[w] - score[w === 0 ? 1 : 0];
    this.push(
      { type: "end", poss, off: winner, winner, score: [score[0], score[1]] },
      score[w] >= RULES.cap && margin < RULES.winBy ? ["cap"] : [],
    );
  }
}

/** Where on the court a move happens, in feet from the basket: presentation only. */
const ZONES: Record<Move, [number, number]> = {
  putback: [0, 3],
  drive: [0.5, 4],
  post: [5, 10],
  floater: [6, 12],
  fadeaway: [10, 18],
  pullup: [12, 20],
  three: [22.5, 26],
};

function courtSpot(m: Move, pres: () => number): [number, number] {
  const [lo, hi] = ZONES[m];
  const r = lo + (hi - lo) * pres();
  const theta = Math.PI * pres();
  const round = (v: number) => Math.round(v * 10) / 10 + 0; // + 0 turns -0 into 0
  return [round(r * Math.cos(theta)), round(r * Math.sin(theta))];
}

/** A roll the Scalabrine factor decided: it fell between the chance with and without it. */
const between = (u: number, p: number, plain: number): boolean =>
  (u >= plain && u < p) || (u >= p && u < plain);

/**
 * The game loop. tables[0] has a on offense, tables[1] b. Returns the result; fills the log
 * and the per-move counts when given.
 */
export function runGame(
  tables: readonly [Table, Table],
  seed: number,
  firstBall: Side,
  rec: Recorder | null = null,
  stats: MoveStats | null = null,
): GameResult {
  const score: [number, number] = [0, 0];
  const possessionsBySide: [number, number] = [0, 0];
  const scoringPossessions: [number, number] = [0, 0];
  let off = firstBall;
  let start: "check" | "clear" = "check";
  let poss = 0;
  let winner: Side | null = null;
  let safetyStop = false;

  game: while (winner === null) {
    if (poss >= RULES.safetyStop) {
      safetyStop = true;
      break;
    }
    poss++;
    const k = idx(off);
    const t = tables[k];
    possessionsBySide[k]++;
    rec?.start(start, poss, off, score);
    let phase: "top" | "live" | "putback" = "top";

    for (let attempt = 0; ;) {
      if (attempt >= MAX_ATTEMPTS) {
        safetyStop = true;
        break game;
      }

      // Step 2: turnover, only at the top of the possession (after a check or clear).
      if (phase === "top") {
        const u = roll(seed, poss, attempt, ROLL.turnover);
        if (u < t.turnover) {
          if (rec) {
            const kind = pickTurnoverKind(roll(seed, poss, attempt, ROLL.turnoverKind));
            const byFactor =
              t.plain !== null && between(u, t.turnover, t.plain.turnover) && t.factor < 0;
            rec.turnover(poss, off, score, kind, t.turnover, byFactor);
          }
          off = other(off);
          start = "clear";
          continue game;
        }
      }

      // Steps 3 and 4: the move and how open it is. A putback skips both rolls.
      let move: Move;
      let level: Level;
      if (phase === "putback") {
        move = "putback";
        level = "contested";
        rec?.move(poss, off, score, move, false, PARAMS.rebound.putback);
      } else {
        const chosen = pickMove(t, roll(seed, poss, attempt, ROLL.move));
        move = chosen;
        const sep = t.separation[chosen];
        level = pickLevel(sep, roll(seed, poss, attempt, ROLL.separation));
        if (rec) {
          rec.move(poss, off, score, move, t.signature[move], t.moveP[chosen]);
          rec.separation(poss, off, score, level, sep[level]);
        }
      }

      // Steps 5 to 7: block, foul, make.
      const pBlock = t.block[move][level];
      const pFoul = t.foul[move];
      const pMake = t.make[move][level];
      const blocked = roll(seed, poss, attempt, ROLL.block) < pBlock;
      const foul = roll(seed, poss, attempt, ROLL.foul) < pFoul;
      const uMake = roll(seed, poss, attempt, ROLL.make);
      const made = !blocked && uMake < pMake;
      const pts = made ? (move === "three" ? RULES.outside : RULES.inside) : 0;
      if (stats) {
        const c = stats[k][move];
        c.attempts++;
        if (made) c.made++;
      }
      const before: [number, number] = [score[0], score[1]];
      if (made) score[k] += pts;
      if (rec) {
        const plain = t.plain?.make[move][level];
        const byFactor =
          !blocked &&
          plain !== undefined &&
          between(uMake, pMake, plain) &&
          (made ? t.factor > 0 : t.factor < 0);
        rec.shot(poss, off, before, score, {
          move,
          pBlock,
          blocked,
          pFoul,
          foul,
          pMake,
          made,
          pts,
          signature: t.signature[move],
          byFactor,
        });
      }

      if (made) {
        scoringPossessions[k]++;
        if (hasWon(score, k)) {
          winner = off;
          break game;
        }
        start = "check"; // make it, take it
        continue game;
      }

      attempt++;
      if (foul) {
        // No free throws: the offense keeps the ball and checks it again.
        rec?.check(poss, off, score);
        phase = "top";
        continue;
      }

      // Step 8: the rebound.
      const pOff = blocked ? t.offRebBlocked : t.offReb[move];
      const uReb = roll(seed, poss, attempt, ROLL.rebound);
      const offensive = uReb < pOff;
      if (rec) {
        const plain = t.plain
          ? blocked
            ? t.plain.offRebBlocked
            : t.plain.offReb[move]
          : undefined;
        const byFactor =
          plain !== undefined &&
          between(uReb, pOff, plain) &&
          (offensive ? t.factor > 0 : t.factor < 0);
        rec.rebound(poss, off, score, offensive, offensive ? pOff : 1 - pOff, byFactor);
      }
      if (!offensive) {
        off = other(off);
        start = "clear";
        continue game;
      }
      phase =
        RIM_MOVES.has(move) && roll(seed, poss, attempt, ROLL.putback) < PARAMS.rebound.putback
          ? "putback"
          : "live";
    }
  }

  const final: Side = winner ?? (score[0] >= score[1] ? "a" : "b");
  rec?.end(poss, final, score);
  return {
    winner: final,
    score,
    possessions: poss,
    possessionsBySide,
    scoringPossessions,
    safetyStop,
  };
}

export function tablesFor(a: Profile, b: Profile, withPlain = false): [Table, Table] {
  return [buildTable(a, b, withPlain), buildTable(b, a, withPlain)];
}

/** One game without a log, for the Monte Carlo runs. */
export function simulateGame(a: Profile, b: Profile, seed: number, firstBall: Side): GameResult {
  return runGame(tablesFor(a, b), seed, firstBall);
}

export interface PlayOptions {
  /** Changes only the presentation stream (court spots). For tests and the line bank. */
  presentationSalt?: number;
  dataVersion?: string;
}

/** The game on screen: the first player picked (a) starts with the ball. */
export function playGame(a: Profile, b: Profile, seed: number, opts: PlayOptions = {}): GameLog {
  const pres = rng(gameSeed((seed ^ 0x6a09e667) >>> 0, opts.presentationSalt ?? 0));
  const rec = new Recorder(pres);
  const r = runGame(tablesFor(a, b, true), seed, "a", rec);
  return {
    modelVersion: MODEL_VERSION,
    dataVersion: opts.dataVersion ?? "dev",
    a: { slug: a.slug, window: a.window },
    b: { slug: b.slug, window: b.window },
    seed,
    rules: {
      to: RULES.to,
      winBy: RULES.winBy,
      cap: RULES.cap,
      inside: RULES.inside,
      outside: RULES.outside,
      firstBall: "a",
    },
    events: rec.events,
    final: {
      winner: r.winner,
      score: r.score,
      possessions: r.possessions,
      safetyStop: r.safetyStop,
    },
  };
}
