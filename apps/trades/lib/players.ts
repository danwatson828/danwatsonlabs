import "server-only";
import {
  ageOn,
  nameKey,
  agingFor,
  backtest,
  gameScore,
  leagueRates,
  matchBirthDates,
  perGameOf,
  careers,
  fitRidgeRows,
  pooledRidgeBacktest,
  predictRidge,
  project,
  RIDGE_FEATURES,
  ridgeBacktest,
  ridgeFeatures,
  ridgeRows,
  sameName,
  type PlayerHistory,
  type Projection,
  type Rates,
  type RidgeFit,
} from "@dwl/player-model";
import { slotGameScore, type HistoryPick } from "@dwl/player-model/draft";
import { SKILLS, type Skill, type Skills } from "@dwl/player-model/fit";
import { pooledMisses } from "@dwl/player-model/stats";
import contracts from "../../../data/nba/contracts.json";
import drafts from "../../../data/nba/draft_history.json";
import data from "../../../data/nba/player_seasons.json";

/** Real data: BallDontLie API box scores via Dan Watson's NBA Analytics database. */
export const STATS_SOURCE = {
  name: data.source,
  url: data.sourceUrl,
  asOf: data.asOf,
  seasons: data.seasons,
};

/** Birth dates come from the contracts data, matched by name; unmatched players get no age adjustment. */
const players = matchBirthDates(
  data.players as PlayerHistory[],
  contracts.teams.flatMap((t) => t.players),
);
/** Every player's history with birth dates matched: the model lab reruns checks on it. */
export const HISTORY = players;
const lastSeason = Math.max(...players.flatMap((p) => p.seasons.map((s) => s.season)));
export const TARGET_SEASON = lastSeason + 1;
export const LAST_STATS_SEASON = lastSeason;
export const seasonLabel = (y: number) => `${y}-${String(y + 1).slice(2)}`;

/** First season in the data: 2001 is 2001-02. */
const DATA_FROM = Math.min(...players.flatMap((p) => p.seasons.map((s) => s.season)));
/** First season with three seasons of history before it in the data. */
export const FIRST_BACKTEST = DATA_FROM + 3;
const backtestSeasons = (to: number) =>
  Array.from({ length: to - FIRST_BACKTEST + 1 }, (_, i) => FIRST_BACKTEST + i);

/**
 * The player projection (docs/evals/model-bakeoff.md): ridge on the 3-2-1 projection, the last
 * three seasons, box-score shape and career stage, fitted on every 500+ minute season with a
 * season before it. Each season's fit uses only the seasons before it.
 */
const CAREERS = careers(
  players,
  drafts.picks as { id: number | null; year: number; pick: number }[],
);
const RIDGE_ROWS = ridgeRows(
  players,
  Array.from({ length: lastSeason - DATA_FROM }, (_, i) => DATA_FROM + 1 + i),
  CAREERS,
  DATA_FROM,
);
const fits = new Map<number, RidgeFit>();
const ridgeFitFor = (season: number) => {
  let fit = fits.get(season);
  if (!fit) {
    fit = fitRidgeRows(RIDGE_ROWS.filter((r) => r.season < season));
    fits.set(season, fit);
  }
  return fit;
};

/**
 * A player's projected season, made only from seasons before it: ridge's Game Score where he
 * played last season (`aged` 0, since ridge has career stage built in), else the 3-2-1
 * projection with the age curve. The box-score line is the 3-2-1 one either way.
 */
export function projectionFor(
  p: (typeof players)[number],
  season: number,
  league: Rates,
  ageAdjust?: (p: PlayerHistory, proj: Projection) => Projection & { ageAdjustment: number },
): (Projection & { ageAdjustment: number; ridge: boolean }) | undefined {
  const base = project(p, season, league);
  if (!base) return undefined;
  const f = ridgeFeatures(p, season, league, CAREERS.get(p.id), DATA_FROM);
  if (f)
    return {
      ...base,
      gameScore: predictRidge(
        ridgeFitFor(season),
        RIDGE_FEATURES.map((k) => f[k]!),
      ),
      ageAdjustment: 0,
      ridge: true,
    };
  const aged = ageAdjust ? ageAdjust(p, base) : { ...base, ageAdjustment: 0 };
  return { ...aged, ridge: false };
}

