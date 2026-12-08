import { describe, expect, it } from "vitest";
import { rotationLoss, type Played } from "@dwl/player-model/season";
import history from "../../../data/nba/games.json";
import missedData from "../../../data/nba/games_missed.json";
import current from "../../../data/nba/season_games.json";
import playedData from "../../../data/nba/season_played.json";
import {
  bookIds,
  currentAbsences,
  espnIdOf,
  outsBefore,
  parseRuns,
  pastAbsences,
  type GameAbsences,
} from "@/lib/absences";
import { SEASON_ROSTERS } from "@/lib/model-lab";
import { BOOKS } from "@/lib/season";

/**
 * Who sat each game (docs/evals/season-sim-v1.md, "Injuries"): the files read back into the
 * games they describe, players matched to their ESPN ids, and who is out on a given morning.
 */

describe("parseRuns", () => {
  it("reads runs of game numbers", () => {
    expect([...parseRuns("3-5,9")]).toEqual([3, 4, 5, 9]);
    expect([...parseRuns("1")]).toEqual([1]);
    expect(parseRuns("").size).toBe(0);
  });
});

describe("matching today's books to ESPN ids", () => {
  it("finds an id for every player the forecast counts", () => {
    const ids = bookIds(BOOKS);
    const missing = [...BOOKS].flatMap(([team, ps]) =>
      ps.filter((p) => !ids.has(p.key)).map((p) => `${team} ${p.name}`),
    );
    expect(missing).toEqual([]);
  });

  it("matches a name written without its suffix, and nothing for a stranger", () => {
    expect(espnIdOf("DAL", "Dereck Lively")).toBe(espnIdOf("DAL", "Dereck Lively II"));
    expect(espnIdOf("DAL", "Dereck Lively")).toBeDefined();
    expect(espnIdOf("DAL", "Nobody Atall")).toBeUndefined();
  });
});

describe("past seasons", () => {
  const MISSED = missedData.missed as Record<string, Record<string, Record<string, string>>>;
  const season = (missedData.seasons as number[])[1]!;
  const games = (history.seasons as unknown as Record<string, Played[]>)[String(season)]!;
  const rosters = SEASON_ROSTERS.get(season)!;
  const sides = pastAbsences(season, games, rosters);

  it("numbers each team's games 1 to 82 in order", () => {
    const seen = new Map<string, number[]>();
    games.forEach(([, h, a], i) => {
      seen.set(h, [...(seen.get(h) ?? []), sides[i]!.home.n]);
      seen.set(a, [...(seen.get(a) ?? []), sides[i]!.away.n]);
    });
    for (const ns of seen.values()) expect(ns).toEqual(ns.map((_, i) => i + 1));
  });

  it("marks exactly the games the file lists as missed, and costs them by rotationLoss", () => {
    let checked = 0;
    games.forEach(([, h, a], i) => {
      for (const [team, side] of [
        [h, sides[i]!.home],
        [a, sides[i]!.away],
      ] as const) {
        const roster = rosters.get(team) ?? [];
        for (const p of roster) {
          const missed = parseRuns(MISSED[String(season)]?.[team]?.[p.key] ?? "");
          expect(side.sat.has(p.key)).toBe(missed.has(side.n));
          checked++;
        }
        expect(side.lost).toBe(rotationLoss(roster, side.sat));
      }
    });
    expect(checked).toBeGreaterThan(10_000);
  });
});

describe("this season", () => {
  const PLAYED = current.played as unknown as Played[];
  const sides = currentAbsences(PLAYED, BOOKS);
  const ids = bookIds(BOOKS);
  const played = playedData.played as Record<string, Record<string, string>>;
  const games = playedData.games as Record<string, number>;

  it("has a player on the books sit every team game he didn't play", () => {
    for (const [team, ps] of BOOKS)
      for (const p of ps) {
        const sat = PLAYED.filter(
          ([, h, a], i) =>
            (h === team && sides[i]!.home.sat.has(p.key)) ||
            (a === team && sides[i]!.away.sat.has(p.key)),
        ).length;
        const was = parseRuns(played[team]?.[ids.get(p.key)!] ?? "").size;
        expect(sat).toBe((games[team] ?? 0) - was);
      }
  });
});

describe("outsBefore: who is out on a morning, and until when", () => {
  // Team A plays four games; B and C split them. x sits games 2 and 3; y sits from game 3 on.
  const games: Played[] = [
    ["2026-11-01", "A", "B", 100, 90],
    ["2026-11-03", "C", "A", 100, 90],
    ["2026-11-05", "A", "B", 100, 90],
    ["2026-11-07", "C", "A", 100, 90],
  ];
  const side = (n: number, sat: string[]) => ({ n, sat: new Set(sat), lost: 0 });
  const absences: GameAbsences[] = [
    { home: side(1, []), away: side(1, []) },
    { home: side(1, []), away: side(2, ["x"]) },
    { home: side(3, ["x", "y"]), away: side(2, []) },
    { home: side(2, []), away: side(4, ["y"]) },
  ];

  it("takes whoever sat the team's last game, back the day he next played", () => {
    const outs = outsBefore(games, absences, 2, () => undefined);
    expect(outs.get("A")).toEqual([{ key: "x", until: "2026-11-07" }]);
    expect(outs.has("B")).toBe(false);
  });

  it("uses the fallback for a player who hasn't played since, and drops him without one", () => {
    expect(outsBefore(games, absences, 3, () => "2026-12-01").get("A")).toEqual([
      { key: "x", until: "2026-11-07" },
      { key: "y", until: "2026-12-01" },
    ]);
    expect(outsBefore(games, absences, 3, () => undefined).get("A")).toEqual([
      { key: "x", until: "2026-11-07" },
    ]);
  });

  it("before a team's first game, takes whoever sat that game", () => {
    const early: GameAbsences[] = [
      { home: side(1, ["z"]), away: side(1, []) },
      ...absences.slice(1),
    ];
    expect(outsBefore(games, early, 0, () => undefined).get("A")).toEqual([
      { key: "z", until: "2026-11-03" },
    ]);
  });
});
