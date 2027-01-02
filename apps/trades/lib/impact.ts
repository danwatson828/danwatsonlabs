import "server-only";
import { nameKey } from "@dwl/player-model";
import check from "../../../data/nba/impact_check.json";
import data from "../../../data/nba/impact.json";
import years from "../../../data/nba/contract_years.json";

/**
 * A second opinion on each player: a public rating built from play-by-play with who was on the
 * floor, so it sees defense and screens that Game Score can't. Shown beside our number and never
 * mixed into it (docs/evals/impact-v0.md).
 */

export interface Impact {
  /** Points per 100 possessions against an average player. */
  off: number;
  def: number;
  /** Points a game over a bench player, for the minutes he plays. Needs a game this season. */
  added?: number;
  /** Whether he's played enough this season to be ranked. */
  enough: boolean;
  /** Ranks by `added` and by current Game Score, among the players who have both. */
  rank?: number;
  gsRank?: number;
}

/** A bench player anyone can sign, in points per 100 possessions: the usual −2. */
export const REPLACEMENT = -2;
/** Offensive possessions this season before he's ranked: about 300 minutes. */
export const MIN_POSS = 600;

export const pointsAdded = (off: number, def: number, mpg: number) =>
  ((off + def - REPLACEMENT) * mpg) / 48;

const RATED = data.players as unknown as Record<string, [number, number, number]>;
const nbaId = new Map(
  (years.players as { name: string; nbaId?: string }[]).flatMap((p) =>
    p.nbaId ? [[nameKey(p.name), p.nbaId] as const] : [],
  ),
);

/** His rating, with points added if he's played this season. */
export function impactOf(name: string, mpg?: number): Impact | undefined {
  const r = RATED[nbaId.get(nameKey(name)) ?? ""];
  if (!r) return undefined;
  const [off, def, poss] = r;
  return {
    off,
    def,
    added: mpg === undefined ? undefined : pointsAdded(off, def, mpg),
    enough: poss >= MIN_POSS,
  };
}

/** Ranks everyone who has both numbers, on both. */
export function rankBoth(cards: { now?: number; impact?: Impact }[]) {
  const both = cards.filter(
    (c) => c.now !== undefined && c.impact?.enough && c.impact.added !== undefined,
  );
  [...both]
    .sort((a, b) => b.impact!.added! - a.impact!.added!)
    .forEach((c, i) => (c.impact!.rank = i + 1));
  [...both].sort((a, b) => b.now! - a.now!).forEach((c, i) => (c.impact!.gsRank = i + 1));
}

export const IMPACT_SOURCE = { name: data.source, url: data.sourceUrl, asOf: data.asOf };
const miss = (m: string) => check.preseason.find((p) => p.model === m)!;
export const IMPACT_CHECK = {
  ours: miss("Our projections and last season (in use)"),
  all: miss("All three"),
  /** Forecasting the rest of a season after this many games, with the rating and without. */
  during: check.inSeason,
};