/** How the model did projecting the last finished season, fitted only on the seasons before it. */
export const BACKTEST = ridgeBacktest(RIDGE_ROWS, lastSeason);
/** The model it replaced, on the same players: the 3-2-1 projection with the age curve. */
export const BACKTEST_V0 = backtest(players, lastSeason, 500, agingFor(players, lastSeason).adjust);
/** Ridge against the 3-2-1 projection (with its age curve), season by season, out of sample. */
export const PROJECTION_BY_SEASON = backtestSeasons(lastSeason).map((season) => {
  const r = ridgeBacktest(RIDGE_ROWS, season);
  const v0 = backtest(players, season, 500, agingFor(players, season).adjust);
  return {
    season,
    n: r.n,
    ridge: r.modelMae,
    v0: v0.modelMae,
    plain: r.production,
    naive: r.baselineMae,
  };
});

/**
 * Ranges and simulation draws: every miss the model made, each season projected only from the
 * seasons before it, pooled over every season with three seasons of history. Thousands of
 * misses instead of one season's few hundred; the lab checks the 80% range holds out of sample.
 */
export const RANGE = pooledRidgeBacktest(RIDGE_ROWS, backtestSeasons(lastSeason));
/** The same pooling for each box score stat, scaled by the projection (stats.ts). */
export const STAT_MISSES = pooledMisses(players, backtestSeasons(lastSeason));
/** Rolling-origin check: each season's misses against the range set from the seasons before. */
export const ROLLING = backtestSeasons(lastSeason)
  .slice(2)
  .map((season) => {
    const prior = pooledRidgeBacktest(RIDGE_ROWS, backtestSeasons(season - 1));
    const test = ridgeBacktest(RIDGE_ROWS, season);
    const inside = test.errors.filter((e) => e >= prior.p10 && e <= prior.p90).length;
    return {
      season,
      n: test.n,
      mae: test.modelMae,
      naiveMae: test.baselineMae,
      low: prior.p10,
      high: prior.p90,
      coverage: inside / test.n,
      below: test.errors.filter((e) => e < prior.p10).length / test.n,
      above: test.errors.filter((e) => e > prior.p90).length / test.n,
      fromSeasons: prior.seasons,
    };
  });

const aging = agingFor(players, TARGET_SEASON);
export const AGE_CURVE = aging.curve;

export interface PlayerRow {
  id: number;
  name: string;
  position: string;
  team: string;
  /** Projected Game Score per game, with an 80% range from the backtest. */
  gameScore: number;
  low: number;
  high: number;
  /** Age on Feb 1 of the projected season, if his birth date matched. */
  age?: number;
  /** Game Score per game the age curve added (or took away): only without a season last year. */
  ageAdjustment: number;
  /** Projected by the ridge model (he played last season); else the 3-2-1 projection. */
  ridge: boolean;
  /** Last season's Game Score per game, if he played. */
  last?: number;
  mpg: number;
  games: number;
  pts: number;
  reb: number;
  ast: number;
  rank: number;
}

const league = leagueRates(players, [lastSeason, lastSeason - 1, lastSeason - 2]);

const projectAged = (p: (typeof players)[number]) =>
  projectionFor(p, TARGET_SEASON, league, aging.adjust);

/** A player's season lines, most recent first, and his age last season if known. */
export function historyOf(id: number) {
  const p = players.find((x) => x.id === id);
  if (!p) return undefined;
  return {
    seasons: [...p.seasons].filter((s) => s.gp > 0).sort((a, b) => b.season - a.season),
    ageLastSeason: p.birthDate ? ageOn(p.birthDate, lastSeason) : undefined,
    birthDate: p.birthDate,
  };
}

/** Per-36 skill rates from a projected line, oriented so higher is better. */
function skillRates(p: { mpg: number; perGame: Rates }): Skills {
  const g = p.perGame;
  const per36 = (x: number) => (x * 36) / p.mpg;
  return {
    fg3m: per36(g.fg3m),
    eff: g.pts / (2 * (g.fga + 0.44 * g.fta)),
    ast: per36(g.ast),
    tov: -per36(g.tov),
    oreb: per36(g.oreb),
    dreb: per36(g.dreb),
    blk: per36(g.blk),
    stl: per36(g.stl),
  };
}
let skillScale: Record<Skill, { mean: number; sd: number }> | undefined;
/**
 * His projected skills, in standard deviations from the average player projected for 15 or more
 * minutes a game.
 */
