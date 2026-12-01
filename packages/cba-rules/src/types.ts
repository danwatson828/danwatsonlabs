/**
 * Core contract types for the CBA rules engine.
 * Kept in sync with pipelines/nba/contracts_template.csv.
 */

/** Season label, e.g. "2026-27". */
export type Season = `${number}-${number}`;

export type GuaranteeStatus = "guaranteed" | "partial" | "non_guaranteed";

export type OptionType = "none" | "player" | "team" | "early_termination";

export interface ContractYear {
  season: Season;
  /** Salary in whole US dollars. */
  salary: number;
  guaranteeStatus: GuaranteeStatus;
  optionType: OptionType;
}

export interface PlayerContract {
  player: string;
  team: string;
  years: ContractYear[];
}
