import { rotationLoss, type RotationPlayer } from "./season";

/**
 * A player inside one team: what he adds to that roster, where he ranks on it, and how the
 * roster's skills compare with the league (docs/evals/team-fit-v0.md). Wins come only from the
 * top-8 strength model the forecast uses. Skills are shown beside them and never added in: on
 * past seasons roster balance improved the forecast by about 2%.
 */

export const SKILLS = ["fg3m", "eff", "ast", "tov", "oreb", "dreb", "blk", "stl"] as const;
export type Skill = (typeof SKILLS)[number];
/** Standard deviations from the average rotation player. Higher is always better. */
export type Skills = Record<Skill, number>;

export interface FitPlayer extends RotationPlayer {
  /** Projected minutes a game. */
  mpg?: number;
  group?: string;
  skills?: Skills;
}

/**
 * How many games this season a projection is worth (docs/evals/team-fit-v0.md, "This season's
 * games"). 8 missed the rest of a player's season least on 2002-14, and held on 2015-25, for
 * veterans and for rookies starting from their draft slot's average.
 */
export const PROJECTION_GAMES = 8;

/**
 * The same for each skill's per-36 rate (docs/evals/team-fit-v0.md, "Skills this season").
 * Passing and threes settle quickly; efficiency and steals take most of a season.
 */
export const SKILL_GAMES: Record<Skill, number> = {
  fg3m: 12,
  ast: 12,
  oreb: 24,
  dreb: 24,
  blk: 24,
  tov: 24,
  eff: 48,
  stl: 64,
};

/** Skill rates for the rest of the season: past seasons' rates, updated by his games so far. */
export const updatedSkills = (past: Skills, soFar: Skills, games: number): Skills =>
  Object.fromEntries(
    SKILLS.map((k) => [
      k,
      (SKILL_GAMES[k] * past[k] + games * soFar[k]) / (SKILL_GAMES[k] + games),
    ]),
  ) as Skills;

/** Game Score per game for the rest of the season: his projection, updated by his games so far. */
export const updatedGs = (projected: number, soFar: number, games: number) =>
  (PROJECTION_GAMES * projected + games * soFar) / (PROJECTION_GAMES + games);

/** Spread of the miss on the rest of his season, by games played (docs/evals/team-fit-v0.md). */
const SPREAD: readonly (readonly [number, number])[] = [
  [5, 2.26],
  [10, 2.15],
  [20, 2.05],
];

/** How far a player's updated Game Score can miss: the projection's own spread until he plays. */
export const spreadAfter = (games: number, projectionSd: number): number =>
  Math.min(projectionSd, ...SPREAD.filter(([n]) => games >= n).map(([, sd]) => sd));

/**
 * How much of an in-season change in a player's Game Score carries into each later season
 * (docs/evals/team-fit-v0.md, "Later seasons"): 0.60 to 0.73 fitted through 2014, one to four
 * seasons out, and 0.76 to 0.81 on the seasons after.
 */
export const CHANGE_CARRIED = 0.7;

/**
 * The same for a rookie against his draft slot's average (docs/evals/team-fit-v0.md, "Rookies"):
 * 0.84 to 0.96 fitted on seasons through 2011, 0.91 to 0.93 after.
 */
export const ROOKIE_CHANGE_CARRIED = 0.9;

/** Projected Game Scores, this season first, updated by this season's games. */
export const updatedAhead = (
  projected: readonly number[],
  soFar?: { gs: number; gp: number },
): number[] => {
  if (!soFar || !projected.length) return [...projected];
  const change = updatedGs(projected[0]!, soFar.gs, soFar.gp) - projected[0]!;
  return projected.map((gs, i) => gs + change * (i === 0 ? 1 : CHANGE_CARRIED));
};

const byGs = (a: RotationPlayer, b: RotationPlayer) => b.gs - a.gs;

/** Wins per 82 games the team loses without him, with everyone else moving up a spot. */
export function winsWithTeam(
  roster: readonly RotationPlayer[],
  key: string,
  opts: { perGs: number; winsPerPoint: number; size?: number },
): number {
  return rotationLoss(roster, new Set([key]), opts.size) * opts.perGs * opts.winsPerPoint;
}

export interface Role {
  /** Rank on the team by projection, 1 = best. */
  rank: number;
  inRotation: boolean;
  /** Rank among the team's players at his position. */
  groupRank?: number;
  groupSize?: number;
}

/** Where a player stands on a roster, overall and at his position. */
export function roleOn(roster: readonly FitPlayer[], key: string, size = 8): Role | undefined {
  const sorted = [...roster].sort(byGs);
  const i = sorted.findIndex((p) => p.key === key);
  if (i < 0) return undefined;
  const group = sorted[i]!.group;
  const same = group ? sorted.filter((p) => p.group === group) : [];
  return {
    rank: i + 1,
    inRotation: i < size,
    ...(group && {
      groupRank: same.findIndex((p) => p.key === key) + 1,
      groupSize: same.length,
    }),
  };
}

/** A roster's skills: its top `size` players' averages, weighted by projected minutes. */
export function teamSkills(roster: readonly FitPlayer[], size = 8): Skills | undefined {
  const top = roster
    .filter((p): p is FitPlayer & { skills: Skills; mpg: number } => !!p.skills && !!p.mpg)
    .sort(byGs)
    .slice(0, size);
  const minutes = top.reduce((a, p) => a + p.mpg, 0);
  if (!minutes) return undefined;
  return Object.fromEntries(
    SKILLS.map((k) => [k, top.reduce((a, p) => a + p.skills[k] * p.mpg, 0) / minutes]),
  ) as Skills;
}

/** 1 = best. `others` leaves the team itself out. */
export const rankAmong = (value: number, others: readonly number[]) =>
  others.filter((o) => o > value).length + 1;

/**
 * How much of a roster change's value on paper shows up in the rest of that season, and its
 * standard error. From 434 midseason roster changes, 2004-05 to 2025-26
 * (docs/evals/team-fit-v0.md, "Do midseason trades deliver?").
 */
export const MIDSEASON_SHARE = 0.6;
export const MIDSEASON_SHARE_SE = 0.15;
