import { daysBetween, KEY_DATES_2026_27 } from "./calendar";
import { addDays } from "./dates";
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

/** Where the season stands, for what a move can still save this year. */
export interface SeasonPoint {
  /** Share of a non-guaranteed salary not yet earned if he's waived today. 0 once it's all owed. */
  payLeft: number;
  /** Before the trade deadline. */
  trades: boolean;
}

/**
 * The point `today` is at in the season, or undefined in the offseason (July 1 to Aug 31, when
 * options are open and a stretch covers this season). A waiver takes two days to clear. A player
 * let go before Jan 10 is owed his salary for the days past; from Jan 10, all of it (Uniform
 * Player Contract ¶16(a)(iii) and (d)).
 */
export function seasonPoint(today: string, dates = KEY_DATES_2026_27): SeasonPoint | undefined {
  const at = (id: string) => dates.find((d) => d.id === id)!.date;
  const opening = at("opening");
  if (today < `${opening.slice(0, 4)}-09-01`) return undefined;
  const gone = addDays(today, 2);
  const days = daysBetween(opening, at("end")) + 1;
  const past = Math.max(0, daysBetween(opening, gone));
  return {
    payLeft: gone >= at("guarantee") ? 0 : 1 - past / days,
    trades: today <= at("deadline"),
  };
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
  opts: {
    valueLost?: Record<string, number>;
    /** Once the season is on (seasonPoint). Left out: the offseason, with every move open. */
    inSeason?: SeasonPoint;
  } = {},
): CapPaths {
  const season = year.season;
  const target = LINE[line](year);
  const pay = (ps: ScenarioPlayer[]) => payrollBySeason(ps, [season])[0]!;
  const payroll = pay(players);
  const over = Math.max(0, payroll - target);
  if (over === 0) return { line: target, payroll, over, moves: [], plan: [] };

  const lost = (name: string) => opts.valueLost?.[name] ?? 0;
  const { inSeason } = opts;
  const when = inSeason ? "season" : "offseason";
  const candidates: Omit<PathMove, "after" | "clears">[] = [];
  const add = (
    kind: PathMove["kind"],
    player: string,
    label: string,
    move: Move,
    note?: string,
    /** Share of the salary this saves, when part of it is already earned. */
    share = 1,
  ) => {
    const after = applyMoves(players, [move], { league: year, when });
    const saves = Math.round((payroll - pay(after.players)) * share);
    if (saves > 0)
      candidates.push({ kind, player, label, move, saves, valueLost: lost(player), note });
  };

  for (const p of players) {
    const cell = p.seasons.find((s) => s.season === season);
    if (!cell || cell.status === "dead") continue;
    if (cell.status === "team" && !inSeason)
      add("decline", p.name, `Decline ${p.name}'s team option`, {
        kind: "decline",
        name: p.name,
        season,
      });
    if (cell.status === "nonGuaranteed")
      add(
        "waive",
        p.name,
        `Waive ${p.name} before his salary is guaranteed`,
        { kind: "waive", name: p.name },
        inSeason && "He keeps what he's earned so far this season.",
        inSeason?.payLeft,
      );
    const fixed = cell.status === "guaranteed" || cell.status === "player";
    if (fixed && !inSeason)
      add("stretch", p.name, `Waive and stretch ${p.name}`, {
        kind: "waive",
        name: p.name,
        stretch: true,
      });
    // His whole salary for the season moves with him, whenever he's traded (Art. VII §4(c)).
    if (inSeason ? inSeason.trades : fixed)
      add(
        "dump",
        p.name,
        `Trade ${p.name} for nothing back`,
        { kind: "trade", out: [p.name], in: [] },
        "Needs a team with cap room or a trade exception to take him.",
      );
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
    const steps: Move[] = [];
    let saved = 0;
    for (const m of [...moves].sort((a, b) => a.valueLost / a.saves - b.valueLost / b.saves)) {
      if (used.has(m.player)) continue;
      used.add(m.player);
      steps.push(m.move);
      saved += m.saves;
      // Stretches can limit each other (the 15% rule), so the offseason replays them together.
      const after = inSeason
        ? payroll - saved
        : pay(applyMoves(players, steps, { league: year, when }).players);
      plan.push({ ...m, after, clears: after <= target });
      if (after <= target) break;
    }
    if (!plan.at(-1)?.clears) plan = [];
  }
  return { line: target, payroll, over, moves, plan };
}
