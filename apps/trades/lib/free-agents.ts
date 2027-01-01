import "server-only";
import { booksOf, payrollOf, SEASONS, TEAMS, type PlayerCard } from "@/lib/league";
import { LEAGUE_YEARS } from "@/lib/player-value";

/**
 * Next summer's free agents, the options that could add to them, and who has room to sign them.
 * Joins contract years, projected worth and payrolls; no new model.
 */

const NEXT = SEASONS[1]!;
export const NEXT_SEASON = NEXT;
export const NEXT_CAP = LEAGUE_YEARS[1]!.salaryCap;

const LIVE = TEAMS.flatMap((t) => booksOf(t.code)).filter((c) => !c.dead);
const worthNext = (c: PlayerCard) => c.worth?.[1];
const byWorth = (a: { worth?: number }, b: { worth?: number }) =>
  (b.worth ?? -Infinity) - (a.worth ?? -Infinity);

export interface FreeAgentRow {
  card: PlayerCard;
  /** "UFA" can sign anywhere; with "RFA" his team can match any offer. */
  type: string;
  /** What his projected play next season draws in salary. */
  worth?: number;
}

export const FREE_AGENTS: FreeAgentRow[] = LIVE.filter((c) => c.freeAgency?.season === NEXT)
  .map((card) => ({ card, type: card.freeAgency!.type, worth: worthNext(card) }))
  .sort(byWorth);

export interface OptionRow {
  card: PlayerCard;
  /** Who decides. */
  holder: "player" | "team";
  salary: number;
  worth?: number;
  /** Worth minus the option salary. */
  gap?: number;
}

export const OPTIONS: OptionRow[] = LIVE.flatMap((card) => {
  const y = card.years.find((x) => x.season === NEXT);
  if (y?.status !== "player" && y?.status !== "team") return [];
  const worth = worthNext(card);
  return [
    {
      card,
      holder: y.status,
      salary: y.salary,
      worth,
      gap: worth === undefined ? undefined : worth - y.salary,
    },
  ];
}).sort(byWorth);

export interface RoomRow {
  code: string;
  name: string;
  /** Salary on next season's books, options and partly guaranteed deals included. */
  committed: number;
  /** Cap minus committed: below zero means over the cap. */
  room: number;
  /** Room if every option is turned down and every non-guaranteed deal is dropped. */
  most: number;
  /** Its own free agents, whose cap holds come out of the room until they sign or are let go. */
  own: number;
}

export const ROOM: RoomRow[] = TEAMS.map((t) => {
  const cards = booksOf(t.code);
  const committed = payrollOf(cards, NEXT);
  const loose = cards.reduce((a, c) => {
    const y = c.years.find((x) => x.season === NEXT);
    return a + (y && y.status !== "guaranteed" && y.status !== "dead" ? y.salary : 0);
  }, 0);
  return {
    code: t.code,
    name: t.name,
    committed,
    room: NEXT_CAP - committed,
    most: NEXT_CAP - committed + loose,
    own: FREE_AGENTS.filter((f) => f.card.team === t.code).length,
  };
}).sort((a, b) => b.room - a.room);
