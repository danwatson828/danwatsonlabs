import type { Season } from "./types";

/** League-wide figures for one Salary Cap Year, in whole US dollars. */
export interface LeagueYear {
  season: Season;
  salaryCap: number;
  minimumTeamSalary: number;
  taxLevel: number;
  firstApron: number;
  secondApron: number;
  /** 2023-24 cap, the base the CBA scales several fixed amounts by. */
  salaryCap2023_24: number;
  /** NBA trade deadline, ISO date (time of day not published). */
  tradeDeadline: string;
}

/**
 * 2026-27 figures, NBA release of June 30, 2026 (https://pr.nba.com/2026-27-salary-cap/).
 * 2023-24 cap: NBA release (https://pr.nba.com/nba-salary-cap-for-2023-24-season-set-at-136-021-million).
 * Trade deadline: NBA.com key dates (https://www.nba.com/news/key-dates), updated Dec 1, 2026.
 */
export const LEAGUE_2026_27: LeagueYear = {
  season: "2026-27",
  salaryCap: 164_961_000,
  minimumTeamSalary: 148_465_000,
  taxLevel: 200_428_000,
  firstApron: 209_015_000,
  secondApron: 221_686_000,
  salaryCap2023_24: 136_021_000,
  tradeDeadline: "2027-02-11",
};

/**
 * The flat amount in the expanded traded player exception's middle band:
 * $7.5M × this year's cap ÷ the 2023-24 cap (Art. VII §6(j)(1)(iv)).
 * Not rounded: the CBA doesn't say how, and no league figure was found.
 */
export function expandedAddOn(league: LeagueYear): number {
  return (7_500_000 * league.salaryCap) / league.salaryCap2023_24;
}
