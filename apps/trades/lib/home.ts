import "server-only";
import { BAKEOFF } from "@/lib/bakeoff";
import { briefingOf, leagueBriefing } from "@/lib/briefing";
import { capStatus } from "@/lib/cap-status";
import { board, valueAt } from "@/lib/draft";
import { LEAGUE_PLAYERS, TEAMS } from "@/lib/league";
import { fullName, teamByCode } from "@/lib/nba-teams";
import {
  BACKTEST,
  forecastOf,
  POSTSEASON,
  preseasonPostseasonOf,
  SEASON,
  standingsOf,
  teamNow,
} from "@/lib/season";
import { AHEAD } from "@/lib/timing";

/**
 * What the start screen says, chosen from the same numbers as the rest of the hub: the title
 * race, each team's snapshot (for "your team"), what's moved, and how far to trust it.
 */

const nameOf = (code: string) => teamByCode(code)?.name ?? code;

/** Every team's title odds, best first, with where they stood before opening night. */
export function titleRace() {
  return POSTSEASON.map((t) => ({
    ...t,
    name: nameOf(t.code),
    pre: preseasonPostseasonOf(t.code)?.title ?? 0,
  })).sort((a, b) => b.title - a.title);
}

export interface TeamCard {
  code: string;
  name: string;
  short: string;
  conference: string;
  wins: number;
  losses: number;
  seed: number;
  p25: number;
  p50: number;
  p75: number;
  top6: number;
  postseason: number;
  title: number;
  cap: string;
  tight: boolean;
  /** The top of the team's briefing: what needs a decision, most pressing first. */
  items: { title: string; tone: string; href?: string; cta?: string }[];
}

/** A small snapshot of every team, for the "your team" card. */
export function teamCards(): TeamCard[] {
  return TEAMS.flatMap((t) => {
    const now = teamNow(t.code);
    const f = forecastOf(t.code);
    const post = POSTSEASON.find((p) => p.code === t.code);
    const info = teamByCode(t.code);
    if (!now || !f || !post || !info) return [];
    const status = capStatus(t.position);
    const items = (briefingOf(t.code)?.items ?? []).slice(0, 3);
    return [
      {
        code: t.code,
        name: fullName(info),
        short: info.name,
        conference: now.conference,
        wins: now.wins,
        losses: now.losses,
        seed: standingsOf(now.conference).findIndex((s) => s.code === t.code) + 1,
        p25: f.p25,
        p50: f.p50,
        p75: f.p75,
        top6: f.playoff,
        postseason: f.playoff + f.playIn,
        title: post.title,
        cap: status.label,
        tight: status.tight,
        items: items.map((i) => ({ title: i.title, tone: i.tone, href: i.href, cta: i.cta })),
      },
    ];
  });
}

/** The few things worth knowing today, each a link to where it's worked out. */
export function stories() {
  const L = leagueBriefing();
  const lottery = board()
    .map(({ pick, outlook }) => ({
      code: pick.original,
      name: nameOf(pick.original),
      first: outlook.slots[0] ?? 0,
      expected: outlook.expectedSlot,
      holder: outlook.holders.toSorted((a, b) => b.p - a.p)[0]?.team ?? pick.original,
    }))
    .sort((a, b) => b.first - a.first)
    .slice(0, 3);
  const signed = LEAGUE_PLAYERS.filter(
    (c) => c.team && c.id && !c.dead && c.surplus !== undefined && c.salary > 0,
  ).toSorted((a, b) => b.surplus! - a.surplus!);
  const contract = (c: (typeof signed)[number]) => ({
    id: c.id!,
    name: c.name,
    team: c.team,
    surplus: c.surplus!,
    salary: c.salary,
    thru: c.thru,
  });
  const mover = (r: (typeof L.rows)[number] | undefined) =>
    r && {
      code: r.code,
      name: nameOf(r.code),
      before: r.preseason.p50,
      now: r.forecast.p50,
      moved: r.moved,
      rating: r.rating,
      prior: r.prior.mean,
    };
  return {
    riser: mover(L.up[0]),
    faller: mover(L.down[0]),
    lottery,
    firstPick: valueAt(1),
    best: signed[0] && contract(signed[0]),
    worst: signed.at(-1) && contract(signed.at(-1)!),
    bubble: L.bubble.length,
  };
}

/** How far to trust the numbers: each model's miss, from its own backtest. */
export function trust() {
  const perTeam = Math.round((2 * SEASON.played) / 30);
  const near = BACKTEST.reduce((best, r) =>
    Math.abs(r.at - perTeam) < Math.abs(best.at - perTeam) ? r : best,
  );
  const players = BAKEOFF.find((t) => t.id === "players");
  return {
    perTeam,
    forecastMiss: near.model,
    forecastAt: near.at,
    playerMiss: players?.app.mae,
    playerRows: players?.rows ?? 0,
    firstOrTied: BAKEOFF.filter((t) => t.verdict !== "replace").length,
    targets: BAKEOFF.length,
  };
}

/** The next few dates that change what teams can do. */
export const comingUp = (n = 3) => AHEAD.slice(0, n);
