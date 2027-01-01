import "server-only";
import { findTrades, type Roster } from "@dwl/cba-rules";
import { PLAYER_SD } from "@/lib/season";
import { dealWorth } from "@/lib/deal-worth";
import { swapWins } from "@/lib/fit-player";
import { booksOf, LEAGUE_PLAYERS, ROTATION, TEAMS, type PlayerCard } from "@/lib/league";
import { nowGs } from "@/lib/now-gs";
import { LEAGUE_YEARS } from "@/lib/player-value";
import { rosterOf } from "@/lib/rosters";
import { forecastOf } from "@/lib/season";
import { valueAt } from "@/lib/slot-value";
import { FIT_OPTS, winsAdded } from "@/lib/team-fit";
import { DATA_TODAY } from "@/lib/today";

/** Below these odds of a top-6 seed, a team counts as likely to sell. */
export const SELLER_TOP6 = 0.25;
/** The widest contract-value gap a pick could cover: what the No. 1 pick is worth. */
const GAP = valueAt(1);

/** The trade lab with this deal filled in. */
export const dealHref = (code: string, d: Pick<UpgradeTarget, "card" | "send">) =>
  `/team/${code}/trade?${new URLSearchParams([
    ["with", d.card.team],
    ...d.send.map((c) => ["send", c.key]),
    ["get", d.card.key],
  ])}`;

export interface UpgradeTarget {
  card: PlayerCard;
  /** What this team sends: the one or two players that leave it with the most wins. */
  send: PlayerCard[];
  /** Wins over 82 games after the swap. */
  wins: number;
  /** Teams that would have to open a roster spot first. */
  full: string[];
}

const live = (code: string) => booksOf(code).filter((c) => !c.dead);

function tradeRoster(code: string): Roster {
  const players = live(code);
  return {
    team: code,
    teamSalary: TEAMS.find((t) => t.code === code)!.payroll,
    rosterSize: rosterOf(code)?.standardCount ?? players.length,
    players: players.filter((c) => c.salary > 0).map((c) => ({ name: c.key, salary: c.salary })),
  };
}

/** The best deal for `target` this team can make with one or two of its players, if there is one. */
export function bestDeal(code: string, target: PlayerCard): UpgradeTarget | undefined {
  const mine = live(code);
  const byKey = new Map(mine.map((c) => [c.key, c]));
  const rates = { ...FIT_OPTS, playerSd: PLAYER_SD };
  const { options } = findTrades(
    {
      tradeDate: DATA_TODAY,
      team: tradeRoster(target.team),
      sending: [target.key],
      partners: [tradeRoster(code)],
      maxIncoming: 2,
    },
    LEAGUE_YEARS[0]!,
  );
  let best: UpgradeTarget | undefined;
  for (const o of options) {
    if (!o.verdicts.every((v) => v.status === "legal" || v.status === "needs_roster_move"))
      continue;
    const send = o.incoming.map((p) => byKey.get(p.name)!);
    const gap = (dealWorth(target) ?? 0) - send.reduce((a, c) => a + (dealWorth(c) ?? 0), 0);
    if (Math.abs(gap) > GAP) continue;
    const wins = swapWins(mine, send, [target], rates);
    if (!best || wins > best.wins)
      best = {
        card: target,
        send,
        wins,
        full: o.verdicts.filter((v) => v.status === "needs_roster_move").map((v) => v.team),
      };
  }
  return best;
}

/**
 * Players this team could trade for, by what the whole deal does for it: on teams unlikely to
 * finish top 6, better than its 8th man, for one or two of its players, with the salaries working
 * (checkTrade) and contract values within a No. 1 pick of each other.
 */
export function upgradeTargets(code: string, show = 8): UpgradeTarget[] {
  const bar =
    live(code)
      .flatMap((c) => nowGs(c) ?? [])
      .sort((a, b) => b - a)[ROTATION - 1] ?? 0;
  const candidates = LEAGUE_PLAYERS.filter(
    (p) =>
      p.team &&
      p.team !== code &&
      p.salary > 0 &&
      (nowGs(p) ?? 0) > bar &&
      (forecastOf(p.team)?.playoff ?? 1) < SELLER_TOP6,
  )
    .map((card) => ({ card, most: winsAdded(code, card) }))
    .sort((a, b) => b.most - a.most);
  const found: UpgradeTarget[] = [];
  for (const { card, most } of candidates) {
    // `most` is his value before anyone goes out, so nobody later in the list can beat it.
    if (found.length >= show && found[show - 1]!.wins >= most) break;
    const deal = bestDeal(code, card);
    if (!deal || deal.wins < 0.05) continue;
    found.push(deal);
    found.sort((a, b) => b.wins - a.wins);
  }
  return found.slice(0, show);
}
