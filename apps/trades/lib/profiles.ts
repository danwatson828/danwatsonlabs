import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gameScore, nameKey } from "@dwl/player-model";
import {
  percentileOf,
  positionGroup,
  shooting,
  statRange,
  type PositionGroup,
} from "@dwl/player-model/stats";
import contracts from "../../../data/nba/contracts.json";
import years from "../../../data/nba/contract_years.json";
import data from "../../../data/nba/player_profiles.json";
import { PLAYER_ROWS, projectionOf, seasonLabel, STAT_MISSES } from "@/lib/players";

/**
 * Player profiles for the player pages: careers, playoffs, advanced stats, on/off, missed
 * stretches and recent games (pipelines/nba/profiles_export.py). This file only shapes them for
 * display and ranks each number against the league; the formulas live in @dwl/player-model.
 */

export type GameType = "regular" | "playoff";
const COUNTS = [
  "fgm",
  "fga",
  "fg3m",
  "fg3a",
  "ftm",
  "fta",
  "oreb",
  "dreb",
  "reb",
  "ast",
  "stl",
  "blk",
  "tov",
  "pf",
  "pts",
] as const;
type Count = (typeof COUNTS)[number];
type AdvKey =
  | "usg"
  | "pie"
  | "ortg"
  | "drtg"
  | "astPct"
  | "orebPct"
  | "drebPct"
  | "rebPct"
  | "tovRatio"
  | "pace";

export interface OnOff {
  onMin: number;
  onPm: number;
  offMin: number;
  offPm: number;
  withGames: number;
  withMargin: number | null;
  withoutGames: number;
  withoutMargin: number | null;
}

export type ProfileLine = Record<Count, number> & {
  season: number;
  type: GameType;
  team: string;
  teams: number;
  gp: number;
  rostered: number;
  min: number;
  pm: number;
  pmGames: number;
  adv: Partial<Record<AdvKey, number>>;
  onOff: OnOff | null;
};

export interface Absence {
  season: number;
  team: string;
  from: string;
  to: string;
  games: number;
  /** Why he sat, from ESPN (this season only): the reason most of the games gave. */
  reason?: string | null;
}

/** The latest league injury report's entry for him (ESPN). */
export interface Injury {
  status: string;
  injury: string | null;
  returnDate: string | null;
  updated: string | null;
}

export type RecentGame = Record<Count, number> & {
  date: string;
  type: string;
  opp: string;
  home: boolean;
  teamScore: number;
  oppScore: number;
  min: number;
  pm: number | null;
};

export interface Profile {
  id: number;
  name: string;
  position: string;
  bio: {
    heightRaw: string | null;
    heightInches: number | null;
    weight: number | null;
    jersey: string | null;
    college: string | null;
    country: string | null;
    draftYear: number | null;
    draftRound: number | null;
    draftNumber: number | null;
  };
  lines: ProfileLine[];
  absences: Absence[];
  recent: RecentGame[];
  injury?: Injury | null;
}

const PROFILES = data.players as unknown as Profile[];
const BY_ID = new Map(PROFILES.map((p) => [p.id, p]));
export const profileOf = (id: number) => BY_ID.get(id);
/** A player's profile by name, for rookies: with no earlier season, no projection carries his id. */
const BY_NAME = new Map<string, Profile | undefined>();
for (const p of PROFILES) {
  const k = nameKey(p.name);
  // Two players with one name: neither is a safe match.
  BY_NAME.set(k, BY_NAME.has(k) ? undefined : p);
}
export const profileByName = (name: string) => BY_NAME.get(nameKey(name));
export const PROFILES_SOURCE = {
  name: data.source,
  asOf: data.asOf,
  firstSeason: data.firstSeason,
  absencesFrom: data.absencesFrom,
};

