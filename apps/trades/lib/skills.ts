import "server-only";
import { perGameOf, type Rates } from "@dwl/player-model";
import { SKILLS, updatedSkills, type Skill, type Skills } from "@dwl/player-model/fit";
import { PROJECTIONS, projectionOf } from "@/lib/players";
import { profileOf, type Profile } from "@/lib/profiles";
import { seasonLine } from "@/lib/so-far";

/**
 * What a player does on the court, as per-36 rates: his projected line updated by this season's
 * games, each skill at its own speed (docs/evals/team-fit-v0.md, "Skills this season").
 */

/** Rates oriented so higher is better. */
function rates(mpg: number, g: Rates): Skills {
  const per36 = (x: number) => (x * 36) / mpg;
  const shots = 2 * (g.fga + 0.44 * g.fta);
  return {
    fg3m: per36(g.fg3m),
    eff: shots ? g.pts / shots : 0.5,
    ast: per36(g.ast),
    tov: -per36(g.tov),
    oreb: per36(g.oreb),
    dreb: per36(g.dreb),
    blk: per36(g.blk),
    stl: per36(g.stl),
  };
}

const skillMap = (f: (k: Skill) => number) =>
  Object.fromEntries(SKILLS.map((k) => [k, f(k)])) as Skills;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Players projected for 15 or more minutes a game: who "average" means. */
const POOL = PROJECTIONS.filter((p) => p.mpg >= 15);
const PAST = POOL.map((p) => rates(p.mpg, p.perGame));
const AVERAGE = skillMap((k) => mean(PAST.map((r) => r[k])));

function current(past: Skills, profile: Profile | undefined): Skills {
  const l = seasonLine(profile);
  return l && l.min > 0 ? updatedSkills(past, rates(l.min / l.gp, perGameOf(l)), l.gp) : past;
}

const NOW = POOL.map((p, i) => current(PAST[i]!, profileOf(p.id)));
const MEAN = skillMap((k) => mean(NOW.map((r) => r[k])));
const SD = skillMap((k) => Math.sqrt(mean(NOW.map((r) => (r[k] - MEAN[k]) ** 2))));

/**
 * His skills now, in standard deviations from the average rotation player. A rookie starts from
 * that average, so he needs games to stand out. Undefined with no past seasons and no games.
 */
export function skillsNow(id: number | undefined, profile: Profile | undefined) {
  const proj = id === undefined ? undefined : projectionOf(id);
  if (!proj?.mpg && !seasonLine(profile)) return undefined;
  const r = current(proj?.mpg ? rates(proj.mpg, proj.perGame) : AVERAGE, profile);
  return skillMap((k) => Math.round(((r[k] - MEAN[k]) / SD[k]) * 100) / 100);
}
