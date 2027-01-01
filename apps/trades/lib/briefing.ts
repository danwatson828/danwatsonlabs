import "server-only";
import { addDays, daysBetween } from "@dwl/cba-rules";
import { simulateRest } from "@dwl/player-model/season";
import { m1 } from "@/components/ui";
import { teamByCode, fullName } from "@/lib/nba-teams";
import { profileOf } from "@/lib/profiles";
import { ordinal } from "@/lib/ranks";
import {
  FIXTURES,
  FORECAST_RUNS,
  FORECAST_SEED,
  forecastOf,
  KNOWN,
  MODEL,
  preseasonOf,
  rankBy,
  standingsOf,
  teamNow,
  TEAMS_NOW,
} from "@/lib/season";
import { SEASONS } from "@/lib/league";
import { teamView, type TeamView } from "@/lib/team-view";
import { dateOf, TODAY } from "@/lib/timing";
import { nextCall } from "@/lib/contract-calls";

/**
 * The executive briefing for one team: where it stands, what the forecast says and why, and the
 * few things that need a decision, ranked. Each item is computed from the same data as the
 * detail pages; this file only chooses what to say first.
 */

export const pct = (x: number) =>
  x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`;
export const pts = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;
/** pct() for use inside a sentence. */
const inWords = (x: number) =>
  x >= 0.995 ? "better than 99%" : x <= 0.005 ? "less than 1%" : pct(x);
/** "4.2 points a game better than average", so a rating never needs decoding. */
export const vsAverage = (x: number) =>
  Math.abs(x) < 0.05
    ? "right at average"
    : `${Math.abs(x).toFixed(1)} points a game ${x > 0 ? "better" : "worse"} than average`;
const listOf = (names: string[]) =>
  names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const date = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** What one more point of strength per game, from now on, is worth: same seed, same draws. */
export function pointValue(code: string, points = 1) {
  const base = forecastOf(code)!;
  const shifted = simulateRest(TEAMS_NOW, FIXTURES, MODEL, {
    runs: FORECAST_RUNS,
    seed: FORECAST_SEED,
    shift: { [code]: { mean: points, sd: 0 } },
    ...KNOWN,
  }).teams.find((t) => t.code === code)!;
  return {
    wins: shifted.mean - base.mean,
    playoff: shifted.playoff - base.playoff,
    postseason: shifted.playoff + shifted.playIn - base.playoff - base.playIn,
  };
}

export type Tone = "act" | "watch" | "note";
export interface Item {
  tone: Tone;
  /** Due within weeks: it leads the page. */
  urgent?: boolean;
  title: string;
  detail: string;
  href?: string;
  cta?: string;
}

const LINE_RULES: Record<string, string> = {
  secondApron:
    "In a trade they can't combine salaries, send cash, or take back more than they send (Art. VII §2(e)(4), §6(j)(3)).",
  firstApron: "In a trade they can't take back more salary than they send (Art. VII §6(j)(3)).",
  tax: "They'll be taxed on every dollar over at the end of the season, and the rate climbs as they go.",
};

const MEMO = new Map<string, ReturnType<typeof build>>();
/** One briefing per team per build: the page and its metadata share it. */
export function briefingOf(code: string) {
  if (!MEMO.has(code)) MEMO.set(code, build(code));
  return MEMO.get(code);
}

function build(code: string) {
  const v = teamView(code);
  const now = teamNow(code);
  const f = forecastOf(code);
  const pre = preseasonOf(code);
  const info = teamByCode(code);
  if (!v || !now || !f || !pre || !info) return undefined;

  const name = fullName(info);
  const short = info.name;
  const gp = now.wins + now.losses;
  const seedNow = standingsOf(now.conference).findIndex((t) => t.code === code) + 1;
  const strengthRank = rankBy(code, (t) => t.strength.mean);
  const scheduleRank = rankBy(code, (t) => t.schedule); // 1 = hardest
  const value = pointValue(code);
  const top2 = (f.seeds[0] ?? 0) + (f.seeds[1] ?? 0);
  const postseason = f.playoff + f.playIn;

  const headline = `${name} are ${now.wins}–${now.losses}, ${ordinal(seedNow)} in the ${now.conference}.`;
  const outlook = `We have them finishing with about ${f.p50} wins (likely ${f.p25} to ${f.p75}). ${
    f.playoff >= 0.995
      ? "They're all but sure of a top-6 seed."
      : postseason <= 0.005
        ? "They're almost certainly out of the playoffs."
        : `They have a ${inWords(f.playoff)} chance at a top-6 seed and ${inWords(postseason)} to at least make the play-in.`
  }`;
  const why =
    gp > 0
      ? `Adjusted for who they've faced, they've played ${vsAverage(now.rating)}. On paper, the roster looked ${vsAverage(now.prior.mean)}. After ${gp} games, the forecast is ${pct(now.weight)} results and ${pct(1 - now.weight)} roster.`
      : `No games yet, so this is all roster: ${vsAverage(now.prior.mean)}.`;

  const items: Item[] = [];

  // 1. Where the season is headed, and what improving is worth.
  const worth = `Playing one point a game better from here would add about ${Math.max(0, value.wins).toFixed(1)} wins${100 * value.playoff >= 1 ? ` and ${Math.round(100 * value.playoff)} points to their top-6 odds` : ""}.`;
  if (f.playoff >= 0.85)
    items.push({
      tone: "note",
      title: `Playoff team: ${pct(f.playoff)} to finish top 6`,
      detail: `${pct(top2)} to get a top-2 seed. ${worth}`,
      href: `/team/${code}/trade`,
      cta: "Test an upgrade",
    });
  else if (postseason >= 0.15)
    items.push({
      tone: "act",
      title: `Look for an upgrade: ${pct(f.playoff)} to finish top 6`,
      detail: `${worth} Teams in this spot get the most out of a trade.`,
      href: `/team/${code}/trade`,
      cta: "Test a trade",
    });
  else
    items.push({
      tone: "watch",
      title: `Long shot: ${pct(postseason)} to reach the play-in`,
      detail: `${worth} The bigger chance is this summer, when ${m1(v.expiring.reduce((s, c) => s + c.salary, 0))} comes off the books.`,
      href: `/team/${code}/cap`,
      cta: "Plan the summer",
    });

  // 2. Results against the roster.
  const gap = now.rating - now.prior.mean;
  if (gp >= 10 && Math.abs(gap) >= 3)
    items.push({
      tone: gap > 0 ? "note" : "watch",
      title: gap > 0 ? "Better than they looked on paper" : "Worse than they looked on paper",
      detail: `They've played ${vsAverage(now.rating)}; the roster looked ${vsAverage(now.prior.mean)}. ${gp} games can still fool you, so we expect something in between from here: ${vsAverage(now.strength.mean)}.`,
      href: `/team/${code}/roster`,
      cta: "See the rotation",
    });

  // 3. The cap line that binds.
  const binding = v.lines.find((l) => l.over > 0);
  if (binding) {
    const first = (binding.plan.length > 1 ? binding.plan : binding.moves)[0];
    items.push({
      tone: binding.line === "tax" ? "watch" : "act",
      title: `Get back under ${binding.name}: ${m1(binding.over)} to cut`,
      detail: `${LINE_RULES[binding.line] ?? ""}${first ? ` Cheapest way under: ${first.label.replace(/^./, (c) => c.toLowerCase())}${binding.plan.length > 1 ? ` (${binding.plan.length} moves)` : ""}.` : " No single move gets them there."}`,
      href: `/team/${code}/cap`,
      cta: "Cap options",
    });
  } else {
    const tax = v.lines.find((l) => l.line === "tax")!;
    items.push({
      tone: "note",
      title: `${m1(tax.amount - v.outlook[0]!.teamSalary)} under the tax`,
      detail: "How much payroll they can add this season before the tax kicks in.",
      href: `/team/${code}/cap`,
      cta: "Cap sheet",
    });
  }

  // Contracts that lock in soon: a decision with a clock on it.
  const due = v.cards.filter((c) => nextCall(c)?.kind === "guarantee");
  const guarantee = dateOf("guarantee").date;
  const left = daysBetween(TODAY, guarantee);
  if (due.length && left >= 2 && left <= 21)
    items.push({
      tone: "act",
      urgent: true,
      title: `Keep or cut ${listOf(due.map((c) => c.name))} by ${date(addDays(guarantee, -3))}`,
      detail: `${due.length === 1 ? "His" : "Their"} ${m1(due.reduce((a, c) => a + c.salary, 0))} locks in for the season on ${date(guarantee)}, and waivers take 48 hours.`,
      href: `/team/${code}/cap`,
      cta: "See the contracts",
    });

  // 4. Rotation players out.
  const out = v.rotation.flatMap((c) => {
    const inj = c.id !== undefined ? profileOf(c.id)?.injury : undefined;
    return inj && inj.status === "Out" ? [{ c, inj }] : [];
  });
  if (out.length)
    items.push({
      tone: "watch",
      title: `${out.length} of the top ${v.rotation.length} out`,
      detail: out
        .map(
          ({ c, inj }) =>
            `${c.name}${inj.injury ? ` (${inj.injury.toLowerCase()}` : " ("}${inj.returnDate ? `, est. back ${date(inj.returnDate)}` : ""})`,
        )
        .join("; "),
      href: `/team/${code}/roster`,
      cta: "Roster",
    });

  // 5. Contracts: the costliest and the best value.
  const live = v.cards.filter((c) => !c.dead && c.surplus !== undefined);
  const worst = live.toSorted((a, b) => a.surplus! - b.surplus!)[0];
  if (worst && worst.surplus! < -5e6)
    items.push({
      tone: "watch",
      title: `Toughest contract: ${worst.name}`,
      detail: `Paid ${m1(-worst.surplus!)} more than his projected play is worth${worst.thru ? ` through ${worst.thru < LAST ? worst.thru : LAST}` : ""}.${worst.window?.verdict === "now" ? " It's easiest to trade now." : ""}`,
      href: worst.id ? `/player/${worst.id}` : undefined,
      cta: "Player",
    });
  const sellers = live.filter((c) => c.window?.verdict === "now" && (c.gs ?? 0) > 0);
  if (sellers.length && f.playoff < 0.5)
    items.push({
      tone: "note",
      title: `Worth the most in a trade right now: ${sellers
        .slice(0, 3)
        .map((c) => c.name)
        .join(", ")}`,
      detail: "If they're selling, these contracts only get harder to move from here.",
      href: `/team/${code}/trade`,
      cta: "Shop them",
    });

  // 6. Schedule.
  if (scheduleRank <= 5 || scheduleRank >= 26)
    items.push({
      tone: "note",
      title:
        scheduleRank <= 5
          ? `Tough schedule left: ${scheduleRank === 1 ? "the hardest" : `${ordinal(scheduleRank)} hardest`} in the league`
          : `Easy schedule left: ${scheduleRank === 30 ? "the easiest" : `${ordinal(31 - scheduleRank)} easiest`} in the league`,
      detail: `Their typical opponent from here is ${vsAverage(now.schedule)}. That's already in the forecast.`,
    });

  // What to do first: anything with a clock on it, then decisions, then things to watch.
  const order = (i: Item) => (i.urgent ? 0 : { act: 1, watch: 2, note: 3 }[i.tone]);
  items.sort((a, b) => order(a) - order(b));

  return {
    code,
    name,
    short,
    view: v as TeamView,
    now,
    forecast: f,
    preseason: pre,
    seedNow,
    strengthRank,
    scheduleRank,
    value,
    headline,
    outlook,
    why,
    items,
  };
}

