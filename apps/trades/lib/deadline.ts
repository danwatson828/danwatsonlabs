import "server-only";
import { NEED_RANK, SKILLS, type Skill } from "@/lib/fit-player";
import { capStatus } from "@/lib/cap-status";
import { booksOf, SEASONS, TEAMS, type PlayerCard } from "@/lib/league";
import { nowGs } from "@/lib/now-gs";
import { forecastOf, POSTSEASON } from "@/lib/season";
import { bestDeal, SELLER_TOP6, upgradeTargets, type UpgradeTarget } from "@/lib/targets";
import { teamSkillRanks, winsAdded } from "@/lib/team-fit";

/**
 * The trade deadline across the league: where every team stands, what it lacks, its best deal,
 * and the players on ending contracts whose teams are unlikely to finish top 6.
 */

/** At or above these odds of a top-6 seed, a team counts as likely in. */
export const LIKELY_TOP6 = 0.75;

export type Standing = "in" | "between" | "out";
export const standingOf = (top6: number): Standing =>
  top6 >= LIKELY_TOP6 ? "in" : top6 < SELLER_TOP6 ? "out" : "between";

export interface DeadlineTeam {
  code: string;
  top6: number;
  title: number;
  standing: Standing;
  cap: string;
  tight: boolean;
  /** Its two lowest-ranked skills, when they rank 21st or lower. */
  needs: { skill: Skill; rank: number }[];
  deal?: UpgradeTarget;
}

export const DEADLINE_TEAMS: DeadlineTeam[] = TEAMS.map((t) => {
  const ranks = teamSkillRanks(t.code);
  const top6 = forecastOf(t.code)!.playoff;
  const standing = standingOf(top6);
  const cap = capStatus(t.position);
  return {
    code: t.code,
    top6,
    title: POSTSEASON.find((p) => p.code === t.code)?.title ?? 0,
    standing,
    cap: cap.label,
    tight: cap.tight,
    needs: SKILLS.filter((k) => ranks[k] >= NEED_RANK)
      .map((skill) => ({ skill, rank: ranks[skill] }))
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 2),
    // Teams already out of it are looking past this season, which this doesn't measure.
    deal: standing === "out" ? undefined : upgradeTargets(t.code, 1)[0],
  };
}).sort((a, b) => b.top6 - a.top6 || b.title - a.title);

export interface EndingDeal {
  card: PlayerCard;
  /** The teams still in the race he helps most in a legal deal, best first. */
  fits: { code: string; deal: UpgradeTarget }[];
}

/** Teams tried for each player, best fits first. */
const TRIES = 6;
const SHOWN = 3;
/** A smaller gain than this is well inside the error on one player. */
export const MIN_WINS = 0.5;
/** Below this Game Score he's outside a normal rotation. */
const MIN_GS = 6;

export const ENDING_DEALS: EndingDeal[] = (() => {
  const inRace = DEADLINE_TEAMS.filter((t) => t.standing !== "out").map((t) => t.code);
  return DEADLINE_TEAMS.filter((t) => t.standing === "out")
    .flatMap((t) => booksOf(t.code))
    .filter(
      (c) =>
        !c.dead && c.salary > 0 && c.freeAgency?.season === SEASONS[1] && (nowGs(c) ?? 0) >= MIN_GS,
    )
    .map((card) => {
      const deals = inRace
        .map((code) => ({ code, most: winsAdded(code, card) }))
        .sort((a, b) => b.most - a.most)
        .slice(0, TRIES)
        .flatMap(({ code }) => {
          const deal = bestDeal(code, card);
          return deal && deal.wins >= MIN_WINS ? [{ code, deal }] : [];
        })
        .sort((a, b) => b.deal.wins - a.deal.wins);
      return { card, fits: deals.slice(0, SHOWN) };
    })
    .sort((a, b) => nowGs(b.card)! - nowGs(a.card)!);
})();
