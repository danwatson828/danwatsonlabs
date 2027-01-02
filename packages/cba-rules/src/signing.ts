import type { LeagueYear } from "./league";
import type { Apron } from "./trade";

/**
 * Signing a free agent: which exception a team can use, how much and for how long.
 * Art. VII §6(d) bi-annual, §6(e) non-taxpayer MLE, §6(f) taxpayer MLE, §6(g) room MLE,
 * §6(i) minimum, §6(n)(1) who may use them, §2(e)(4) rows A, B, K. docs/cba/exceptions.md.
 *
 * Not modeled: cap holds and renouncing them, the Disabled Player Exception, Bird rights
 * (re-signing your own players), max-salary limits, and §6(f)(5) (a small non-taxpayer MLE
 * signing deemed the taxpayer MLE); the taxpayer MLE option covers that case.
 */

export function exceptionAmounts(league: LeagueYear) {
  return {
    nonTaxpayerMle: 0.0912 * league.salaryCap,
    taxpayerMle: (5_000_000 * league.salaryCap) / league.salaryCap2023_24,
    roomMle: 0.05678 * league.salaryCap,
    biAnnual: 0.0332 * league.salaryCap,
  };
}

export interface SigningTeam {
  teamSalary: number;
  /** Apron Team Salary; defaults to Team Salary. */
  apronSalary?: number;
  hardCappedAt?: Apron;
  /** First-year salary already signed with each exception this season. */
  used?: { nonTaxpayerMle?: number; taxpayerMle?: number; roomMle?: number; biAnnual?: number };
  usedBiAnnualLastSeason?: boolean;
  /** Already signed someone into cap room: its other exceptions are gone (§6(n)(2)). */
  usedRoom?: boolean;
}

export interface Offer {
  firstYearSalary: number;
  years: number;
  /** A minimum-salary contract (no bonuses). */
  minimum?: boolean;
}

export type SigningException =
  "cap_room" | "non_taxpayer_mle" | "bi_annual" | "taxpayer_mle" | "room_mle" | "minimum";

export const EXCEPTION_LABEL: Record<SigningException, string> = {
  cap_room: "Cap room",
  non_taxpayer_mle: "Non-taxpayer mid-level",
  bi_annual: "Bi-annual",
  taxpayer_mle: "Taxpayer mid-level",
  room_mle: "Room mid-level",
  minimum: "Minimum",
};

export interface SigningOption {
  exception: SigningException;
  /** The team can use this exception at all. */
  available: boolean;
  /** This offer fits it: salary, length and any hard cap. */
  fits: boolean;
  maxFirstYear: number;
  maxYears?: number;
  hardCapAfter?: Apron;
  reason: string;
  rules: string[];
}

export interface SigningResult {
  options: SigningOption[];
  best?: SigningOption;
  headline: string;
}

const $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const tighter = (a?: Apron, b?: Apron): Apron | undefined =>
  a === "first" || b === "first" ? "first" : (a ?? b);