interface CurrentSource {
  source: string;
  sourceUrl: string;
  season: number;
  asOf: string;
  games: number;
  injuriesUpdated: string | null;
  estimated: string[];
  notEstimated: string[];
}
/**
 * The season under way, from ESPN's box scores (pipelines/nba/espn_feed.py). Its advanced stats
 * are estimated from the box scores; ratings, which need lineups, are missing.
 */
export const CURRENT_SOURCE = (data as { current?: CurrentSource }).current;

/** One player on the league injury report: who, where, and when he's expected back. */
export interface ReportedInjury {
  /** ESPN's player id, when the report carries it (the daily one does). */
  espnId?: string;
  name: string;
  team?: string;
  status: string;
  injury: string | null;
  returnDate: string | null;
}
const DAILY_REPORT = path.resolve(process.cwd(), "../../data/nba/injuries.json");
/**
 * The latest injury report (ESPN): the daily refresh's (data/nba/injuries.json,
 * docs/adr/008-daily-data-refresh.md) when there is one, else the one the profiles were built
 * with. When it was taken: `asOf`.
 */
export const INJURY_REPORT: { asOf: string | null; players: ReportedInjury[] } = existsSync(
  DAILY_REPORT,
)
  ? (() => {
      const r = JSON.parse(readFileSync(DAILY_REPORT, "utf8")) as {
        fetchedAt?: string;
        asOf?: string;
        players: ReportedInjury[];
      };
      return { asOf: r.fetchedAt ?? r.asOf ?? null, players: r.players };
    })()
  : {
      asOf: CURRENT_SOURCE?.injuriesUpdated ?? null,
      players: PROFILES.flatMap((p) =>
        p.injury
          ? [
              {
                name: p.name,
                team: p.lines
                  .filter((l) => l.type === "regular")
                  .toSorted((a, b) => a.season - b.season)
                  .at(-1)?.team,
                status: p.injury.status,
                injury: p.injury.injury,
                returnDate: p.injury.returnDate,
              },
            ]
          : [],
      ),
    };

interface SeasonStatus {
  season: number;
  gamesPlayed: number;
  /** Share of the regular season's games played so far, 0–1. */
  progress: number;
  complete: boolean;
}
const LATEST = (data as { latestSeason?: SeasonStatus }).latestSeason;
/** The latest season if it's still under way: its stats are to date. */
export const SEASON_IN_PROGRESS = LATEST && !LATEST.complete ? LATEST : undefined;

// ---------- Headshots ----------

const nbaIdByName = new Map(
  (years.players as { name: string; nbaId?: string }[]).flatMap((p) =>
    p.nbaId ? [[nameKey(p.name), p.nbaId] as const] : [],
  ),
);
const espnIdByName = new Map(
  contracts.teams.flatMap((t) =>
    (t.players as { name: string; espnId?: string }[]).flatMap((p) =>
      p.espnId ? [[nameKey(p.name), p.espnId] as const] : [],
    ),
  ),
);
/** Headshot URLs to try in order: the NBA's CDN, then ESPN's. Empty if neither id is known. */
export function headshotsFor(name: string): string[] {
  const k = nameKey(name);
  const nba = nbaIdByName.get(k);
  const espn = espnIdByName.get(k);
  return [
    nba && `https://cdn.nba.com/headshots/nba/latest/1040x760/${nba}.png`,
    espn && `https://a.espncdn.com/i/headshots/nba/players/full/${espn}.png`,
  ].filter((u): u is string => !!u);
}

// ---------- Stat columns ----------

export type Mode = "perGame" | "per36" | "totals";
export type View = Mode | "advanced";
export const VIEWS: { key: View; label: string }[] = [
  { key: "perGame", label: "Per game" },
  { key: "per36", label: "Per 36" },
  { key: "totals", label: "Totals" },
  { key: "advanced", label: "Advanced" },
];

