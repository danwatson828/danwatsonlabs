import { describe, expect, it } from "vitest";
import type { Played } from "@dwl/player-model/season";
import history from "../../../data/nba/games.json";
import { MISSED_SEASONS, pastAbsences } from "@/lib/absences";
import { SEASON_ROSTERS } from "@/lib/model-lab";

/**
 * Does the next man up matter? (docs/evals/team-fit-v0.md, "Does depth count?"). "Wins added"
 * charges a team for its missing player minus the man who moves up. Real games say whether that
 * is right: margin on the Game Score sitting out and the Game Score moving up to replace it,
 * with every team's season as its own level.
 */

/** Takes each team's season level and home court out of a per-game series, in place. */
function withinTeams(games: readonly Played[], xs: number[]): number[] {
  const teams = new Set(games.flatMap(([, h, a]) => [h, a]));
  for (let round = 0; round < 60; round++) {
    const home = xs.reduce((a, x) => a + x, 0) / xs.length;
    xs = xs.map((x) => x - home);
    const sum = new Map([...teams].map((t) => [t, { s: 0, n: 0 }]));
    games.forEach(([, h, a], i) => {
      const [H, A] = [sum.get(h)!, sum.get(a)!];
      H.s += xs[i]!;
      H.n++;
      A.s -= xs[i]!;
      A.n++;
    });
    // Half a step: both teams in a game move at once.
    const level = new Map([...sum].map(([t, { s, n }]) => [t, s / n / 2]));
    xs = xs.map((x, i) => x - level.get(games[i]![1])! + level.get(games[i]![2])!);
  }
  return xs;
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);

describe("depth, on real games", () => {
  const margin: number[] = [];
  const out: number[] = [];
  const up: number[] = [];
  for (const season of MISSED_SEASONS) {
    const games = (history.seasons as unknown as Record<string, Played[]>)[String(season)];
    const rosters = SEASON_ROSTERS.get(season);
    if (!games || !rosters) continue;
    const sides = pastAbsences(season, games, rosters);
    const top = new Map(
      [...rosters].map(([t, r]) => [t, [...r].sort((a, b) => b.gs - a.gs).slice(0, 8)]),
    );
    const sitting = (team: string, sat: ReadonlySet<string>) =>
      top.get(team)!.reduce((s, p) => s + (sat.has(p.key) ? p.gs : 0), 0);
    const gone = games.map(
      ([, h, a], i) => sitting(h, sides[i]!.home.sat) - sitting(a, sides[i]!.away.sat),
    );
    const lost = sides.map((s) => s.home.lost - s.away.lost);
    margin.push(
      ...withinTeams(
        games,
        games.map(([, , , hs, as]) => hs - as),
      ),
    );
    out.push(...withinTeams(games, gone));
    up.push(
      ...withinTeams(
        games,
        gone.map((g, i) => g - lost[i]!),
      ),
    );
  }

  it("a replacement gives back about what his projection says", () => {
    const [oo, uu, ou] = [dot(out, out), dot(up, up), dot(out, up)];
    const [om, um] = [dot(out, margin), dot(up, margin)];
    const det = oo * uu - ou * ou;
    const cost = (om * uu - um * ou) / det;
    const back = (um * oo - om * ou) / det;
    expect(margin.length).toBeGreaterThan(11_000);
    expect(cost).toBeCloseTo(-0.24, 1);
    // 1 would mean depth counts in full, 0 that it doesn't matter. 1.08 when written up.
    expect(-back / cost).toBeGreaterThan(0.85);
    expect(-back / cost).toBeLessThan(1.3);
  });
});
