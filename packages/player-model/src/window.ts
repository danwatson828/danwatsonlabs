/**
 * When to trade him (docs/prd/front-office-workflows.md). His trade value at the start of a
 * season is the surplus, worth minus pay, left on his contract from then on: what a team
 * taking him on would gain. The season where that's largest is the peak.
 *
 * Options go the way their holder would choose. A player picks up his option only when he'd
 * be overpaid (worth below salary), so it can only cost the team. A team picks up its option,
 * or keeps a non-guaranteed year, only when he's underpaid, so those can only help.
 *
 * Not discounted for time, and blind to fit, injuries, and what a trade partner needs.
 */

export type SeasonStatus = "guaranteed" | "player" | "team" | "nonGuaranteed";

export interface WindowSeason {
  season: string;
  /** Market value of his projected play that season. */
  worth: number;
  /** Salary, if under contract. The contract ends at the first season without one. */
  salary?: number;
  status?: SeasonStatus;
}

export interface TradeWindow {
  /** Surplus left from the start of each contract season. */
  bySeason: { season: string; surplus: number; remaining: number }[];
  peak: { season: string; remaining: number };
  /** now: value only falls from here. later: it builds first. negative: no surplus left
   * at any point. no_contract: not under contract. */
  verdict: "now" | "later" | "negative" | "no_contract";
}

function counted(s: WindowSeason & { salary: number }): number {
  const surplus = s.worth - s.salary;
  if (s.status === "player") return Math.min(0, surplus);
  if (s.status === "team" || s.status === "nonGuaranteed") return Math.max(0, surplus);
  return surplus;
}

export function tradeWindow(seasons: WindowSeason[]): TradeWindow {
  const end = seasons.findIndex((s) => s.salary === undefined);
  const contract = (end < 0 ? seasons : seasons.slice(0, end)) as (WindowSeason & {
    salary: number;
  })[];
  if (!contract.length) {
    return {
      bySeason: [],
      peak: { season: seasons[0]?.season ?? "", remaining: 0 },
      verdict: "no_contract",
    };
  }
  const surplus = contract.map(counted);
  const bySeason = contract.map((s, i) => ({
    season: s.season,
    surplus: surplus[i]!,
    remaining: surplus.slice(i).reduce((a, b) => a + b, 0),
  }));
  const best = bySeason.reduce((a, b) => (b.remaining > a.remaining ? b : a));
  return {
    bySeason,
    peak: { season: best.season, remaining: best.remaining },
    verdict: best.remaining <= 0 ? "negative" : best === bySeason[0] ? "now" : "later",
  };
}