/** Column metadata the client table needs. `better` says which way is good for shading. */
export interface Column {
  key: string;
  label: string;
  title: string;
  better?: "high" | "low";
}
interface Spec extends Column {
  digits: number;
  pct?: boolean;
  get: (l: ProfileLine, mode: Mode) => number | undefined;
  /** Enough attempts for a shooting percentage to mean something, per game. */
  qualifies?: (l: ProfileLine) => boolean;
  /** Left out of the percentile ranks (games, minutes in some views). */
  noRank?: boolean;
}

const div = (a: number, b: number) => (b > 0 ? a / b : undefined);
const scaled = (x: number, l: ProfileLine, mode: Mode) =>
  mode === "totals" ? x : mode === "perGame" ? div(x, l.gp) : div(x * 36, l.min);
const count = (
  key: Count,
  label: string,
  title: string,
  better: "high" | "low" = "high",
): Spec => ({
  key,
  label,
  title,
  better,
  digits: 1,
  get: (l, mode) => scaled(l[key], l, mode),
});
const pmCovered = (l: ProfileLine) => l.gp > 0 && l.pmGames >= 0.8 * l.gp;
const gsOf = (l: ProfileLine) => gameScore(l);
const per48 = (pm: number, min: number) => div(pm * 48, min);

const BOX: Spec[] = [
  { key: "gp", label: "GP", title: "Games played", digits: 0, get: (l) => l.gp, noRank: true },
  {
    key: "min",
    label: "MIN",
    title: "Minutes (per game in the per-game view)",
    digits: 1,
    get: (l, mode) => (mode === "perGame" ? div(l.min, l.gp) : l.min),
  },
  count("pts", "PTS", "Points"),
  count("reb", "REB", "Rebounds"),
  count("oreb", "OREB", "Offensive rebounds"),
  count("dreb", "DREB", "Defensive rebounds"),
  count("ast", "AST", "Assists"),
  count("stl", "STL", "Steals"),
  count("blk", "BLK", "Blocks"),
  count("tov", "TOV", "Turnovers", "low"),
  count("pf", "PF", "Personal fouls", "low"),
  count("fgm", "FGM", "Field goals made"),
  count("fga", "FGA", "Field goal attempts"),
  {
    key: "fgPct",
    label: "FG%",
    title: "Field goal percentage. Ranked among players with 3+ attempts a game",
    better: "high",
    digits: 1,
    pct: true,
    get: (l) => shooting(l).fgPct,
    qualifies: (l) => l.fga >= 3 * l.gp,
  },
  count("fg3m", "3PM", "Threes made"),
  count("fg3a", "3PA", "Three-point attempts"),
  {
    key: "fg3Pct",
    label: "3P%",
    title: "Three-point percentage. Ranked among players with 1+ attempt a game",
    better: "high",
    digits: 1,
    pct: true,
    get: (l) => shooting(l).fg3Pct,
    qualifies: (l) => l.fg3a >= l.gp,
  },
  count("ftm", "FTM", "Free throws made"),
  count("fta", "FTA", "Free throw attempts"),
  {
    key: "ftPct",
    label: "FT%",
    title: "Free throw percentage. Ranked among players with 1+ attempt a game",
    better: "high",
    digits: 1,
    pct: true,
    get: (l) => shooting(l).ftPct,
    qualifies: (l) => l.fta >= l.gp,
  },
  {
    key: "pm",
    label: "+/-",
    title: "Team's point margin while he was on the floor",
    better: "high",
    digits: 1,
    get: (l, mode) => (pmCovered(l) ? scaled(l.pm, l, mode) : undefined),
  },
  {
    key: "gs",
    label: "GmSc",
    title: "Hollinger's Game Score: one number for a box score line. 10 is average, 20+ is a star",
    better: "high",
    digits: 1,
    get: (l, mode) => (mode === "totals" ? undefined : scaled(gsOf(l), l, mode)),
  },
];

const adv = (
  key: AdvKey,
  label: string,
  title: string,
  opts: { better?: "high" | "low"; pct?: boolean; digits?: number } = {},
): Spec => ({
  key,
  label,
  title,
  better: opts.better,
  pct: opts.pct,
  digits: opts.digits ?? 1,
  get: (l) => l.adv[key],
});

