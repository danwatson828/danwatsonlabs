import "server-only";
import { CAP_BY_SEASON, LEAGUE_2026_27, type BirdStatus } from "@dwl/cba-rules";
import { assetsOf, DRAFT_YEAR } from "@/lib/draft";
import { booksOf, payrollOf, SEASONS, TEAMS, type PlayerCard } from "@/lib/league";
import { LEAGUE_YEARS, MARKET as MARKET_VALUE, playerValue } from "@/lib/player-value";
import { DRAFT_SLOT, TARGET_SEASON } from "@/lib/players";
import { profileOf } from "@/lib/profiles";
import { PER_GS } from "@/lib/season";
import { taxHistoryOf } from "@/lib/tax-history";
import { WIN_FIT } from "@/lib/model-lab";
import {
  likelyOut,
  planOf,
  preset,
  type SummerData,
  type SummerPlayer,
  type SummerTeams,
} from "@/lib/summer-plan";

/**
 * What the summer planner starts from: who is under contract next season, who isn't, and what
 * the rules need to know about each. The adding up is summerPlan in cba-rules.
 */

const NEXT = SEASONS[1]!;
const AFTER = SEASONS[2]!;

/**
 * Last season's estimated average salary was $13.87M (Hoops Rumors). The league rarely publishes
 * it, so this season's is that grown with the cap. It sets cap holds and Early Bird limits.
 */
const AVERAGE_2025_26 = 13_870_000;
export const AVERAGE_SALARY = Math.round(
  (AVERAGE_2025_26 * LEAGUE_2026_27.salaryCap) / CAP_BY_SEASON["2025-26"]!,
);

/**
 * Seasons in a row with this team, this one included. A trade carries Bird rights over and a
 * change of team as a free agent restarts them; the data doesn't say which it was, so this can
 * be short for a player who was traded. The planner says so and lets the reader change it.
 */
function birdOf(c: PlayerCard, rookieDeal: boolean): BirdStatus {
  if (rookieDeal) return (c.exp ?? 0) >= 2 ? "full" : (c.exp ?? 0) >= 1 ? "early" : "none";
  const lines = (c.id === undefined ? undefined : profileOf(c.id))?.lines ?? [];
  let run = 1;
  while (
    lines.some((l) => l.type === "regular" && l.season === TARGET_SEASON - run && l.team === c.team)
  )
    run++;
  return run >= 3 ? "full" : run === 2 ? "early" : "none";
}

function playerOf(c: PlayerCard): SummerPlayer {
  const slot = c.id === undefined ? undefined : DRAFT_SLOT.get(c.id);
  const drafted = slot ?? c.rookie;
  const rookieDeal =
    drafted !== undefined && drafted.pick <= 30 && TARGET_SEASON - drafted.year <= 3;
  const next = c.years.find((y) => y.season === NEXT && y.status !== "dead");
  const after = c.years.find((y) => y.season === AFTER && y.status !== "dead");
  const ahead = c.id === undefined ? undefined : playerValue(c.id)?.seasons;
  return {
    key: c.key,
    name: c.name,
    team: c.team,
    age: c.age,
    gs: ahead?.[1]?.gameScore ?? c.rookie?.gs,
    gsAfter: ahead?.[2]?.gameScore ?? c.rookie?.gs,
    worth: c.worth?.[1],
    last: c.salary,
    // Years of service count this season once it's over.
    yearsOfService: (c.exp ?? 0) + 1,
    next: next && { salary: next.salary, status: next.status as "guaranteed" },
    after: after && { salary: after.salary, status: after.status as "guaranteed" },
    worthAfter: c.worth?.[2],
    type: c.freeAgency?.type,
    bird: birdOf(c, rookieDeal),
    afterRookieScale: rookieDeal && TARGET_SEASON - drafted.year === 3,
  };
}

const isOut = (p: SummerPlayer) =>
  !p.next || (p.next.status === "player" && p.worth !== undefined && p.worth > p.next.salary);

const ROWS = new Map(
  TEAMS.map((t) => [
    t.code,
    booksOf(t.code)
      .filter((c) => !c.dead && (c.salary > 0 || c.years.some((y) => y.season === NEXT)))
      .map(playerOf),
  ]),
);

/** Every team's likely free agents next summer, most valuable first. */
const MARKET: SummerPlayer[] = [...ROWS.values()]
  .flat()
  .filter((p) => isOut(p) && p.worth !== undefined)
  .sort((a, b) => b.worth! - a.worth!);

export function summerOf(code: string): SummerData {
  const deadIn = (season: string) =>
    booksOf(code).reduce(
      (a, c) => a + (c.years.find((y) => y.season === season && y.status === "dead")?.salary ?? 0),
      0,
    );
  return {
    code,
    season: NEXT,
    league: LEAGUE_YEARS[1]!,
    averageSalary: AVERAGE_SALARY,
    dead: deadIn(NEXT),
    taxHistory: {
      ...taxHistoryOf(code),
      [SEASONS[0]!]: payrollOf(booksOf(code)) > LEAGUE_YEARS[0]!.taxLevel,
    },
    after: { league: LEAGUE_YEARS[2]!, season: AFTER, dead: deadIn(AFTER) },
    players: ROWS.get(code)!,
    picks: assetsOf(code)
      .filter((a) => a.kind === "pick" && a.year === DRAFT_YEAR && a.round === 1 && a.p >= 0.5)
      .map((a) => ({
        label: a.label,
        slot: Math.min(30, Math.max(1, Math.round(a.expectedSlot))),
      })),
    market: MARKET.filter((p) => p.team !== code).slice(0, 80),
    replacementGs: MARKET_VALUE.replacement,
    winsPerGs: PER_GS * WIN_FIT.b,
  };
}

/** Every team as a trade partner: its books on day one, and who it has signed for next season. */
export function summerTeams(): SummerTeams {
  return Object.fromEntries(
    TEAMS.map((t) => {
      const d = summerOf(t.code);
      const r = planOf(d, preset("start", d));
      return [
        t.code,
        {
          name: t.name,
          teamSalary: r.opening,
          apronSalary: r.payroll,
          players: d.players
            .filter((p) => p.next && !likelyOut(p))
            .sort((a, b) => (b.worth ?? 0) - (a.worth ?? 0)),
        },
      ];
    }),
  );
}