export type Briefing = NonNullable<ReturnType<typeof briefingOf>>;

/** The last season player values run to; a few contracts go past it. */
const LAST = SEASONS.at(-1)!;

/** The league at a glance: the favorites, the bubble, and who has moved since the preseason. */
export function leagueBriefing() {
  const rows = TEAMS_NOW.map((t) => {
    const f = forecastOf(t.code)!;
    const pre = preseasonOf(t.code)!;
    return { ...t, forecast: f, preseason: pre, moved: f.mean - pre.mean };
  });
  const favorite = (conference: string) =>
    rows
      .filter((r) => r.conference === conference)
      .toSorted((a, b) => (b.forecast.seeds[0] ?? 0) - (a.forecast.seeds[0] ?? 0))[0]!;
  const east = favorite("East");
  const west = favorite("West");
  const bubble = rows.filter((r) => r.forecast.playoff >= 0.2 && r.forecast.playoff <= 0.8);
  const byMove = rows.toSorted((a, b) => b.moved - a.moved);
  const up = byMove.filter((r) => r.moved >= 2).slice(0, 3);
  const down = byMove
    .filter((r) => r.moved <= -2)
    .slice(-3)
    .reverse();
  const name = (code: string) => teamByCode(code)?.name ?? code;
  const headline = `The ${name(west.code)} and ${name(east.code)} are the favorites, and ${bubble.length} teams are on the bubble.`;
  const lede = `${name(west.code)}: ${pct(west.forecast.seeds[0] ?? 0)} to finish 1st in the West. ${name(east.code)}: ${pct(east.forecast.seeds[0] ?? 0)} in the East. ${
    up[0]
      ? `The ${name(up[0].code)} have climbed the most since the preseason: ${pts(up[0].moved)} wins.`
      : ""
  }`;
  return { rows, east, west, bubble, up, down, headline, lede };
}
