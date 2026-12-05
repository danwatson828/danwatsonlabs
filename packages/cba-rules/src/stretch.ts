import type { LeagueYear } from "./league";

/**
 * Stretching a waived player's salary: Art. VII §7(d)(6). docs/cba/waivers-and-stretch.md.
 * Not modeled: set-off when he signs elsewhere, the §7(d)(5) buyout allocation, and the
 * re-signing bans in §7(d)(6)(iii)(B)–(C).
 */

export interface StretchInput {
  /** Salary still owed after waiving, this Salary Cap Year first. Player option years included. */
  remaining: number[];
  /** "offseason": elected July 1–Aug 31. "season": Sept 1–June 30. */
  when: "offseason" | "season";
  /** Waived players' salary already on the books, by year, aligned with `remaining`. */
  existingDeadMoney?: number[];
}

export interface StretchResult {
  allowed: boolean;
  /** Cap charge by year, this Salary Cap Year first. The unstretched charge if not allowed. */
  schedule: number[];
  rule: string;
  reason: string;
}

const $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function stretchWaived(input: StretchInput, league: LeagueYear): StretchResult {
  const { remaining, when } = input;
  const unstretched = (rule: string, reason: string): StretchResult => ({
    allowed: false,
    schedule: [...remaining],
    rule,
    reason,
  });

  let schedule: number[];
  let rule: string;
  if (when === "offseason") {
    // (B): everything, over 2 × seasons remaining (including the upcoming one) + 1.
    rule = "Art. VII §7(d)(6)(i)(B)";
    const years = 2 * remaining.length + 1;
    const total = remaining.reduce((a, b) => a + b, 0);
    schedule = Array<number>(years).fill(total / years);
  } else {
    // (A): this year unchanged; later years over 2 × seasons after this one + 1.
    rule = "Art. VII §7(d)(6)(i)(A)";
    const later = remaining.slice(1);
    if (later.length === 0)
      return unstretched(
        "Art. VII §7(d)(6)(i)",
        "It's the last season of his contract. That can be stretched only if he's waived July 1–Aug 31, before it starts.",
      );
    const years = 2 * later.length + 1;
    const total = later.reduce((a, b) => a + b, 0);
    schedule = [remaining[0]!, ...Array<number>(years).fill(total / years)];
  }

  // (iii)(A): waived players can't pass 15% of this year's cap in any future year.
  const limit = 0.15 * league.salaryCap;
  const dead = input.existingDeadMoney ?? [];
  const len = Math.max(schedule.length, dead.length);
  for (let i = 1; i < len; i++) {
    const total = (schedule[i] ?? 0) + (dead[i] ?? 0);
    if (total > limit)
      return unstretched(
        "Art. VII §7(d)(6)(iii)(A)",
        `Waived players would count ${$(total)} in year ${i + 1}, over 15% of the cap (${$(limit)}).`,
      );
  }

  return {
    allowed: true,
    schedule,
    rule,
    reason: `Spread over ${schedule.length - (when === "season" ? 1 : 0)} seasons.`,
  };
}