const ADVANCED: Spec[] = [
  { key: "gp", label: "GP", title: "Games played", digits: 0, get: (l) => l.gp, noRank: true },
  { key: "min", label: "MIN", title: "Minutes", digits: 0, get: (l) => l.min, noRank: true },
  {
    key: "ts",
    label: "TS%",
    title: "True shooting: points per shot, counting threes and free throws",
    better: "high",
    digits: 1,
    pct: true,
    get: (l) => shooting(l).tsPct,
    qualifies: (l) => l.fga >= 3 * l.gp,
  },
  {
    key: "efg",
    label: "eFG%",
    title: "Effective field goal %: a made three counts 1.5 makes",
    better: "high",
    digits: 1,
    pct: true,
    get: (l) => shooting(l).efgPct,
    qualifies: (l) => l.fga >= 3 * l.gp,
  },
  {
    key: "fg3aRate",
    label: "3PAr",
    title: "Share of his shots that are threes",
    digits: 1,
    pct: true,
    get: (l) => shooting(l).fg3aRate,
    qualifies: (l) => l.fga >= 3 * l.gp,
  },
  {
    key: "ftRate",
    label: "FTr",
    title: "Free throw attempts per shot: how often he gets to the line",
    better: "high",
    digits: 1,
    pct: true,
    get: (l) => shooting(l).ftRate,
    qualifies: (l) => l.fga >= 3 * l.gp,
  },
  adv("usg", "USG%", "Usage: share of team plays he finishes while on the floor", {
    pct: true,
  }),
  adv("astPct", "AST%", "Share of teammates' baskets he assisted while on the floor", {
    better: "high",
    pct: true,
  }),
  adv("orebPct", "OREB%", "Share of available offensive rebounds he grabbed", {
    better: "high",
    pct: true,
  }),
  adv("drebPct", "DREB%", "Share of available defensive rebounds he grabbed", {
    better: "high",
    pct: true,
  }),
  adv("rebPct", "REB%", "Share of all available rebounds he grabbed", {
    better: "high",
    pct: true,
  }),
  adv("tovRatio", "TOV%", "Turnovers per 100 plays he used", { better: "low" }),
  adv("ortg", "ORtg", "Points his team scored per 100 possessions with him on the floor", {
    better: "high",
  }),
  adv("drtg", "DRtg", "Points his team allowed per 100 possessions with him on the floor", {
    better: "low",
  }),
  {
    key: "net",
    label: "Net",
    title: "ORtg minus DRtg: team margin per 100 possessions with him on the floor",
    better: "high",
    digits: 1,
    get: (l) =>
      l.adv.ortg !== undefined && l.adv.drtg !== undefined ? l.adv.ortg - l.adv.drtg : undefined,
  },
  adv("pie", "PIE", "Player Impact Estimate: his share of everything that happened in his games", {
    better: "high",
    pct: true,
  }),
  adv("pace", "Pace", "Possessions per 48 minutes in his games"),
  {
    key: "on48",
    label: "On",
    title: "Team point margin per 48 minutes with him on the floor (box score plus-minus)",
    better: "high",
    digits: 1,
    get: (l) => (l.onOff ? per48(l.onOff.onPm, l.onOff.onMin) : undefined),
  },
  {
    key: "off48",
    label: "Off",
    title: "Team point margin per 48 minutes with him on the bench",
    digits: 1,
    get: (l) => (l.onOff ? per48(l.onOff.offPm, l.onOff.offMin) : undefined),
  },
  {
    key: "swing",
    label: "On−Off",
    title:
      "On minus off, per 48 minutes. Noisy: it also measures who he plays with and against, and needs a full season to settle",
    better: "high",
    digits: 1,
    get: (l) => {
      const on = l.onOff && per48(l.onOff.onPm, l.onOff.onMin);
      const off = l.onOff && per48(l.onOff.offPm, l.onOff.offMin);
      return on !== undefined && off !== undefined && on !== null && off !== null
        ? on - off
        : undefined;
    },
  },
];

