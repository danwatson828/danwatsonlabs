import type { LeagueYear } from "./league";
import { applyMoves, payrollBySeason, type Move, type ScenarioPlayer } from "./scenario";

/**
 * SC7: ways to get under a line in one season (docs/cba/scenarios.md). Single moves with what
 * each saves, and a plan when no single move is enough. Value lost is an input from the player
 * model; the rules engine doesn't judge players.
 */

export type Line = "cap" | "tax" | "firstApron" | "secondApron";

const LINE: Record<Line, (y: LeagueYear) => number> = {
  cap: (y) => y.salaryCap,
  tax: (y) => y.taxLevel,
  firstApron: (y) => y.firstApron,
  secondApron: (y) => y.secondApron,
};

export interface PathMove {
  kind: "decline" | "waive" | "stretch" | "dump";
  player: string;
  label: string;
  move: Move;
  /** Salary off this season's books. */
  saves: number;
  /** Payroll this season after the move (after every move so far, in a plan). */
  after: number;
  /** Under the line after this move (with the ones before it, in a plan). */
  clears: boolean;
  valueLost: number;
  note?: string;
}

export interface CapPaths {
  line: number;
  payroll: number;
  /** How far over the line; 0 if under. */
  over: number;
  moves: PathMove[];
  /** The fewest, cheapest moves that get under together; empty if under or out of moves. */
  plan: PathMove[];
}

export function capPaths(
  players: ScenarioPlayer[],
  line: Line,
  year: LeagueYear,
  opts: { valueLost?: Record<string, number> } = {},
): CapPaths {
  const season = year.season;
  const target = LINE[line](year);
  const pay = (ps: ScenarioPlayer[]) => payrollBySeason(ps, [season])[0]!;
  const payroll = pay(players);
  const over = Math.max(0, payroll - target);
  if (over === 0) return { line: target, payroll, over, moves: [], plan: [] };

  const lost = (name: string) => opts.valueLost?.[name] ?? 0;
  const candidates: Omit<PathMove, "after" | "clears">[] = [];
  const add = (
    kind: PathMove["kind"],
    player: string,
    label: string,
    move: Move,
    note?: string,
  ) => {
    const after = applyMoves(players, [move], { league: year, when: "offseason" });
    const saves = payroll - pay(after.players);
    if (saves > 0)
      candidates.push({ kind, player, label, move, saves, valueLost: lost(player), note });
  };

  for (const p of players) {
    const cell = p.seasons.find((s) => s.season === season);
    if (!cell || cell.status === "dead") continue;
    if (cell.status === "team")
      add("decline", p.name, `Decline ${p.name}'s team option`, {
        kind: "decline",
        name: p.name,
        season,
      });
    if (cell.status === "nonGuaranteed")
      add("waive", p.name, `Waive ${p.name} before his salary is guaranteed`, {
        kind: "waive",
        name: p.name,
      });
    if (cell.status === "guaranteed" || cell.status === "player") {
      add("stretch", p.name, `Waive and stretch ${p.name}`, {
        kind: "waive",
        name: p.name,
        stretch: true,
      });
      add(
        "dump",
        p.name,
        `Trade ${p.name} for nothing back`,
        { kind: "trade", out: [p.name], in: [] },
        "Needs a team with cap room or a trade exception to take him.",
      );
    }
  }

  const moves: PathMove[] = candidates
    .map((c) => ({ ...c, after: payroll - c.saves, clears: payroll - c.saves <= target }))
    .sort(
      (a, b) =>
        Number(b.clears) - Number(a.clears) ||
        (a.clears ? a.valueLost - b.valueLost : a.valueLost / a.saves - b.valueLost / b.saves) ||
        b.saves - a.saves,
    );

  let plan: PathMove[] = [];
  if (moves[0]?.clears) plan = [moves[0]];
  else {
    // Greedy: least value lost per dollar saved, one move per player, until under.
    const used = new Set<string>();
    let moved = players;
    const steps: Move[] = [];
    for (const m of [...moves].sort((a, b) => a.valueLost / a.saves - b.valueLost / b.saves)) {
      if (used.has(m.player)) continue;
      used.add(m.player);
      steps.push(m.move);
      moved = applyMoves(players, steps, { league: year, when: "offseason" }).players;
      const after = pay(moved);
      plan.push({ ...m, after, clears: after <= target });
      if (after <= target) break;
    }
    if (!plan.at(-1)?.clears) plan = [];
  }
  return { line: target, payroll, over, moves, plan };
}
