import { expect, it } from "vitest";
import { cardById, LEAGUE_PLAYERS } from "./league";
import { playerValue } from "./player-value";
import { historyOf } from "./players";
import { profileOf } from "./profiles";

it("says a player has a page only when the page has everything it needs", () => {
  const broken = LEAGUE_PLAYERS.filter((p) => p.hasPage).filter(
    ({ id }) => !id || !cardById(id) || !playerValue(id) || !historyOf(id) || !profileOf(id),
  );
  expect(broken.map((p) => p.name)).toEqual([]);
  expect(LEAGUE_PLAYERS.filter((p) => p.hasPage).length).toBeGreaterThan(600);
});