const SPECS: Record<View, Spec[]> = {
  perGame: BOX,
  per36: BOX,
  totals: BOX.filter((s) => s.key !== "gs"),
  advanced: ADVANCED,
};
const strip = ({ key, label, title, better }: Spec): Column => ({ key, label, title, better });
export const COLUMNS: Record<View, Column[]> = {
  perGame: SPECS.perGame.map(strip),
  per36: SPECS.per36.map((s) => strip(s.key === "min" ? { ...s, title: "Minutes, total" } : s)),
  totals: SPECS.totals.map(strip),
  advanced: SPECS.advanced.map(strip),
};

const fmt = (s: Spec, v: number | undefined) =>
  v === undefined || !Number.isFinite(v)
    ? "–"
    : s.pct
      ? (v * 100).toFixed(1)
      : s.digits === 0
        ? Math.round(v).toLocaleString()
        : v.toFixed(s.digits);

// ---------- League and position ranks ----------

/** Minutes to count in a season's ranks: a regular rotation, or a real playoff run. */
export const QUALIFY = { regular: 500, playoff: 100 } as const;
/** The minutes cutoff for a season: scaled down to the games played so far while it's under way. */
export const qualifyFor = (season: number, type: GameType) =>
  SEASON_IN_PROGRESS?.season === season
    ? Math.round(QUALIFY[type] * SEASON_IN_PROGRESS.progress)
    : QUALIFY[type];
const lastSeason = Math.max(...PROFILES.flatMap((p) => p.lines.map((l) => l.season)));
/** Seasons where every player who played is in the profiles, so ranks are fair: the last three. */
export const RANKED_SEASONS = [lastSeason - 2, lastSeason - 1, lastSeason];

const GROUP_OF = new Map(PROFILES.map((p) => [p.id, positionGroup(p.position)]));
export const GROUP_LABEL: Record<PositionGroup, string> = {
  G: "guards",
  F: "forwards",
  C: "centers",
};

interface Pool {
  all: number[];
  G: number[];
  F: number[];
  C: number[];
}
const pools = new Map<string, Pool>();
function poolFor(season: number, type: GameType, view: View, spec: Spec): Pool {
  const key = `${season}|${type}|${view}|${spec.key}`;
  const hit = pools.get(key);
  if (hit) return hit;
  const mode: Mode = view === "advanced" ? "totals" : view;
  const pool: Pool = { all: [], G: [], F: [], C: [] };
  for (const p of PROFILES)
    for (const l of p.lines) {
      if (l.season !== season || l.type !== type || l.min < qualifyFor(season, type)) continue;
      if (spec.qualifies && !spec.qualifies(l)) continue;
      const v = spec.get(l, mode);
      if (v === undefined || !Number.isFinite(v)) continue;
      pool.all.push(v);
      const g = GROUP_OF.get(p.id);
      if (g) pool[g].push(v);
    }
  pools.set(key, pool);
  return pool;
}

export interface Cell {
  /** Display text. */
  t: string;
  /** Percent of qualified players league-wide he's above (ties half), 0–100. */
  lg?: number;
  /** The same among his position group. */
  pos?: number;
  /** Projection rows: the 80% range, as display text. */
  lo?: string;
  hi?: string;
}
export interface StatRow {
  key: string;
  kind: "season" | "career" | "projection";
  label: string;
  team: string;
  teams: number;
  /** Ranked rows: how many qualified players he's ranked against. */
  poolAll?: number;
  poolPos?: number;
  /** Below the minutes cutoff: ranked anyway, but flagged. */
  short?: boolean;
  /** Minutes cutoff for the players this row is ranked against. */
  qualify?: number;
  cells: Record<string, Cell>;
}

