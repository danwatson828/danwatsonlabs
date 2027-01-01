import { expect, it } from "vitest";
import { DEADLINE_TEAMS, ENDING_DEALS, standingOf } from "@/lib/deadline";
import { SEASONS } from "@/lib/league";
import { forecastOf } from "@/lib/season";

it("lists every team once, by its odds", () => {
  expect(new Set(DEADLINE_TEAMS.map((t) => t.code)).size).toBe(30);
  const odds = DEADLINE_TEAMS.map((t) => t.top6);
  expect(odds).toEqual(odds.toSorted((a, b) => b - a));
});

it("shows only ending contracts, going from teams that are out to teams that aren't", () => {
  const standing = (code: string) => standingOf(forecastOf(code)!.playoff);
  expect(ENDING_DEALS.length).toBeGreaterThan(0);
  for (const { card, fits } of ENDING_DEALS) {
    expect(card.freeAgency?.season, card.key).toBe(SEASONS[1]);
    expect(standing(card.team), card.key).toBe("out");
    for (const fit of fits) {
      expect(standing(fit.code), card.key).not.toBe("out");
      expect(fit.deal.wins, card.key).toBeGreaterThan(0);
      expect(fit.deal.card.key).toBe(card.key);
    }
  }
});
