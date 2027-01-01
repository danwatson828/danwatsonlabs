import "server-only";
import { fitRoster, skillRanks, winsWithTeam, type FitPlayer } from "@/lib/fit-player";
import { booksOf, TEAMS, type PlayerCard } from "@/lib/league";
import { WIN_FIT } from "@/lib/model-lab";
import { PER_GS } from "@/lib/season";

/** Each team's roster as the fit model sees it, and what every player adds to it. */
const ROSTERS = new Map<string, FitPlayer[]>(
  TEAMS.map((t) => [t.code, fitRoster(booksOf(t.code))]),
);

export const FIT_OPTS = { perGs: PER_GS, winsPerPoint: WIN_FIT.b };

export const teamRoster = (code: string) => ROSTERS.get(code)!;

const RANKS = new Map(
  TEAMS.map(({ code }) => [
    code,
    skillRanks(
      teamRoster(code),
      TEAMS.filter((t) => t.code !== code).map((t) => teamRoster(t.code)),
    )!,
  ]),
);
export const teamSkillRanks = (code: string) => RANKS.get(code)!;

export const winsHere = (code: string, key: string) =>
  winsWithTeam(teamRoster(code), key, FIT_OPTS);

/** What a player from another team would add to this roster, before counting who goes out. */
export const winsAdded = (code: string, card: PlayerCard) =>
  winsWithTeam(joined(code, card), card.key, FIT_OPTS);

/** Another team's roster with him on it. */
export const joined = (code: string, card: PlayerCard) => [
  ...teamRoster(code),
  ...fitRoster([card]),
];