function lineCells(
  l: ProfileLine,
  view: View,
  group: PositionGroup | undefined,
  ranked: boolean,
): Pick<StatRow, "cells" | "poolAll" | "poolPos"> {
  const mode: Mode = view === "advanced" ? "totals" : view;
  const cells: Record<string, Cell> = {};
  let poolAll: number | undefined;
  let poolPos: number | undefined;
  for (const s of SPECS[view]) {
    const v = s.get(l, mode);
    const cell: Cell = { t: fmt(s, v) };
    if (ranked && !s.noRank && v !== undefined && Number.isFinite(v)) {
      if (!s.qualifies || s.qualifies(l)) {
        const pool = poolFor(l.season, l.type, view, s);
        cell.lg = percentileOf(v, pool.all);
        if (group) cell.pos = percentileOf(v, pool[group]);
        if (s.key === "min" || s.key === "pts") {
          poolAll = pool.all.length;
          poolPos = group ? pool[group].length : undefined;
        }
      }
    }
    cells[s.key] = cell;
  }
  return { cells, poolAll, poolPos };
}

function careerLine(lines: ProfileLine[]): ProfileLine | undefined {
  if (!lines.length) return undefined;
  const sum = (f: (l: ProfileLine) => number) => lines.reduce((a, l) => a + f(l), 0);
  const min = sum((l) => l.min);
  const wavg = (k: AdvKey) => {
    const ws = lines.filter((l) => l.adv[k] !== undefined);
    const w = ws.reduce((a, l) => a + l.min, 0);
    return w > 0 ? ws.reduce((a, l) => a + l.adv[k]! * l.min, 0) / w : undefined;
  };
  const withOnOff = lines.filter((l) => l.onOff);
  const counts = Object.fromEntries(COUNTS.map((k) => [k, sum((l) => l[k])])) as Record<
    Count,
    number
  >;
  return {
    ...counts,
    season: 0,
    type: lines[0]!.type,
    team: "",
    teams: new Set(lines.map((l) => l.team)).size,
    gp: sum((l) => l.gp),
    rostered: sum((l) => l.rostered),
    min,
    pm: sum((l) => l.pm),
    pmGames: sum((l) => l.pmGames),
    adv: Object.fromEntries(
      (
        [
          "usg",
          "pie",
          "ortg",
          "drtg",
          "astPct",
          "orebPct",
          "drebPct",
          "rebPct",
          "tovRatio",
          "pace",
        ] as AdvKey[]
      ).flatMap((k) => {
        const v = wavg(k);
        return v === undefined ? [] : [[k, v]];
      }),
    ),
    onOff: withOnOff.length
      ? {
          onMin: withOnOff.reduce((a, l) => a + l.onOff!.onMin, 0),
          onPm: withOnOff.reduce((a, l) => a + l.onOff!.onPm, 0),
          offMin: withOnOff.reduce((a, l) => a + l.onOff!.offMin, 0),
          offPm: withOnOff.reduce((a, l) => a + l.onOff!.offPm, 0),
          withGames: 0,
          withMargin: null,
          withoutGames: 0,
          withoutMargin: null,
        }
      : null,
  };
}

