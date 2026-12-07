import "server-only";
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
  MODEL,
  preseasonOf,
  rankBy,
  standingsOf,
  teamNow,
  TEAMS_NOW,
} from "@/lib/season";
import { teamView, type TeamView } from "@/lib/team-view";

/**
 * The executive briefing for one team: where it stands, what the forecast says and why, and the
 * few things that need a decision, ranked. Each item is computed from the same data as the
 * detail pages; this file only chooses what to say first.
 */

export const pct = (x: number) =>
  x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`;
export const pts = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;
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
  title: string;
  detail: string;
  href?: string;
  cta?: string;
}

const LINE_RULES: Record<string, string> = {
  secondApron:
    "Trades can't combine two or more salaries or send cash, and can take back at most the salary they send (Art. VII §2(e)(4) rows H and I, §6(j)(3)).",
  firstApron: "A trade can take back at most the salary it sends (Art. VII §6(j)(3)).",
  tax: "Every dollar over is taxed at the end of the season, at rising rates.",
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
  const outlook = `Forecast: ${f.p50} wins (likely ${f.p25}–${f.p75}), ${pct(f.playoff)} for a top-6 seed, ${pct(postseason)} to reach at least the play-in.`;
  const why =
    gp > 0
      ? `They've played ${pts(now.rating)} points a game better than average against their schedule; the roster projected ${pts(now.prior.mean)}. ${gp} games in, the forecast leans ${pct(now.weight)} on results.`
      : `No games yet: the forecast is the roster projection, ${pts(now.prior.mean)} points a game against an average team.`;

  const items: Item[] = [];

  // 1. Where the season is headed, and what improving is worth.
  const worth = `One more point a game from here is worth ${pts(value.wins)} wins and ${pts(100 * value.playoff)} points of top-6 odds.`;
  if (f.playoff >= 0.85)
    items.push({
      tone: "note",
      title: `Playoff team: ${pct(f.playoff)} for a top-6 seed`,
      detail: `Top-2 seed ${pct(top2)}. ${worth}`,
      href: `/team/${code}/trade`,
      cta: "Test an upgrade",
    });
  else if (postseason >= 0.15)
    items.push({
      tone: "act",
      title: `On the bubble: ${pct(f.playoff)} top 6, ${pct(f.playIn)} play-in`,
      detail: `${worth} This is where a trade moves the season most.`,
      href: `/team/${code}/trade`,
      cta: "Test a trade",
    });
  else
    items.push({
      tone: "watch",
      title: `Long shot: ${pct(postseason)} to reach the play-in`,
      detail: `${worth} The leverage is next season: ${m1(v.expiring.reduce((s, c) => s + c.salary, 0))} expires this summer.`,
      href: `/team/${code}/cap`,
      cta: "Plan the summer",
    });

  // 2. Results against the roster.
  const gap = now.rating - now.prior.mean;
  if (gp >= 10 && Math.abs(gap) >= 3)
    items.push({
      tone: "watch",
      title: gap > 0 ? "Playing above the roster" : "Playing below the roster",
      detail: `Results ${pts(now.rating)} a game against their schedule, roster projection ${pts(now.prior.mean)}. ${gp} games is still noisy, so the forecast keeps ${pct(1 - now.weight)} of the projection: ${pts(now.strength.mean)} from here.`,
      href: `/team/${code}/roster`,
      cta: "See the rotation",
    });

  // 3. The cap line that binds.
  const binding = v.lines.find((l) => l.over > 0);
  if (binding) {
    const first = (binding.plan.length > 1 ? binding.plan : binding.moves)[0];
    items.push({
      tone: binding.line === "tax" ? "watch" : "act",
      title: `${m1(binding.over)} over ${binding.name}`,
      detail: `${LINE_RULES[binding.line] ?? ""}${first ? ` Cheapest way under: ${first.label.toLowerCase().replace(/^./, (c) => c.toUpperCase())}${binding.plan.length > 1 ? ` (${binding.plan.length} moves)` : ""}.` : " No move on the books gets there alone."}`,
      href: `/team/${code}/cap`,
      cta: "Cap options",
    });
  } else {
    const tax = v.lines.find((l) => l.line === "tax")!;
    items.push({
      tone: "note",
      title: `${m1(tax.amount - v.outlook[0]!.teamSalary)} under the tax`,
      detail: "The most salary a trade can add this season without a tax bill.",
      href: `/team/${code}/cap`,
      cta: "Cap sheet",
    });
  }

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
      title: `Costliest contract: ${worst.name}`,
      detail: `Paid ${m1(-worst.surplus!)} more than the projected play is worth${worst.thru ? `, through ${worst.thru}` : ""}.${worst.window?.verdict === "now" ? " Trade value peaks now." : ""}`,
      href: worst.id ? `/player/${worst.id}` : undefined,
      cta: "Player",
    });
  const sellers = live.filter((c) => c.window?.verdict === "now" && (c.gs ?? 0) > 0);
  if (sellers.length && f.playoff < 0.5)
    items.push({
      tone: "note",
      title: `Trade value peaks now: ${sellers
        .slice(0, 3)
        .map((c) => c.name)
        .join(", ")}`,
      detail: "For a team outside the top six, this is when these contracts return the most.",
      href: `/team/${code}/trade`,
      cta: "Shop them",
    });

  // 6. Schedule.
  if (scheduleRank <= 5 || scheduleRank >= 26)
    items.push({
      tone: "note",
      title: `${scheduleRank <= 5 ? "Hard" : "Soft"} schedule left: ${ordinal(scheduleRank)} toughest`,
      detail: `Opponents left average ${pts(now.schedule)} a game against the league; it's already in the forecast.`,
    });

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
  const headline = `${name(west.code)} and ${name(east.code)} are the favorites; ${bubble.length} teams are on the bubble.`;
  const lede = `${name(west.code)}: ${pct(west.forecast.seeds[0] ?? 0)} to finish 1st in the West. ${name(east.code)}: ${pct(east.forecast.seeds[0] ?? 0)} in the East. ${
    up[0]
      ? `${name(up[0].code)} have gained the most since the preseason, ${pts(up[0].moved)} wins.`
      : ""
  }`;
  return { rows, east, west, bubble, up, down, headline, lede };
}