export function skillsOf(id: number): Skills | undefined {
  if (!skillScale) {
    const pool = PROJECTIONS.filter((p) => p.mpg >= 15).map(skillRates);
    skillScale = Object.fromEntries(
      SKILLS.map((k) => {
        const xs = pool.map((r) => r[k]);
        const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
        return [
          k,
          { mean, sd: Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length) },
        ];
      }),
    ) as Record<Skill, { mean: number; sd: number }>;
  }
  const proj = projectionOf(id);
  if (!proj || !proj.mpg) return undefined;
  const r = skillRates(proj);
  return Object.fromEntries(
    SKILLS.map((k) => [
      k,
      Math.round(((r[k] - skillScale![k].mean) / skillScale![k].sd) * 100) / 100,
    ]),
  ) as Skills;
}

const byId = new Map(players.map((p) => [p.id, p]));
/** One player's projection for the target season, age-adjusted, with every box score stat. */
export const projectionOf = (id: number) => {
  const p = byId.get(id);
  return p && projectAged(p);
};

/** Every player's projection for the target season, age-adjusted. */
export const PROJECTIONS = players.flatMap((p) => projectAged(p) ?? []);

export const PLAYER_ROWS: PlayerRow[] = players
  .flatMap((p) => {
    const proj = projectAged(p);
    if (!proj) return [];
    const lastLine = p.seasons.find((s) => s.season === lastSeason);
    return [
      {
        id: p.id,
        name: p.name,
        position: p.position,
        team: p.team,
        gameScore: proj.gameScore,
        low: proj.gameScore + RANGE.p10,
        high: proj.gameScore + RANGE.p90,
        age: p.birthDate ? ageOn(p.birthDate, TARGET_SEASON) : undefined,
        ageAdjustment: proj.ageAdjustment,
        ridge: proj.ridge,
        last: lastLine && lastLine.gp > 0 ? gameScore(perGameOf(lastLine)) : undefined,
        mpg: proj.mpg,
        games: proj.games,
        pts: proj.perGame.pts,
        reb: proj.perGame.reb,
        ast: proj.perGame.ast,
        rank: 0,
      },
    ];
  })
  .sort((a, b) => b.gameScore - a.gameScore || a.id - b.id)
  .map((r, i) => ({ ...r, rank: i + 1 }));

const idByName = new Map(PLAYER_ROWS.map((r) => [nameKey(r.name), r.id]));
/**
 * The player page id for a name from the contracts data, if he has a projection. The sources
 * spell some names differently ("Herb" / "Herbert Jones", "Yang Hansen" / "Hansen Yang"): failing
 * an exact match, the one projected player whose name is the same (sameName), if only one is.
 */
export function playerIdByName(name: string) {
  const exact = idByName.get(nameKey(name));
  if (exact !== undefined) return exact;
  const like = PLAYER_ROWS.filter((r) => sameName(r.name, name));
  return like.length === 1 ? like[0]!.id : undefined;
}

// ---------- Rookies: the draft slot is the prior ----------

const DRAFT_PICKS = drafts.picks as unknown as (HistoryPick & {
  id: number | null;
  name: string | null;
})[];
/** Who went where in every draft in the data, the recent ones too (drafts.recent). */
const SLOTS = [
  ...DRAFT_PICKS.flatMap((p) =>
    p.id === null ? [] : [{ year: p.year, pick: p.pick, id: p.id, name: p.name! }],
  ),
  ...drafts.recent,
];
export const DRAFT_SLOT = new Map(SLOTS.map((s) => [s.id, { year: s.year, pick: s.pick }]));
/** A recent pick's slot by name, for a player the box scores haven't seen yet. */
export function draftSlotByName(name: string, since: number) {
  const like = SLOTS.filter((s) => s.year >= since && sameName(s.name, name));
  return like.length === 1 ? { year: like[0]!.year, pick: like[0]!.pick } : undefined;
}

const rookieLines = new Map<number, number[]>();
/**
 * What a rookie taken at `pick` is expected to give in `season`: the average rookie year at his
 * slot, from drafts before that season (slotGameScore). It stands in for a projection only when
 * a player has no NBA seasons to project from.
 */
export function rookieGameScore(pick: number, season: number) {
  let line = rookieLines.get(season);
  if (!line) {
    line = slotGameScore(
      DRAFT_PICKS.filter((p) => p.year < season),
      0,
    );
    rookieLines.set(season, line);
  }
  return line[pick - 1];
}