/** The projection as table cells, with each stat's 80% range from its own pooled misses. */
function projectionCells(id: number, view: Mode): Record<string, Cell> | undefined {
  const proj = projectionOf(id);
  if (!proj || view === "totals") return undefined;
  const k = view === "per36" ? 36 / Math.max(1, proj.mpg) : 1;
  const one = (x: number) => (x * k).toFixed(1);
  const cells: Record<string, Cell> = {
    gp: { t: Math.round(proj.games).toString() },
    min:
      view === "perGame"
        ? (() => {
            const r = statRange(proj.mpg, STAT_MISSES.mpg);
            return { t: proj.mpg.toFixed(1), lo: r.low.toFixed(1), hi: r.high.toFixed(1) };
          })()
        : { t: "–" },
  };
  for (const s of COUNTS) {
    if (s === "fg3a") continue;
    const v = proj.perGame[s as keyof typeof proj.perGame];
    if (v === undefined) continue;
    const r = statRange(v, STAT_MISSES[s as keyof typeof STAT_MISSES]);
    cells[s] = { t: one(v), lo: one(r.low), hi: one(r.high) };
  }
  const sh = shooting({ ...proj.perGame, fg3a: 0 });
  cells.fgPct = { t: sh.fgPct === undefined ? "–" : (sh.fgPct * 100).toFixed(1) };
  cells.ftPct = { t: sh.ftPct === undefined ? "–" : (sh.ftPct * 100).toFixed(1) };
  const row = PLAYER_ROWS.find((r) => r.id === id);
  if (row)
    cells.gs = {
      t: one(row.gameScore),
      lo: one(row.low),
      hi: one(row.high),
    };
  return cells;
}

export interface StatTables {
  columns: Record<View, Column[]>;
  rows: Record<GameType, Record<View, StatRow[]>>;
  group?: PositionGroup;
  groupLabel?: string;
}

/** Every view of a player's stats, regular season and playoffs, newest first, with ranks. */
export function statTables(p: Profile, targetSeason: number): StatTables {
  const group = positionGroup(p.position);
  const rows = {} as StatTables["rows"];
  for (const type of ["regular", "playoff"] as const) {
    const lines = p.lines.filter((l) => l.type === type).sort((a, b) => b.season - a.season);
    const career = careerLine(lines);
    rows[type] = {} as Record<View, StatRow[]>;
    for (const { key: view } of VIEWS) {
      const out: StatRow[] = [];
      const proj =
        type === "regular" && view !== "advanced" ? projectionCells(p.id, view) : undefined;
      if (proj)
        out.push({
          key: "proj",
          kind: "projection",
          label: `${seasonLabel(targetSeason)} proj`,
          team: "",
          teams: 1,
          cells: proj,
        });
      for (const l of lines) {
        const ranked = RANKED_SEASONS.includes(l.season);
        out.push({
          key: String(l.season),
          kind: "season",
          label: seasonLabel(l.season),
          team: l.team,
          teams: l.teams,
          short: ranked && l.min < qualifyFor(l.season, type),
          qualify: ranked ? qualifyFor(l.season, type) : undefined,
          ...lineCells(l, view, group, ranked),
        });
      }
      if (career && lines.length > 1)
        out.push({
          key: "career",
          kind: "career",
          label: `Career${lines.at(-1)!.season <= PROFILES_SOURCE.firstSeason ? "*" : ""}`,
          team: "",
          teams: career.teams,
          ...lineCells(career, view, group, false),
        });
      rows[type][view] = out;
    }
  }
  return {
    columns: COLUMNS,
    rows,
    group,
    groupLabel: group ? GROUP_LABEL[group] : undefined,
  };
}

// ---------- Rank profile: where his last season sits ----------

const PROFILE_STATS: { view: View; key: string; label: string }[] = [
  { view: "perGame", key: "pts", label: "Points" },
  { view: "perGame", key: "reb", label: "Rebounds" },
  { view: "perGame", key: "ast", label: "Assists" },
  { view: "perGame", key: "stl", label: "Steals" },
  { view: "perGame", key: "blk", label: "Blocks" },
  { view: "perGame", key: "fg3m", label: "Threes made" },
  { view: "advanced", key: "ts", label: "True shooting" },
  { view: "advanced", key: "usg", label: "Usage" },
  { view: "advanced", key: "astPct", label: "Assist %" },
  { view: "advanced", key: "rebPct", label: "Rebound %" },
  { view: "advanced", key: "tovRatio", label: "Turnover %" },
  { view: "advanced", key: "drtg", label: "Defensive rating" },
  { view: "advanced", key: "swing", label: "On−off" },
];

