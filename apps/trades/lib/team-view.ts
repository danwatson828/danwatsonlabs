import { nowGs } from "@/lib/now-gs";
import "server-only";
import { capOutlook, type OutlookRow, type Season } from "@dwl/cba-rules";
import { capPaths, seasonPoint, type Line, type PathMove } from "@dwl/cba-rules/paths";
import {
  booksOf,
  LEAGUE_PLAYERS,
  payrollOf,
  scenarioOf,
  SEASONS,
  strengthOf,
  TEAMS,
  type PlayerCard,
} from "@/lib/league";
import { dealWorth } from "@/lib/deal-worth";
import { LEAGUE_YEARS } from "@/lib/player-value";
import { DATA_TODAY } from "@/lib/today";

/**
 * Everything the team workspace shows, joined once per team: the books, payroll against each
 * season's lines, ways to get under the lines that bite, and where the rotation could improve.
 * The rules engine (cba-rules) and player model do the math; this only joins.
 */

export const ROTATION = 8;

export interface PathView extends Omit<PathMove, "player" | "label" | "move"> {
  card: PlayerCard;
  label: string;
}

export interface LineView {
  line: Line;
  name: string;
  amount: number;
  over: number;
  moves: PathView[];
  plan: PathView[];
}

const LINE_NAME: Record<Line, string> = {
  cap: "the cap",
  tax: "the tax",
  firstApron: "the 1st apron",
  secondApron: "the 2nd apron",
};

const MOVE_LABEL: Record<PathMove["kind"], (name: string) => string> = {
  decline: (n) => `Decline ${n}'s team option`,
  waive: (n) => `Waive ${n} before Jan 10`,
  stretch: (n) => `Waive and stretch ${n}`,
  dump: (n) => `Trade ${n} for nothing back`,
};

/**
 * What giving him away costs: his play this season at today's prices, or what the whole deal is
 * worth beyond his pay when that's more. With no projection yet, a rookie counts at what his
 * draft slot usually returns, and anyone else at his pay.
 */
function givenUp(c: PlayerCard): number {
  return Math.max(c.worth?.[0] ?? c.salary, dealWorth(c) ?? 0);
}

export function teamView(code: string) {
  const summary = TEAMS.find((t) => t.code === code);
  if (!summary) return undefined;
  const cards = booksOf(code);
  const live = cards.filter((c) => !c.dead);
  const byKey = new Map(cards.map((c) => [c.key, c]));

  const outlook: OutlookRow[] = capOutlook(
    SEASONS.map((season, i) => ({
      season: season as Season,
      teamSalary: payrollOf(cards, SEASONS[i]),
    })),
    LEAGUE_YEARS,
  );
  const options = SEASONS.map((season) =>
    cards.reduce((a, c) => {
      const y = c.years.find((x) => x.season === season);
      return a + (y && y.status !== "guaranteed" && y.status !== "dead" ? y.salary : 0);
    }, 0),
  );

  const valueLost = Object.fromEntries(cards.map((c) => [c.key, givenUp(c)]));
  const view = (m: PathMove): PathView => {
    const card = byKey.get(m.player)!;
    return {
      kind: m.kind,
      saves: m.saves,
      after: m.after,
      clears: m.clears,
      valueLost: m.valueLost,
      note: m.note,
      card,
      label: MOVE_LABEL[m.kind](card.name),
    };
  };
  const year = LEAGUE_YEARS[0]!;
  const inSeason = seasonPoint(DATA_TODAY);
  const lines: LineView[] = (["secondApron", "firstApron", "tax"] as Line[]).map((line) => {
    const p = capPaths(scenarioOf(cards), line, year, { valueLost, inSeason });
    return {
      line,
      name: LINE_NAME[line],
      amount: p.line,
      over: p.over,
      moves: p.moves.map(view),
      plan: p.plan.map(view),
    };
  });

  // Rotation: the top projected players. Upgrade targets elsewhere beat the weakest of them.
  const rotation = live
    .filter((c) => nowGs(c) !== undefined)
    .sort((a, b) => nowGs(b)! - nowGs(a)!)
    .slice(0, ROTATION);
  const bar = (rotation.length && nowGs(rotation.at(-1)!)) || 0;
  const targets = LEAGUE_PLAYERS.filter(
    (p) => p.team && p.team !== code && (nowGs(p) ?? 0) > bar && p.salary > 0,
  )
    .sort((a, b) => (b.surplus ?? -Infinity) - (a.surplus ?? -Infinity))
    .slice(0, 12);

  const expiring = live.filter((c) => c.thru === SEASONS[0]).sort((a, b) => b.salary - a.salary);

  return { summary, cards, outlook, options, lines, rotation, bar, targets, expiring };
}

export type TeamView = NonNullable<ReturnType<typeof teamView>>;

/** Rotation strength: summed projections of each team's top players (rookies at their slot), ranked. */
export const ROTATION_RANK: Map<string, { total: number; rank: number }> = (() => {
  const totals = TEAMS.map((t) => ({
    code: t.code,
    total: booksOf(t.code)
      .flatMap((c) => (c.dead ? [] : (strengthOf(c) ?? [])))
      .sort((a, b) => b - a)
      .slice(0, ROTATION)
      .reduce((a, b) => a + b, 0),
  })).sort((a, b) => b.total - a.total);
  return new Map(totals.map((t, i) => [t.code, { total: t.total, rank: i + 1 }]));
})();
