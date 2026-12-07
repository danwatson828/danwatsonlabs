import { expandedAddOn, type LeagueYear } from "./league";

/**
 * One team's side of a trade, for salary matching.
 * Salaries are this season's, in whole dollars. Outgoing salaries should already
 * exclude unprotected salary where Art. VII §6(j)(6) applies.
 */
export interface MatchingSide {
  /** Salary of each player the team sends out. */
  outgoing: number[];
  /** Total salary of the players the team takes in. */
  incoming: number;
  /** Team Salary before the trade (decides whether the team has room). */
  teamSalaryBefore: number;
  /** Apron Team Salary after the trade (Art. VII §2(e)(1)). */
  apronSalaryAfter: number;
  /** The team signed someone with the taxpayer MLE this season (Art. VII §2(e)(2)(iii)). */
  usedTaxpayerMle?: boolean;
}

export type MatchingMethod = "room" | "standard" | "aggregated" | "expanded" | "none";

export type VerdictStatus = "legal" | "not_legal" | "cant_tell";

export interface MatchingVerdict {
  status: VerdictStatus;
  /**
   * The exception the team would use: the least restrictive one that fits the incoming salary
   * (room, then standard, then aggregated, then expanded), since using the expanded exception or
   * aggregating hard-caps the team (Art. VII §2(e)(4) rows E, H). If none fits, the most generous.
   */
  method: MatchingMethod;
  maxIncoming: number;
  incoming: number;
  /** How much incoming salary is over the limit (0 when legal). */
  shortBy: number;
  /** CBA citations behind the verdict. */
  rules: string[];
  explanation: string;
}

interface Option {
  method: Exclude<MatchingMethod, "none">;
  max: number;
  rule: string;
}

const ALLOWANCE = 250_000;

const usd = (n: number) => `$${Math.floor(n).toLocaleString("en-US")}`;

/**
 * Checks one team's salary matching in a simultaneous trade.
 * Each option the team may use is computed. The limit is the most generous one; the method is
 * the least restrictive one that fits, which is the one that decides any hard cap.
 */
export function checkSalaryMatching(side: MatchingSide, league: LeagueYear): MatchingVerdict {
  const out = side.outgoing.reduce((a, b) => a + b, 0);
  const overFirstApron = side.apronSalaryAfter > league.firstApron;
  const overSecondApron = side.apronSalaryAfter > league.secondApron;
  const allowance = overFirstApron ? 0 : ALLOWANCE; // Art. VII §6(j)(3)
  const rules: string[] = [];
  if (overFirstApron) rules.push("Art. VII §6(j)(3)");

  const options: Option[] = [];
  const room = league.salaryCap - side.teamSalaryBefore;
  if (room > 0) {
    options.push({ method: "room", max: room + allowance, rule: "Art. VII §6(j)(1)(v)" });
  }
  // Art. VII §6(n)(1): a team below the cap may use the standard or aggregated exception only
  // if it is below the cap by less than its exceptions. That test isn't modeled yet, so for a
  // team below the cap these options can only give "can't tell", never "legal".
  const belowCap = room > 0;
  const unsure: Option[] = [];
  const tpe = (o: Option) => (belowCap ? unsure : options).push(o);
  if (side.outgoing.length === 1) {
    tpe({ method: "standard", max: out + allowance, rule: "Art. VII §6(j)(1)(i)" });
  }
  if (side.outgoing.length >= 2) {
    if (overSecondApron) rules.push("Art. VII §2(e)(4) row H");
    else tpe({ method: "aggregated", max: out + allowance, rule: "Art. VII §6(j)(1)(ii)" });
  }
  if (out > 0) {
    if (overFirstApron) rules.push("Art. VII §2(e)(4) row E");
    else if (side.usedTaxpayerMle) rules.push("Art. VII §2(e)(2)(iii)");
    else {
      const max = Math.max(
        Math.min(2 * out + ALLOWANCE, out + expandedAddOn(league)),
        1.25 * out + ALLOWANCE,
      );
      options.push({ method: "expanded", max, rule: "Art. VII §6(j)(1)(iv)" });
    }
  }

  const best = options.reduce<Option | undefined>(
    (b, o) => (!b || o.max > b.max ? o : b),
    undefined,
  );
  const maxIncoming = best?.max ?? 0;
  const ORDER: Option["method"][] = ["room", "standard", "aggregated", "expanded"];
  const used = ORDER.map((m) => options.find((o) => o.method === m)).find(
    (o): o is Option => o !== undefined && side.incoming <= o.max,
  );
  const method = (used ?? best)?.method ?? "none";
  if (used ?? best) rules.unshift((used ?? best)!.rule);

  if (side.incoming <= maxIncoming || side.incoming === 0) {
    return {
      status: "legal",
      method: side.incoming === 0 ? "none" : method,
      maxIncoming,
      incoming: side.incoming,
      shortBy: 0,
      rules,
      explanation:
        side.incoming === 0
          ? "Takes back no salary, so there is nothing to match."
          : `Takes in ${usd(side.incoming)}, within the ${label(method)} (up to ${usd(used?.max ?? maxIncoming)}).`,
    };
  }

  const unsureFit = unsure.find((o) => side.incoming <= o.max);
  if (unsureFit) {
    return {
      status: "cant_tell",
      method: unsureFit.method,
      maxIncoming,
      incoming: side.incoming,
      shortBy: side.incoming - maxIncoming,
      rules: [...rules, unsureFit.rule, "Art. VII §6(n)(1)"],
      explanation: `Takes in ${usd(side.incoming)}. That fits the ${label(unsureFit.method)} (up to ${usd(unsureFit.max)}), but a team under the cap can use it only if it is under by less than its exceptions, which isn't checked yet.`,
    };
  }

  // Room measured after outgoing salary leaves would allow more. The CBA text doesn't say
  // which reading is right (trade-rules.md, Not verified #4), so don't guess.
  const roomAfterOut = league.salaryCap - (side.teamSalaryBefore - out);
  if (out > 0 && roomAfterOut > 0 && side.incoming <= roomAfterOut + allowance) {
    return {
      status: "cant_tell",
      method: "room",
      maxIncoming,
      incoming: side.incoming,
      shortBy: side.incoming - maxIncoming,
      rules: [...rules, "Art. VII §6(j)(1)(v)"],
      explanation: `Takes in ${usd(side.incoming)}. That fits the team's cap room only if its outgoing salary leaves before room is measured, which the CBA text doesn't settle.`,
    };
  }

  const shortBy = side.incoming - maxIncoming;
  return {
    status: "not_legal",
    method,
    maxIncoming,
    incoming: side.incoming,
    shortBy,
    rules,
    explanation:
      `Takes in ${usd(side.incoming)}, but the most it can take back is ${usd(maxIncoming)}` +
      (best ? ` (${label(method)})` : "") +
      `. It needs to send out more salary or take in ${usd(Math.ceil(shortBy))} less.` +
      (overFirstApron
        ? " Over the first apron after the trade, it can take back at most 100%."
        : ""),
  };
}

function label(method: MatchingMethod): string {
  switch (method) {
    case "room":
      return "cap room plus $250,000";
    case "standard":
      return "standard traded player exception";
    case "aggregated":
      return "aggregated traded player exception";
    case "expanded":
      return "expanded traded player exception";
    case "none":
      return "no exception";
  }
}
