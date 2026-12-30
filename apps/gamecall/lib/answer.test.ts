/** A preview card says what the page says. */
import { readFileSync } from "node:fs";
import { describe as group, expect, it } from "vitest";
import {
  conclude,
  DEFAULT,
  engine,
  gunzip,
  readFits,
  toFourth,
  type Situation,
} from "@dwl/gamecall-engine";
import { answerOf, describe, labelText } from "./answer";
import { league } from "./league";

const at = (c: Partial<Situation>): Situation => ({ ...DEFAULT, ...c });
const load = async (name: string) =>
  readFits(await gunzip(new Uint8Array(readFileSync(`../../data/nfl/gamecall/${name}`)).buffer));

const STATES: [string, Situation, string][] = [
  [
    "clear",
    at({ quarter: 1, yardsToGo: 12, yardsToGoal: 80, score: { home: 0, away: 0 } }),
    "Clear call",
  ],
  ["close", at({ minutes: 4 }), "Close call"],
  ["a try", at({ moment: "try", quarter: 2 }), "Close call"],
  ["last two minutes", at({ minutes: 1, seconds: 10 }), "Weak spot: don’t rely on it"],
  ["run or pass", at({ moment: 1, yardsToGo: 10 }), "What teams do, not advice"],
  ["a kickoff", at({ moment: "kickoff" }), "Not tested, so no label"],
];

group("the card's answer", () => {
  it.each(STATES)("is the page's: %s", async (_, s, label) => {
    // The page's way: the refits are dealt out to three workers and come back in any order.
    const state = toFourth(s, league);
    const [fit] = await load("model.bin.gz");
    const fits = await load("draws.bin.gz");
    const parts = [2, 0, 1].map((w) =>
      fits.filter((_, i) => i % 3 === w).map((f) => engine(f)(state).values),
    );
    const page = conclude(state, engine(fit!)(state), parts.flat());

    const card = (await answerOf(s))!;
    expect(card.summary.label).toBe(page.summary.label);
    expect(card.summary.headline).toBe(page.summary.headline);
    expect(card.summary.detail).toBe(page.summary.detail);
    expect(card.summary.close).toEqual(page.summary.close);
    expect(card.summary.rows.map((r) => [r.action, r.win])).toEqual(
      page.summary.rows.map((r) => [r.action, r.win]),
    );
    expect(card.warning).toEqual(page.warning);
    expect(labelText(card)).toBe(label);
    expect(describe(s, card)).toContain("BUF at KC: KC ");
  });

  it("isn't given for a situation that can't happen", async () => {
    expect(await answerOf(at({ yardsToGoal: 5, yardsToGo: 10 }))).toBeNull();
  });
});