export function signingOptions(team: SigningTeam, offer: Offer, league: LeagueYear): SigningResult {
  const amt = exceptionAmounts(league);
  const used = team.used ?? {};
  const apron = team.apronSalary ?? team.teamSalary;
  const apronAfter = apron + offer.firstYearSalary;
  const level = (a?: Apron) =>
    a === "first" ? league.firstApron : a === "second" ? league.secondApron : Infinity;

  const usedRoomMle = (used.roomMle ?? 0) > 0;
  const usedOtherMle =
    (used.nonTaxpayerMle ?? 0) > 0 || (used.taxpayerMle ?? 0) > 0 || (used.biAnnual ?? 0) > 0;
  const ntLeft = Math.max(0, amt.nonTaxpayerMle - (used.nonTaxpayerMle ?? 0));
  const baeOpen = !usedRoomMle && !team.usedBiAnnualLastSeason;
  const baeLeft = baeOpen ? Math.max(0, amt.biAnnual - (used.biAnnual ?? 0)) : 0;
  const room = Math.max(0, league.salaryCap - team.teamSalary);
  // §6(n)(1): exceptions only if at/over the cap or under it by less than the exceptions.
  const roomTeam = team.usedRoom || (room > 0 && room >= ntLeft + baeLeft && !usedOtherMle);

  const option = (
    exception: SigningException,
    o: {
      available: boolean;
      blocked?: string;
      max: number;
      maxYears?: number;
      triggers?: Apron;
      rules: string[];
    },
  ): SigningOption => {
    const hardCapAfter = o.available ? tighter(team.hardCappedAt, o.triggers) : team.hardCappedAt;
    const base = {
      exception,
      maxFirstYear: o.max,
      maxYears: o.maxYears,
      hardCapAfter,
      rules: o.rules,
    };
    if (!o.available) return { ...base, available: false, fits: false, reason: o.blocked ?? "" };
    if (offer.firstYearSalary > o.max)
      return {
        ...base,
        available: true,
        fits: false,
        reason: `Offer is above the ${$(o.max)} available.`,
      };
    if (o.maxYears !== undefined && offer.years > o.maxYears)
      return { ...base, available: true, fits: false, reason: `Limited to ${o.maxYears} seasons.` };
    if (apronAfter > level(hardCapAfter))
      return {
        ...base,
        available: true,
        fits: false,
        reason: `Using it hard-caps the team at the ${hardCapAfter} apron (${$(level(hardCapAfter))}), and this deal takes payroll to ${$(apronAfter)}.`,
      };
    return {
      ...base,
      available: true,
      fits: true,
      reason: hardCapAfter
        ? `Fits; the team is hard-capped at the ${hardCapAfter} apron for the rest of the season.`
        : "Fits.",
    };
  };

  const options: SigningOption[] = [
    option("cap_room", {
      available: room > 0 && roomTeam,
      blocked:
        room > 0
          ? "Under the cap by less than its exceptions, so it uses those instead."
          : "No cap room.",
      max: room,
      rules: ["Art. VII §6 (opening sentence)"],
    }),
    option("non_taxpayer_mle", {
      available: !roomTeam && !usedRoomMle && ntLeft > 0 && apron <= league.firstApron,
      blocked: roomTeam
        ? "A team with this much room uses cap room and the room mid-level instead."
        : usedRoomMle
          ? "Already used the room mid-level this season."
          : apron > league.firstApron
            ? "Over the first apron: only the taxpayer mid-level is left."
            : "Already used in full.",
      max: ntLeft,
      maxYears: 4,
      triggers: "first",
      rules: ["Art. VII §6(e)", "Art. VII §6(n)(1)", "Art. VII §2(e)(4) row B"],
    }),
    option("bi_annual", {
      available: !roomTeam && baeLeft > 0 && apron <= league.firstApron,
      blocked: team.usedBiAnnualLastSeason
        ? "Used last season; it can't be used two seasons running."
        : roomTeam
          ? "A team with this much room uses cap room and the room mid-level instead."
          : usedRoomMle
            ? "Already used the room mid-level this season."
            : apron > league.firstApron
              ? "Over the first apron."
              : "Already used in full.",
      max: baeLeft,
      maxYears: 2,
      triggers: "first",
      rules: ["Art. VII §6(d)", "Art. VII §6(n)(1)", "Art. VII §2(e)(4) row A"],
    }),
    option("taxpayer_mle", {
      available:
        !usedRoomMle &&
        team.hardCappedAt !== "first" &&
        (used.nonTaxpayerMle ?? 0) === 0 &&
        apronAfter > league.firstApron,
      blocked:
        team.hardCappedAt === "first"
          ? "Hard-capped at the first apron; this exception is for teams above it."
          : usedRoomMle
            ? "Already used the room mid-level this season."
            : (used.nonTaxpayerMle ?? 0) > 0
              ? "Already used the non-taxpayer mid-level this season."
              : "Only for a team above the first apron after signing.",
      max: Math.max(0, amt.taxpayerMle - (used.taxpayerMle ?? 0)),
      maxYears: 2,
      triggers: "second",
      rules: ["Art. VII §6(f)", "Art. VII §2(e)(4) row K"],
    }),
    option("room_mle", {
      available: roomTeam && !usedOtherMle,
      blocked: usedOtherMle
        ? "Already used another mid-level or the bi-annual this season."
        : "Only for a team under the cap by more than its exceptions.",
      max: Math.max(0, amt.roomMle - (used.roomMle ?? 0)),
      maxYears: 3,
      rules: ["Art. VII §6(g)", "Art. VII §6(n)(1)"],
    }),
    option("minimum", {
      available: !!offer.minimum,
      blocked: "Only for a minimum-salary contract.",
      max: offer.minimum ? offer.firstYearSalary : 0,
      maxYears: 2,
      rules: ["Art. VII §6(i)"],
    }),
  ];

  const best = options.find((o) => o.fits);
  const headline = best
    ? `Yes, they can sign him with the ${EXCEPTION_LABEL[best.exception].toLowerCase()}${best.exception === "cap_room" ? "" : " exception"}.`
    : `No, they can't sign him at ${$(offer.firstYearSalary)} for ${offer.years} ${offer.years === 1 ? "season" : "seasons"} with any exception.`;
  return { options, best, headline };
}
