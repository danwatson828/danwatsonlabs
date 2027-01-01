import { rotationShift } from "@dwl/player-model/season";
import {
  updatedGs,
  rankAmong,
  roleOn,
  SKILLS,
  teamSkills,
  winsWithTeam,
  type FitPlayer,
  type Skill,
} from "@dwl/player-model/fit";
import { positionGroup } from "@dwl/player-model/stats";
import { nowGs } from "@/lib/now-gs";
import type { PlayerCard } from "@/lib/league";

/**
 * Player cards in the shape the fit model reads (player-model/fit), plus the words for it. Safe
 * in the browser: the trade lab uses it on whichever two teams are in the deal.
 */

export const SKILL_LABEL: Record<Skill, { label: string; short: string; tip: string }> = {
  fg3m: { label: "Three-point shooting", short: "Threes", tip: "Threes made per 36 minutes." },
  eff: {
    label: "Scoring efficiency",
    short: "Efficiency",
    tip: "True shooting: points per shot, counting threes and free throws.",
  },
  ast: { label: "Passing", short: "Passing", tip: "Assists per 36 minutes." },
  tov: {
    label: "Ball security",
    short: "Ball security",
    tip: "Turnovers per 36 minutes; fewer ranks higher.",
  },
  oreb: {
    label: "Offensive rebounding",
    short: "Off. rebounding",
    tip: "Offensive rebounds per 36 minutes.",
  },
  dreb: {
    label: "Defensive rebounding",
    short: "Def. rebounding",
    tip: "Defensive rebounds per 36 minutes.",
  },
  blk: { label: "Shot blocking", short: "Shot blocking", tip: "Blocks per 36 minutes." },
  stl: { label: "Steals", short: "Steals", tip: "Steals per 36 minutes." },
};

/** Ranked this low or lower of 30, a skill counts as a team need. */
export const NEED_RANK = 21;
/** This many standard deviations above the average rotation player, a skill is a strength. */
const STRONG = 0.75;

const GROUP_WORD: Record<string, string> = { G: "guard", F: "forward", C: "center" };

/** Everyone on a roster with a projection, or a rookie at his draft slot's average. */
export const fitRoster = (cards: readonly PlayerCard[]): FitPlayer[] =>
  cards.flatMap((c) => {
    const gs = nowGs(c);
    return gs === undefined
      ? []
      : [
          {
            key: c.key,
            gs,
            mpg: c.soFar ? updatedGs(c.mpg ?? c.soFar.mpg, c.soFar.mpg, c.soFar.gp) : c.mpg,
            group: positionGroup(c.pos),
            skills: c.skills,
          },
        ];
  });

/**
 * Wins over 82 games a roster gains from swapping `gone` for `added`. Players match by key: the
 * same player can come from two loads of the books.
 */
export function swapWins(
  roster: readonly PlayerCard[],
  gone: readonly PlayerCard[],
  added: readonly PlayerCard[],
  rates: { perGs: number; playerSd: number; winsPerPoint: number },
): number {
  const out = new Set(gone.map((c) => c.key));
  const after = [...roster.filter((c) => !out.has(c.key)), ...added];
  return rotationShift(fitRoster(roster), fitRoster(after), rates).mean * rates.winsPerPoint;
}

const ordinal = (n: number) => {
  const s = n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
};
export { ordinal as place };

/** "3rd on the team, 1st of 5 guards" */
export function roleText(roster: readonly FitPlayer[], key: string): string | undefined {
  const r = roleOn(roster, key);
  const group = roster.find((p) => p.key === key)?.group;
  if (!r) return undefined;
  const team = `${ordinal(r.rank)} on the team`;
  return group && r.groupRank
    ? `${team}, ${ordinal(r.groupRank)} of ${r.groupSize} ${GROUP_WORD[group]}${r.groupSize === 1 ? "" : "s"}`
    : team;
}

/** His standout skills, best first. */
export const strengthsOf = (c: PlayerCard): Skill[] =>
  c.skills
    ? SKILLS.filter((k) => c.skills![k] >= STRONG).sort((a, b) => c.skills![b] - c.skills![a])
    : [];

export type SkillRanks = Record<Skill, number>;

/** A roster's rank of 30 in each skill, against every other team's roster. */
export function skillRanks(
  roster: readonly FitPlayer[],
  others: readonly (readonly FitPlayer[])[],
): SkillRanks | undefined {
  const mine = teamSkills(roster);
  if (!mine) return undefined;
  const rest = others.flatMap((o) => teamSkills(o) ?? []);
  return Object.fromEntries(
    SKILLS.map((k) => [
      k,
      rankAmong(
        mine[k],
        rest.map((r) => r[k]),
      ),
    ]),
  ) as SkillRanks;
}

export { roleOn, SKILLS, winsWithTeam, type FitPlayer, type Skill };
