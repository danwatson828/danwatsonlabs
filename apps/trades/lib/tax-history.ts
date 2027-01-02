import { isRepeater, LEAGUE_2026_27, type Season, type TaxHistory } from "@dwl/cba-rules";

/**
 * Who paid the luxury tax, by season. It decides the repeater rates (Art. VII §2(d)(2)). Safe in
 * the browser.
 */
export const TAX_SOURCE = {
  name: "Hoops Rumors",
  url: "https://hoopsrumors.com/2024/11/nba-repeater-taxpayer-tracker.html",
  asOf: "2026-06-27",
};

const TAXPAYERS: Partial<Record<Season, string[]>> = {
  "2022-23": ["BOS", "BKN", "DAL", "DEN", "GSW", "LAC", "LAL", "MIL", "PHX"],
  "2023-24": ["BOS", "DEN", "GSW", "LAC", "LAL", "MIA", "MIL", "PHX"],
  "2024-25": ["BOS", "DAL", "DEN", "GSW", "LAL", "MIA", "MIL", "MIN", "NYK", "PHX"],
  "2025-26": ["CLE", "GSW", "HOU", "LAC", "LAL", "MIN", "NYK"],
};

export const taxHistoryOf = (code: string): TaxHistory =>
  Object.fromEntries(Object.entries(TAXPAYERS).map(([s, codes]) => [s, codes!.includes(code)]));

/** Pays the repeater rates this season if it ends over the tax. */
export const repeaterNow = (code: string) =>
  isRepeater(taxHistoryOf(code), LEAGUE_2026_27.season) === true;

export const ratesName = (repeater: boolean) => (repeater ? "repeater rates" : "standard rates");