export interface RankBar {
  label: string;
  value: string;
  lg?: number;
  pos?: number;
  better?: "high" | "low";
  title: string;
}

/** His latest regular season with enough minutes, ranked on the stats a scout reads first. */
export function rankProfile(p: Profile) {
  const group = positionGroup(p.position);
  const line = p.lines
    .filter((l) => l.type === "regular" && RANKED_SEASONS.includes(l.season))
    .sort((a, b) => b.season - a.season)
    .find((l) => l.min >= qualifyFor(l.season, "regular"));
  if (!line) return undefined;
  const bars: RankBar[] = PROFILE_STATS.map(({ view, key, label }) => {
    const spec = SPECS[view].find((s) => s.key === key)!;
    const cell = lineCells(line, view, group, true).cells[key]!;
    return {
      label,
      value: cell.t,
      lg: cell.lg,
      pos: cell.pos,
      better: spec.better,
      title: spec.title,
    };
  });
  const pool = poolFor(
    line.season,
    "regular",
    "perGame",
    SPECS.perGame.find((s) => s.key === "pts")!,
  );
  return {
    season: line.season,
    bars,
    qualify: qualifyFor(line.season, "regular"),
    toDate: SEASON_IN_PROGRESS?.season === line.season,
    poolAll: pool.all.length,
    poolPos: group ? pool[group].length : undefined,
    groupLabel: group ? GROUP_LABEL[group] : undefined,
  };
}

// ---------- Stat projections ----------

const PROJECTED: { key: Count | "mpg"; label: string; better?: "high" | "low" }[] = [
  { key: "mpg", label: "Minutes" },
  { key: "pts", label: "Points", better: "high" },
  { key: "reb", label: "Rebounds", better: "high" },
  { key: "ast", label: "Assists", better: "high" },
  { key: "stl", label: "Steals", better: "high" },
  { key: "blk", label: "Blocks", better: "high" },
  { key: "fg3m", label: "Threes made", better: "high" },
  { key: "tov", label: "Turnovers", better: "low" },
  { key: "fga", label: "Shots", better: undefined },
  { key: "fta", label: "Free throw tries", better: "high" },
];

const projectedPool = (key: Count | "mpg") =>
  PLAYER_ROWS.flatMap((r) => {
    const proj = projectionOf(r.id);
    if (!proj || proj.mpg < 15) return [];
    return [key === "mpg" ? proj.mpg : proj.perGame[key as keyof typeof proj.perGame]];
  });
const PROJECTED_POOLS = new Map(PROJECTED.map((s) => [s.key, projectedPool(s.key)]));

export interface StatProjection {
  key: string;
  label: string;
  last?: number;
  projected: number;
  low: number;
  high: number;
  /** Percent of projected rotation players (15+ minutes) he projects above. */
  rank?: number;
  better?: "high" | "low";
}

/** Next season, stat by stat: per game, with an 80% range from that stat's own misses. */
export function statProjections(p: Profile): StatProjection[] {
  const proj = projectionOf(p.id);
  if (!proj) return [];
  const last = p.lines.find((l) => l.type === "regular" && l.season === lastSeason);
  return PROJECTED.map(({ key, label, better }) => {
    const v = key === "mpg" ? proj.mpg : proj.perGame[key as keyof typeof proj.perGame];
    const r = statRange(v, STAT_MISSES[key as keyof typeof STAT_MISSES]);
    const lastV =
      last && last.gp > 0 ? (key === "mpg" ? last.min / last.gp : last[key] / last.gp) : undefined;
    return {
      key,
      label,
      last: lastV,
      projected: v,
      low: r.low,
      high: r.high,
      rank: proj.mpg >= 15 ? percentileOf(v, PROJECTED_POOLS.get(key)!) : undefined,
      better,
    };
  });
}

/** How many misses each stat's range rests on. */
export const STAT_MISS_COUNT = STAT_MISSES.pts.length;
export const LAST_PROFILE_SEASON = lastSeason;
