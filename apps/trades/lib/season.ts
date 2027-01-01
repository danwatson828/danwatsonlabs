import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fitLine } from "@dwl/player-model/sim";
import {
  absenceSteps,
  driftBetweenHalves,
  fitAbsenceCost,
  fitLinear,
  fitWinSd,
  homeEdge,
  records,
  simulateRest,
  splitAt,
  srs,
  tiredGap,
  updateStrength,
  type Absence,
  type Fixture,
  type Forecast,
  type Played,
  type SeasonModel,
  type SeasonTeam,
  type Strength,
  winProbability,
} from "@dwl/player-model/season";
import { calibration } from "@dwl/player-model/stats";
import {
  chalkBracket,
  gameSwing,
  scorePostseason,
  simulateSeason,
  STAGES,
  type PostseasonTeam,
  type Stage,
} from "@dwl/player-model/postseason";
import history from "../../../data/nba/games.json";
import playoffs from "../../../data/nba/playoffs.json";
import current from "../../../data/nba/season_games.json";
import { sameName } from "@dwl/player-model";
import {
  bookIds,
  currentAbsences,
  MISSED_SEASONS,
  outsBefore,
  pastAbsences,
  type BookPlayer,
} from "@/lib/absences";
import { booksOf, strengthOf } from "@/lib/league";
import { NBA_TEAMS } from "@/lib/nba-teams";
import { SEASON_ROSTERS, SIM_TEAMS, TEAM_POINTS } from "@/lib/model-lab";
import { RANGE } from "@/lib/players";
import { INJURY_REPORT } from "@/lib/profiles";

/**
 * The in-season forecast (docs/evals/season-sim-v1.md), fitted and checked at build time:
 * the home edge and one game's spread from real games, the roster prior from the projections,
 * and a replay of the forecast on finished seasons from fixed points in the schedule, scored on
 * how they ended. Then the same forecast for the season under way.
 */

const CONFERENCE = new Map(NBA_TEAMS.map((t) => [t.code, t.conference as string]));
/** Divisions, for the tiebreakers: division leaders and division records. */
const DIVISION = new Map(NBA_TEAMS.map((t) => [t.code, t.division as string]));
const SEASONS = history.seasons as unknown as Record<string, Played[]>;
const seasonGames = (s: number) => SEASONS[String(s)] ?? [];
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const mae = (xs: number[]) => mean(xs.map(Math.abs));
/**
 * Short seasons, left out of fits and replays: 2011-12 was 66 games after the lockout, 2019-20
 * stopped for COVID-19, and 2020-21 was 72 games.
 */
const SHORT = new Set([2011, 2019, 2020]);
const FULL = Object.keys(SEASONS)
  .map(Number)
  .filter((s) => !SHORT.has(s))
  .sort((a, b) => a - b);

const day = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Home edge from the three seasons before `season`: it has shrunk since the 2010s. */
const edgeBefore = (season: number) =>
  homeEdge(
    FULL.filter((s) => s < season)
      .slice(-3)
      .flatMap(seasonGames),
  );

/**
 * Who sat, in past seasons (docs/evals/season-sim-v1.md, "Injuries"): for every game, the
 * rotation players each side was missing and the top-8 projected Game Score that cost it
 * (pastAbsences), and the gap between the two sides, home minus away.
 */
const SAT = new Map(
  MISSED_SEASONS.filter((s) => SEASONS[String(s)] && SEASON_ROSTERS.has(s)).map((s) => {
    const sides = pastAbsences(s, seasonGames(s), SEASON_ROSTERS.get(s)!);
    return [s, { sides, gap: sides.map((g) => g.home.lost - g.away.lost) }] as const;
  }),
);

/**
 * Rating points a point of top-8 Game Score sitting out costs, fitted on real margins
 * (fitAbsenceCost) from the full seasons through `season` only, so no forecast uses a cost
 * fitted on the games it forecasts.
 */
const COSTS = new Map<number, ReturnType<typeof fitAbsenceCost>>();
function costThrough(season: number) {
  let cost = COSTS.get(season);
  if (!cost) {
    cost = fitAbsenceCost(
      FULL.filter((s) => s <= season && SAT.has(s)).map((s) => ({
        played: seasonGames(s),
        lost: SAT.get(s)!.gap,
        edge: edgeBefore(s + 1),
      })),
    );
    COSTS.set(season, cost);
  }
  return cost;
}
/** What who sat moved each of a season's first `count` margins: srs takes it back out. */
const shiftOf = (season: number, perGs: number, count = Infinity) =>
  SAT.get(season)
    ?.gap.slice(0, count)
    .map((d) => -perGs * d);

/** Final opponent-adjusted margin of every team, every season (short ones too: a prior input). */
const FINAL_SRS = new Map(
  Object.keys(SEASONS)
    .map(Number)
    .map((s) => [s, srs(seasonGames(s), edgeBefore(s + 1))] as const),
);
/**
 * The same net of who sat, at the cost fitted through that season: each team at full strength,
 * as if its stars had played every game. Tested and left out of the forecast (ABSENCE_CHECK).
 */
const NET_SRS = new Map(
  Object.keys(SEASONS)
    .map(Number)
    .map(
      (s) =>
        [
          s,
          srs(seasonGames(s), edgeBefore(s + 1), 1000, shiftOf(s, costThrough(s).perGs)),
        ] as const,
    ),
);

/**
 * The five full seasons before `season`, for the spread and the drift: margins have widened
 * with scoring (one game's spread was about 11.5 points before 2016 and 14 since 2023), so older
 * seasons would make today's forecast too sure of itself.
 */
const recentFull = (season: number) => FULL.filter((s) => s < season).slice(-5);

/**
 * One game's spread: how far margins land from the two teams' full-season ratings plus the
 * edge, pooled over the five full seasons before `season`. Fitted ratings sit a little closer to
 * their own games than true strengths would, so the spread is computed on n − teams degrees of
 * freedom.
 */
const RESIDUALS = new Map(
  FULL.map((s) => {
    const r = FINAL_SRS.get(s)!;
    const edge = edgeBefore(s + 1);
    const ss = seasonGames(s).reduce(
      (acc, [, h, a, hs, as]) => acc + (hs - as - (r.get(h)! - r.get(a)! + edge)) ** 2,
      0,
    );
    return [s, { ss, n: seasonGames(s).length }] as const;
  }),
);
const gameSdBefore = (season: number) => {
  const ss = recentFull(season);
  const sum = ss.reduce((a, s) => a + RESIDUALS.get(s)!.ss, 0);
  const n = ss.reduce((a, s) => a + RESIDUALS.get(s)!.n, 0);
  return Math.sqrt(sum / (n - 30 * ss.length));
};
/**
 * The spread that decides who wins one game: a probit fit of every winner on the two teams'
 * full-season ratings plus the edge (fitWinSd), pooled over the five full seasons before
 * `season`. It runs about 1.2 points under the margin spread: blowouts widen margins without
 * changing who won.
 */
const WIN_GAPS = new Map(
  FULL.map((s) => {
    const r = FINAL_SRS.get(s)!;
    const edge = edgeBefore(s + 1);
    const g = seasonGames(s);
    return [
      s,
      {
        gaps: g.map(([, h, a]) => r.get(h)! - r.get(a)! + edge),
        homeWon: g.map(([, , , hs, as]) => hs > as),
      },
    ] as const;
  }),
);
const winSdBefore = (season: number) => {
  const ss = recentFull(season).map((s) => WIN_GAPS.get(s)!);
  return fitWinSd(
    ss.flatMap((x) => x.gaps),
    ss.flatMap((x) => x.homeWon),
  );
};
/** How far strength moves within a season, from the five full seasons before `season`. */
const driftBefore = (season: number) =>
  driftBetweenHalves(recentFull(season).map(seasonGames), edgeBefore(season), gameSdBefore(season));

/**
 * What the second night of a back-to-back costs, points: the same fit as an absence's cost
 * (fitAbsenceCost) with which side is tired in place of who sat, on the five full seasons before
 * `season`. It includes the stars who sit those nights. Centered, because the home edge already
 * holds the usual advantage: visitors are on back-to-backs more often.
 */
const TIRED = new Map(
  FULL.map((s) => {
    const gap = tiredGap(seasonGames(s));
    const usual = mean(gap);
    return [s, gap.map((g) => g - usual)] as const;
  }),
);
const RESTS = new Map<number, ReturnType<typeof fitAbsenceCost>>();
function restBefore(season: number) {
  let r = RESTS.get(season);
  if (!r) {
    r = fitAbsenceCost(
      recentFull(season).map((s) => ({
        played: seasonGames(s),
        lost: TIRED.get(s)!,
        edge: homeEdge(seasonGames(s)),
      })),
    );
    RESTS.set(season, r);
  }
  return r;
}

/**
 * The luck in one final rating, as a variance: one game's margin spread (that season, n − 30
 * degrees of freedom) over the games each team played.
 */
const ratingNoise = (season: number) => {
  const { ss, n } = RESIDUALS.get(season)!;
  return ss / (n - 30) / ((2 * n) / 30);
};

/**
 * The preseason prior, fitted only on seasons before `before`: each team's final rating from its
 * roster projection (top 8 players' Game Score against the league that season) and its rating
 * the season before. Last season's rating carries what Game Score misses (defense, coaching,
 * fit); out of sample it cut the prior's miss in 4 of 5 seasons (docs/evals/season-sim-v1.md).
 *
 * `residSd` is the miss against final ratings. A final rating carries the luck of its own 82
 * games, which the simulation draws again game by game, so the strength's uncertainty (`sd`) is
 * that miss with the rating's luck taken out (docs/evals/season-sim-v1.md, "Who wins one game").
 */
function priorFit(before: number, final = FINAL_SRS) {
  const pts = TEAM_POINTS.filter(
    (p) => p.season < before && FULL.includes(p.season) && final.has(p.season - 1),
  );
  const fit = fitLinear(
    pts.map((p) => [1, p.strength, final.get(p.season - 1)!.get(p.code)!]),
    pts.map((p) => final.get(p.season)!.get(p.code)!),
  );
  const luck = mean(pts.map((p) => ratingNoise(p.season)));
  return {
    ...fit,
    sd: Math.sqrt(fit.residSd ** 2 - luck),
    predict: (strength: number, last: number) =>
      fit.coef[0]! + fit.coef[1]! * strength + fit.coef[2]! * last,
  };
}
/** Roster alone, for what a trade is worth: last season's rating can't see who left. */
function rosterFit(before: number) {
  const pts = TEAM_POINTS.filter((p) => p.season < before && FULL.includes(p.season));
  return fitLine(
    pts.map((p) => p.strength),
    pts.map((p) => FINAL_SRS.get(p.season)!.get(p.code)!),
  );
}

export const CHECKPOINTS = [0, 10, 20, 30, 41, 60];
const REPLAY_RUNS = 400;

interface ReplayRow {
  season: number;
  at: number;
  code: string;
  actual: number;
  model: number;
  low: number;
  high: number;
  preseason: number;
  pace?: number;
  /** Postseason odds from this point, and the round the team actually reached (0 = missed). */
  post: Record<Stage, number>;
  reached: number;
}

/** The play-in began in 2020-21; before it, seeds 7 and 8 went straight to the first round. */
const PLAY_IN_FROM = 2020;
const REACHED = playoffs.seasons as Record<string, Record<string, number>>;
export const PLAYOFFS_SOURCE = {
  name: playoffs.source,
  url: playoffs.sourceUrl,
  asOf: playoffs.asOf,
};

/** Out for the rest of the season: later than any game. */
const SEASON_END = "9999-12-31";

/**
 * Every team's strength where teams had played `at` games of a finished season: its preseason
 * prior moved by the results so far, as played (the forecast), or with `net` every rating net
 * of who sat, at the cost fitted on the seasons before (tested, left out: ABSENCE_CHECK).
 */
function strengthsAt(season: number, at: number, net: boolean) {
  const gameSd = gameSdBefore(season);
  const winSd = winSdBefore(season);
  const edge = edgeBefore(season);
  const games = seasonGames(season);
  const cut = splitAt(games, at);
  if (cut.before.some((g, i) => g !== games[i])) throw new Error(`${season}: games out of order`);
  const cost = costThrough(season - 1).perGs;
  const final = net ? NET_SRS : FINAL_SRS;
  const fit = priorFit(season, final);
  const last = final.get(season - 1)!;
  const rating = srs(
    cut.before,
    edge,
    1000,
    net ? shiftOf(season, cost, cut.before.length) : undefined,
  );
  const sofar = records(cut.before);
  const teams = TEAM_POINTS.filter((p) => p.season === season).map((p) => {
    const rec = sofar.get(p.code) ?? { wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 };
    const prior = { mean: fit.predict(p.strength, last.get(p.code)!), sd: fit.sd };
    return {
      code: p.code,
      rec,
      prior,
      strength: updateStrength(prior, rating.get(p.code) ?? 0, rec.wins + rec.losses, gameSd),
    };
  });
  return { gameSd, winSd, edge, games, cut, cost, teams };
}

/** The forecast run on a finished season from the point where teams had played `at` games. */
function replay(season: number, at: number): ReplayRow[] {
  const { gameSd, winSd, edge, games, cut, cost, teams: now } = strengthsAt(season, at, false);
  const final = records(games);
  const priorOf = (code: string) => now.find((t) => t.code === code)!.prior;
  const model: SeasonModel = {
    edge,
    gameSd,
    winSd,
    drift: at ? driftBefore(season) : 0,
    playIn: season >= PLAY_IN_FROM,
  };
  const teams: SeasonTeam[] = now.map((t) => ({
    code: t.code,
    conference: CONFERENCE.get(t.code)!,
    division: DIVISION.get(t.code),
    wins: t.rec.wins,
    losses: t.rec.losses,
    strength: t.strength,
  }));
  // Who was out at the cut, back the day he next played (out for good if he never did): as if
  // the injury report had every return date right. Players out together are costed together.
  const sat = SAT.get(season);
  const rosters = SEASON_ROSTERS.get(season)!;
  const outs = sat ? outsBefore(games, sat.sides, cut.before.length, () => SEASON_END) : new Map();
  const absences = [...outs].flatMap(([code, list]) =>
    absenceSteps(code, rosters.get(code) ?? [], list, cost),
  );
  const run = simulateSeason(teams, cut.after, model, {
    runs: REPLAY_RUNS,
    seed: season * 100 + at,
    played: cut.before,
    absences,
  });
  const f = run.forecast;
  const preseason = simulateRest(
    teams.map((t) => ({ ...t, wins: 0, losses: 0, strength: priorOf(t.code) })),
    games.map(([d, h, a]) => [d, h, a] as const),
    { edge, gameSd, winSd },
    { runs: REPLAY_RUNS, seed: season },
  );
  return f.teams.map((t) => {
    const gp = t.wins + t.losses;
    const total = gp + t.remaining;
    return {
      season,
      at,
      code: t.code,
      actual: final.get(t.code)!.wins,
      model: t.mean,
      low: t.p10,
      high: t.p90,
      preseason: preseason.teams.find((x) => x.code === t.code)!.mean,
      pace: gp ? (t.wins / gp) * total : undefined,
      post: run.postseason.find((p) => p.code === t.code)!,
      reached: REACHED[String(season)]?.[t.code] ?? 0,
    };
  });
}

/** Seasons with roster projections: the data's first three seasons only feed them. */
const PROJECTED = new Set(TEAM_POINTS.map((p) => p.season));
/** Seasons the replay runs on: every full season with a prior fitted on two before it. */
export const REPLAY_SEASONS = FULL.filter(
  (s) => PROJECTED.has(s) && FULL.filter((x) => x < s && PROJECTED.has(x)).length >= 2,
);
const REPLAY = REPLAY_SEASONS.flatMap((s) => CHECKPOINTS.map((at) => replay(s, at))).flat();

/** Seasons replayed whose postseason is in the data. */
const SCORED = REPLAY_SEASONS.filter((s) => REACHED[String(s)]);

/**
 * How good the postseason odds were, from each point in the season: the Brier score by stage
 * against equal odds for every team, on the replayed seasons whose playoffs are in the data.
 */
export const POSTSEASON_BACKTEST = CHECKPOINTS.map((at) => ({
  at,
  seasons: SCORED.length,
  stages: scorePostseason(
    REPLAY.filter((r) => r.at === at && SCORED.includes(r.season)).map((r) => ({
      odds: r.post,
      reached: r.reached,
    })),
  ),
}));

/**
 * Do top-heavy teams beat their playoff odds? Playoff rotations shorten and stars play more
 * minutes, so a team whose strength sits in its top 3 could do better than odds built on the
 * regular season. Tested on the replayed seasons from 60 games in: each playoff team's rounds
 * won against the rounds its odds expected, set against its top-3 share of its top-8 projected
 * Game Score. A slope near zero, inside its noise, means the forecast needs no playoff term.
 */
export const ROTATION_CHECK = (() => {
  const at = CHECKPOINTS.at(-1)!;
  const rows = REPLAY.filter((r) => r.at === at && SCORED.includes(r.season) && r.reached >= 1).map(
    (r) => {
      const p = r.post;
      const expected = (p.round2 + p.confFinals + p.finals + p.title) / Math.max(p.playoffs, 1e-9);
      const star = TEAM_POINTS.find((t) => t.season === r.season && t.code === r.code)?.star;
      return { season: r.season, code: r.code, star, beat: r.reached - 1 - expected };
    },
  );
  const has = rows.filter((r): r is typeof r & { star: number } => r.star !== undefined);
  const fit = fitLine(
    has.map((r) => r.star),
    has.map((r) => r.beat),
  );
  const mx = mean(has.map((r) => r.star));
  const se = fit.residSd / Math.sqrt(has.reduce((a, r) => a + (r.star - mx) ** 2, 0));
  const sorted = has.toSorted((a, b) => b.star - a.star);
  const third = Math.round(sorted.length / 3);
  return {
    at,
    n: has.length,
    seasons: SCORED.length,
    /** Rounds above odds per 10 points of top-3 share, with its standard error. */
    per10: fit.b / 10,
    se10: se / 10,
    /** Rounds above odds, on average: the most top-heavy third against the least. */
    heavy: mean(sorted.slice(0, third).map((r) => r.beat)),
    flat: mean(sorted.slice(-third).map((r) => r.beat)),
    share: {
      heavy: mean(sorted.slice(0, third).map((r) => r.star)),
      flat: mean(sorted.slice(-third).map((r) => r.star)),
    },
  };
})();

/** Each replayed season's champion: its title odds and rank among the 30 at each point. */
export const CHAMPIONS = SCORED.map((season) => {
  const code = Object.entries(REACHED[String(season)]!).find(([, r]) => r === 5)![0];
  return {
    season,
    code,
    byPoint: CHECKPOINTS.map((at) => {
      const rows = REPLAY.filter((r) => r.season === season && r.at === at);
      const mine = rows.find((r) => r.code === code)!.post.title;
      return { at, title: mine, rank: 1 + rows.filter((r) => r.post.title > mine).length };
    }),
  };
});

/**
 * Are the postseason odds honest? Every replayed team-season's odds of reaching each round,
 * grouped by the odds given, against how often it happened (calibration). One team counts once
 * per round, so the rows of one team are related and the 90% ranges are a little too narrow.
 */
export const RELIABILITY_EDGES = [0, 0.02, 0.1, 0.25, 0.4, 0.6, 0.75, 0.9, 0.98, 1];
export const RELIABILITY = CHECKPOINTS.filter((at) => at > 0).map((at) => {
  const rows = REPLAY.filter((r) => r.at === at && SCORED.includes(r.season)).flatMap((r) =>
    STAGES.map((s) => ({ p: r.post[s.stage], hit: r.reached >= s.reached })),
  );
  const bins = calibration(rows, RELIABILITY_EDGES);
  return {
    at,
    n: rows.length,
    teamSeasons: rows.length / STAGES.length,
    bins,
    /** Bins whose 90% range holds the odds given: an honest forecast misses about 1 in 10. */
    inside: bins.filter((b) => b.predicted >= b.low && b.predicted <= b.high).length,
  };
});

/** Accuracy by point in the season: final-win misses for the forecast and two baselines. */
export const BACKTEST = CHECKPOINTS.map((at) => {
  const rows = REPLAY.filter((r) => r.at === at);
  return {
    at,
    teams: rows.length,
    model: mae(rows.map((r) => r.model - r.actual)),
    preseason: mae(rows.map((r) => r.preseason - r.actual)),
    pace: at ? mae(rows.map((r) => (r.pace ?? 0) - r.actual)) : undefined,
    coverage: mean(rows.map((r) => (r.actual >= r.low && r.actual <= r.high ? 1 : 0))),
    width: mean(rows.map((r) => r.high - r.low)),
  };
});

/**
 * Does knowing who sits make better forecasts? Every game after each cut in the replayed
 * seasons, called three ways from the strengths at the cut: ratings as played, no one out; the
 * same with who actually sat that game taken off each side at the fitted cost (what a game-day
 * injury report gives); and with every rating net of who sat as well, so a team isn't marked
 * down for games its stars missed. Scored by log loss and Brier score (lower is better). The
 * cost is fitted only on seasons before the one it's tested on. The second call is the
 * forecast's; the third adds nothing to it, so the forecast's ratings stay as played.
 */
export const ABSENCE_CHECK = (() => {
  const ways = 3;
  const cuts = CHECKPOINTS.filter((at) => at >= 20);
  const byCut = cuts.map((at) => {
    const logLoss = Array<number>(ways).fill(0);
    const brier = Array<number>(ways).fill(0);
    let n = 0;
    for (const season of REPLAY_SEASONS) {
      const sat = SAT.get(season);
      if (!sat) continue;
      const played = strengthsAt(season, at, false);
      const net = strengthsAt(season, at, true);
      const { games, cut, cost, edge, winSd } = net;
      const of = (run: typeof net, code: string) => run.teams.find((t) => t.code === code)!;
      for (let i = cut.before.length; i < games.length; i++) {
        const [, h, a, hs, as] = games[i]!;
        const won = hs > as ? 1 : 0;
        const side = sat.sides[i]!;
        const call = (run: typeof net, out: boolean) => {
          const sh = of(run, h).strength;
          const sa = of(run, a).strength;
          const off = out ? cost * (side.home.lost - side.away.lost) : 0;
          return winProbability(sh.mean - off, sa.mean, edge, Math.hypot(winSd, sh.sd, sa.sd));
        };
        const ps = [call(played, false), call(played, true), call(net, true)];
        ps.forEach((p, k) => {
          const q = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
          logLoss[k]! -= won ? Math.log(q) : Math.log(1 - q);
          brier[k]! += (p - won) ** 2;
        });
        n++;
      }
    }
    return { at, games: n, logLoss: logLoss.map((x) => x / n), brier: brier.map((x) => x / n) };
  });
  const seasons = REPLAY_SEASONS.filter((s) => SAT.has(s));
  // Why the ratings stay as played: a team's Game Score lost to absences in its first 41 games
  // against its last 41, over every full season, as a correlation.
  const halves = FULL.filter((s) => SAT.has(s)).flatMap((s) => {
    const by = new Map<string, [number[], number[]]>();
    seasonGames(s).forEach(([, h, a], i) => {
      const g = SAT.get(s)!.sides[i]!;
      for (const [team, side] of [
        [h, g.home],
        [a, g.away],
      ] as const) {
        const e = by.get(team) ?? [[], []];
        e[side.n <= 41 ? 0 : 1].push(side.lost);
        by.set(team, e);
      }
    });
    return [...by.values()].map(([x, y]) => [mean(x), mean(y)] as const);
  });
  const mx = mean(halves.map(([x]) => x));
  const my = mean(halves.map(([, y]) => y));
  const sxy = halves.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0);
  const sxx = halves.reduce((a, [x]) => a + (x - mx) ** 2, 0);
  const syy = halves.reduce((a, [, y]) => a + (y - my) ** 2, 0);
  return {
    seasons: seasons.length,
    byCut,
    persistence: { teamSeasons: halves.length, r: sxy / Math.sqrt(sxx * syy) },
    /** The cost each replayed season used, fitted on the seasons before it. */
    costs: seasons.map((s) => ({ season: s, ...costThrough(s - 1) })),
  };
})();

/**
 * Does rest make better forecasts? The same games called with and without each side's back-to-back
 * (restBefore, fitted on earlier seasons only), first with nobody's absence known, as for games
 * weeks away, then with who sat known, as on game day.
 */
export const REST_CHECK = (() => {
  const seasons = REPLAY_SEASONS.filter((s) => SAT.has(s) && TIRED.has(s));
  const rows = CHECKPOINTS.filter((at) => at >= 20).flatMap((at) =>
    seasons.map((season) => {
      const { games, cut, cost, edge, winSd, teams } = strengthsAt(season, at, false);
      const s = new Map(teams.map((t) => [t.code, t.strength]));
      const rest = restBefore(season).perGs;
      const sides = SAT.get(season)!.sides;
      const logLoss = [0, 0, 0, 0];
      for (let i = cut.before.length; i < games.length; i++) {
        const [, h, a, hs, as] = games[i]!;
        const sh = s.get(h)!;
        const sa = s.get(a)!;
        const tired = rest * TIRED.get(season)![i]!;
        const out = cost * (sides[i]!.home.lost - sides[i]!.away.lost);
        [0, tired, out, out + tired].forEach((off, k) => {
          const p = winProbability(sh.mean - off, sa.mean, edge, Math.hypot(winSd, sh.sd, sa.sd));
          const q = Math.min(Math.max(hs > as ? p : 1 - p, 1e-9), 1);
          logLoss[k]! -= Math.log(q);
        });
      }
      const n = games.length - cut.before.length;
      return { at, season, n, logLoss: logLoss.map((x) => x / n) };
    }),
  );
  return { rows, costs: seasons.map((season) => ({ season, ...restBefore(season) })) };
})();

// ---------- The season under way ----------

const PLAYED = current.played as unknown as Played[];
const UPCOMING = current.upcoming as unknown as Fixture[];
export const SEASON = {
  season: current.season,
  asOf: current.asOf,
  source: current.source,
  played: PLAYED.length,
  upcoming: UPCOMING.length,
};
const EDGE = edgeBefore(current.season);
const GAME_SD = gameSdBefore(current.season);
const WIN_SD = winSdBefore(current.season);
export const DRIFT = driftBefore(current.season);
/**
 * What the second night of a back-to-back costs, from the last five full seasons. Used for single
 * games only: in the replay it made no difference to final wins, which even out (REST_CHECK).
 */
export const REST_COST = restBefore(current.season);
export const MODEL: SeasonModel = {
  edge: EDGE,
  gameSd: GAME_SD,
  winSd: WIN_SD,
  drift: PLAYED.length ? DRIFT : 0,
};
/** Which side of each game left is on a back-to-back, against the season's average game. */
const TIRED_SIDES = tiredGap([...PLAYED, ...UPCOMING]);
const TIRED_SIDE = TIRED_SIDES.slice(PLAYED.length);
const TIRED_LEFT = TIRED_SIDE.map((g) => g - mean(TIRED_SIDES));
/** Back-to-backs left: the nights a team plays having played the day before. */
export const BACK_TO_BACKS = (() => {
  const dates = new Map<string, Set<string>>();
  for (const [d, h, a] of [...PLAYED, ...UPCOMING])
    for (const t of [h, a]) dates.set(t, (dates.get(t) ?? new Set()).add(d));
  const count = new Map(NBA_TEAMS.map((t) => [t.code as string, 0]));
  for (const [d, h, a] of UPCOMING)
    for (const t of [h, a]) if (dates.get(t)!.has(day(d, -1))) count.set(t, count.get(t)! + 1);
  return count;
})();

/** The prior for this season, from every finished season's fit. */
const PRIOR_FIT = priorFit(current.season);
const ROSTER_FIT = rosterFit(current.season);
/** Rating points per point of rotation Game Score: what a trade's change in strength is worth. */
export const PER_GS = ROSTER_FIT.b;
/** How far one player's projected Game Score misses, as a spread: what makes a trade uncertain. */
export const PLAYER_SD = Math.sqrt(mean(RANGE.errors.map((e) => (e - mean(RANGE.errors)) ** 2)));
export const PRIOR_SD = PRIOR_FIT.residSd;
/** The prior's uncertainty about true strength: its miss less the luck in a final rating. */
export const PRIOR_STRENGTH_SD = PRIOR_FIT.sd;
export const PRIOR_R2 = PRIOR_FIT.r2;
export const PRIOR_COEF = PRIOR_FIT.coef;
const LAST_SRS = FINAL_SRS.get(current.season - 1)!;
const LEAGUE_STRENGTH = mean(SIM_TEAMS.map((t) => t.rotation.reduce((a, b) => a + b, 0)));
const RECORDS = records(PLAYED);

/** Today's books: every live contract with a projection, or a rookie's draft-slot stand-in. */
export const BOOKS = new Map(
  NBA_TEAMS.map(
    (t) =>
      [
        t.code,
        booksOf(t.code)
          .filter((c) => !c.dead)
          .flatMap((c): BookPlayer[] => {
            const gs = strengthOf(c);
            return gs === undefined ? [] : [{ key: c.key, gs, name: c.name }];
          }),
      ] as const,
  ),
);
/** What a point of top-8 Game Score sitting out costs, fitted on every finished full season. */
const COST = costThrough(current.season - 1);
export const ABSENCE_COST = COST;
/** This season's games with who sat, against today's books (currentAbsences). */
const CURRENT_SAT = currentAbsences(PLAYED, BOOKS);
const RATING = srs(PLAYED, EDGE);

export interface TeamNow extends SeasonTeam {
  prior: Strength;
  rating: number;
  /** Share of the strength estimate that comes from this season's results. */
  weight: number;
  pointsFor: number;
  pointsAgainst: number;
  /** Average strength of the opponents left, against the league. */
  schedule: number;
}

export const TEAMS_NOW: TeamNow[] = SIM_TEAMS.map((t) => {
  const rec = RECORDS.get(t.code) ?? { wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 };
  const strength = t.rotation.reduce((a, b) => a + b, 0) - LEAGUE_STRENGTH;
  const prior = {
    mean: PRIOR_FIT.predict(strength, LAST_SRS.get(t.code) ?? 0),
    sd: PRIOR_FIT.sd,
  };
  const rating = RATING.get(t.code) ?? 0;
  const post = updateStrength(prior, rating, rec.wins + rec.losses, GAME_SD);
  return {
    code: t.code,
    conference: t.conference,
    division: DIVISION.get(t.code),
    wins: rec.wins,
    losses: rec.losses,
    pointsFor: rec.pointsFor,
    pointsAgainst: rec.pointsAgainst,
    prior,
    rating,
    weight: post.weight,
    strength: { mean: post.mean, sd: post.sd },
    schedule: 0,
  };
});
const NOW = new Map(TEAMS_NOW.map((t) => [t.code, t]));
for (const t of TEAMS_NOW) {
  const opps = UPCOMING.flatMap(([, h, a]) => (h === t.code ? [a] : a === t.code ? [h] : []));
  t.schedule = mean(opps.map((o) => NOW.get(o)!.strength.mean));
}

/** Card key and team of everyone on today's books, by ESPN id. */
const BY_ESPN = new Map(
  [...bookIds(BOOKS)].map(([key, id]) => {
    const team = [...BOOKS].find(([, ps]) => ps.some((p) => p.key === key))![0];
    return [id, { key, team }] as const;
  }),
);
/** A reported player on today's books: by ESPN id, else by name, his listed team first. */
function onBooks(r: { espnId?: string | null; name: string; team?: string | null }) {
  const byId = r.espnId ? BY_ESPN.get(r.espnId) : undefined;
  if (byId) return byId;
  const teams = [r.team, ...NBA_TEAMS.map((t) => t.code).filter((c) => c !== r.team)];
  for (const team of teams) {
    const him = team ? BOOKS.get(team)?.find((p) => sameName(p.name, r.name)) : undefined;
    if (him && team) return { key: him.key, team };
  }
  return undefined;
}
/** Expected return of each player listed Out or suspended, by card key. */
const REPORTED_OUT = new Map(
  INJURY_REPORT.players.flatMap((r) => {
    if ((r.status !== "Out" && r.status !== "Suspension") || !r.returnDate) return [];
    const at = onBooks(r);
    return at ? [[at.key, { ...at, until: r.returnDate, report: r }] as const] : [];
  }),
);

/**
 * Who's out, and what it costs (docs/evals/season-sim-v1.md, "Injuries"): every player on the
 * latest injury report listed Out or suspended is off his team's games before his expected
 * return. A team's players out together cost the drop in its top 8 with all of them gone
 * (absenceSteps), at the cost per point of Game Score fitted on past games; each player's row is
 * what he adds to teammates out longer (zero for one outside the top 8 alone). Day-to-day
 * players are left in: most of them play.
 */
export const ABSENCES: (Absence & {
  key: string;
  name: string;
  injury: string | null;
  status: string;
})[] = (() => {
  const first = UPCOMING[0]?.[0] ?? SEASON.asOf;
  const byTeam = new Map<string, { key: string; until: string }[]>();
  for (const o of REPORTED_OUT.values())
    if (o.until > first) byTeam.set(o.team, [...(byTeam.get(o.team) ?? []), o]);
  return [...byTeam].flatMap(([code, outs]) =>
    absenceSteps(code, BOOKS.get(code)!, outs, COST.perGs).map((step) => {
      // A player outside the top 8 costs nothing alone, but stays: with him out too, the next
      // man in for a starter is one further down.
      const r = REPORTED_OUT.get(step.key)!.report;
      return { ...step, name: r.name, injury: r.injury, status: r.status };
    }),
  );
})();
export const INJURIES_AS_OF = INJURY_REPORT.asOf;

export const FIXTURES = UPCOMING;
/**
 * What every simulation of the rest of this season has to know besides the teams: the results so
 * far (for tiebreakers) and who's out. The value of a move is a gap between two forecasts, so
 * one that leaves these out is measuring injuries too.
 */
export const KNOWN = { played: PLAYED, absences: ABSENCES };
export const FORECAST_RUNS = 10_000;
export const FORECAST_SEED = 2026;
// The regular season is exactly simulateRest's; each run also plays the postseason out.
const SEASON_SIM = simulateSeason(TEAMS_NOW, UPCOMING, MODEL, {
  runs: FORECAST_RUNS,
  seed: FORECAST_SEED,
  ...KNOWN,
});
export const FORECAST: Forecast = SEASON_SIM.forecast;
const BY_CODE = new Map(FORECAST.teams.map((t) => [t.code, t]));

/** What the roster alone said before the season: every game simulated from the prior. */
const PRESEASON_SIM = simulateSeason(
  TEAMS_NOW.map((t) => ({ ...t, wins: 0, losses: 0, strength: t.prior })),
  [...PLAYED.map(([d, h, a]) => [d, h, a] as const), ...UPCOMING],
  { edge: EDGE, gameSd: GAME_SD, winSd: WIN_SD },
  { runs: FORECAST_RUNS, seed: FORECAST_SEED },
);
export const PRESEASON: Forecast = PRESEASON_SIM.forecast;
const PRE_BY_CODE = new Map(PRESEASON.teams.map((t) => [t.code, t]));
export const preseasonOf = (code: string) => PRE_BY_CODE.get(code);
export const forecastOf = (code: string) => BY_CODE.get(code);

/** Playoff and title odds, now and before opening night. */
export const POSTSEASON: PostseasonTeam[] = SEASON_SIM.postseason;
const POST_BY_CODE = new Map(POSTSEASON.map((t) => [t.code, t]));
const PRE_POST_BY_CODE = new Map(PRESEASON_SIM.postseason.map((t) => [t.code, t]));
export const postseasonOf = (code: string) => POST_BY_CODE.get(code);
export const preseasonPostseasonOf = (code: string) => PRE_POST_BY_CODE.get(code);
export const teamNow = (code: string) => NOW.get(code);

/** Rank 1 = best, among all 30, by a number. */
export const rankBy = (code: string, f: (t: TeamNow) => number) =>
  [...TEAMS_NOW].sort((a, b) => f(b) - f(a)).findIndex((t) => t.code === code) + 1;

/** Conference standings now: wins first, then fewer losses. */
export function standingsOf(conference: string) {
  return TEAMS_NOW.filter((t) => t.conference === conference).sort(
    (a, b) => b.wins - b.losses - (a.wins - a.losses) || b.wins - a.wins,
  );
}

export const GAME_SPREAD = GAME_SD;
export const LAST_RATING = (code: string) => LAST_SRS.get(code);
export const HOME_EDGE = EDGE;

/** A conference in seed order today, each team with its forecast. */
export function conferenceTable(conference: string) {
  return standingsOf(conference).map((t) => ({ ...t, forecast: BY_CODE.get(t.code)! }));
}

// ---------- How the race got here, the bracket, and the games that move it ----------

/**
 * The forecast as it stood on the morning of `date`: the same priors and model, with only the
 * results before that day. Replays the season under way; nothing here was saved at the time.
 */
function seasonBefore(date: string, runs: number) {
  const cut = PLAYED.findIndex(([d]) => d >= date);
  const k = cut < 0 ? PLAYED.length : cut;
  const before = PLAYED.slice(0, k);
  const recs = records(before);
  const rating = srs(before, EDGE);
  // Who was out that morning (sat his team's last game), back the day he next played, or on the
  // return date the injury report gives now. Like the priors, this uses today's books: a player
  // not yet on the team then counts as out until his first game for it.
  const outs = outsBefore(PLAYED, CURRENT_SAT, k, (_, key) => REPORTED_OUT.get(key)?.until);
  const absences = [...outs].flatMap(([code, list]) =>
    absenceSteps(code, BOOKS.get(code) ?? [], list, COST.perGs),
  );
  const teams: SeasonTeam[] = TEAMS_NOW.map((t) => {
    const rec = recs.get(t.code) ?? { wins: 0, losses: 0 };
    const post = updateStrength(t.prior, rating.get(t.code) ?? 0, rec.wins + rec.losses, GAME_SD);
    return {
      code: t.code,
      conference: t.conference,
      division: t.division,
      wins: rec.wins,
      losses: rec.losses,
      strength: { mean: post.mean, sd: post.sd },
    };
  });
  const left = [
    ...PLAYED.filter(([d]) => d >= date).map(([d, h, a]) => [d, h, a] as const),
    ...UPCOMING,
  ];
  return simulateSeason(
    teams,
    left,
    { edge: EDGE, gameSd: GAME_SD, winSd: WIN_SD, drift: before.length ? DRIFT : 0 },
    { runs, seed: FORECAST_SEED, played: before, absences },
  );
}

/**
 * Forecasts saved each morning by the daily refresh (data/nba/forecast_history.json, written by
 * scripts/snapshot-forecast.ts). Read from disk so a fresh checkout without it still builds.
 */
export interface SavedForecast {
  /** The morning the forecast was made, and the last results it had. */
  date: string;
  asOf: string;
  season: number;
  teams: Record<string, { wins: number; top6: number } & Record<Stage, number>>;
}
const ARCHIVE_FILE = path.resolve(process.cwd(), "../../data/nba/forecast_history.json");
export const SAVED: SavedForecast[] = existsSync(ARCHIVE_FILE)
  ? (JSON.parse(readFileSync(ARCHIVE_FILE, "utf8")) as { days: SavedForecast[] }).days.filter(
      (d) => d.season === current.season,
    )
  : [];

const OPENING = PLAYED[0]?.[0];
const TODAY = day(SEASON.asOf, 1);
const FIRST_SAVED = SAVED[0]?.date ?? TODAY;
/** Opening night and every week after it, replayed, until the first saved morning; then every
 * saved morning; then today. */
const RACE_DATES = OPENING
  ? [
      ...new Set([
        ...Array.from({ length: 52 }, (_, i) => day(OPENING, 7 * i)).filter(
          (d) => d < FIRST_SAVED && d <= SEASON.asOf,
        ),
        ...SAVED.map((d) => d.date).filter((d) => d < TODAY),
        TODAY,
      ]),
    ].sort()
  : [];
const savedOn = (d: string) => SAVED.find((x) => x.date === d);
const RACE_ODDS: ((code: string) => number)[] = RACE_DATES.map((d, i) => {
  const saved = savedOn(d);
  if (d === TODAY) return (code) => POST_BY_CODE.get(code)!.title;
  if (saved) return (code) => saved.teams[code]?.title ?? 0;
  const run = i === 0 ? PRESEASON_SIM.postseason : seasonBefore(d, 3000).postseason;
  return (code) => run.find((p) => p.code === code)!.title;
});

/**
 * Every team's title odds on each date: replayed weekly from opening night until the daily
 * archive starts, then as saved each morning, then today. `replayed` marks the dates that were
 * worked out afterward with today's rosters rather than saved at the time.
 */
export const TITLE_RACE = {
  dates: RACE_DATES,
  replayed: RACE_DATES.map((d) => d !== TODAY && !savedOn(d)),
  teams: TEAMS_NOW.map((t) => ({
    code: t.code,
    title: RACE_ODDS.map((odds) => odds(t.code)),
  })),
};

/** The likeliest bracket: seeds by forecast wins, each series at today's strengths. */
export const BRACKET = chalkBracket(
  FORECAST.teams.map((t) => ({
    code: t.code,
    conference: NOW.get(t.code)!.conference,
    wins: t.mean,
    strength: NOW.get(t.code)!.strength.mean,
  })),
  MODEL,
);

/** What a team's missing players take off its strength on a date (usually negative). */
const outOn = (code: string, date: string) =>
  ABSENCES.reduce((sum, x) => (x.code === code && date < x.until ? sum + x.delta : sum), 0);

const SWING_RUNS = 2000;
const TOP6_NOW = new Map(FORECAST.teams.map((t) => [t.code, t.playoff]));
const tight = (q: number) => q * (1 - q);

export interface GameThatMatters {
  date: string;
  home: string;
  away: string;
  /** The home team's chance to win this game, rest included. */
  homeWin: number;
  /** Who is on the second night of a back-to-back, when only one side is. */
  tired?: string;
  /** Each side's top-6 odds if it wins and if it loses. */
  top6: { home: { win: number; loss: number }; away: { win: number; loss: number } };
  /** Top-6 odds the result moves across the league, rivals included (gameSwing's `moved`). */
  stakes: number;
}

/**
 * The games in the coming week whose results move the top-6 race most, rivals included: each one
 * played out both ways on the same random draws (gameSwing). A cheap screen first (teams near
 * the line, close games) so only the likeliest 12 are run in full.
 */
export const GAMES_THAT_MATTER: GameThatMatters[] = (() => {
  const first = UPCOMING[0]?.[0];
  if (!first) return [];
  const end = day(first, 6);
  return UPCOMING.map((g, index) => ({ g, index }))
    .filter(({ g }) => g[0] <= end)
    .map(({ g, index }) => {
      const [, h, a] = g;
      const at = (code: string) => NOW.get(code)!.strength.mean + outOn(code, g[0]);
      const tired = REST_COST.perGs * TIRED_LEFT[index]!;
      const p = winProbability(at(h) - tired, at(a), EDGE, WIN_SD);
      const screen = (tight(TOP6_NOW.get(h)!) + tight(TOP6_NOW.get(a)!)) * (0.5 + tight(p));
      return { g, index, p, screen };
    })
    .toSorted((x, y) => y.screen - x.screen)
    .slice(0, 12)
    .map(({ g, index, p }) => {
      const s = gameSwing(TEAMS_NOW, UPCOMING, MODEL, index, {
        runs: SWING_RUNS,
        seed: FORECAST_SEED,
        ...KNOWN,
      });
      const top6 = (run: typeof s.ifHomeWins, code: string) =>
        run.forecast.teams.find((t) => t.code === code)!.playoff;
      return {
        date: g[0],
        home: g[1],
        away: g[2],
        homeWin: p,
        tired: TIRED_SIDE[index] === 1 ? g[1] : TIRED_SIDE[index] === -1 ? g[2] : undefined,
        top6: {
          home: { win: top6(s.ifHomeWins, g[1]), loss: top6(s.ifAwayWins, g[1]) },
          away: { win: top6(s.ifAwayWins, g[2]), loss: top6(s.ifHomeWins, g[2]) },
        },
        stakes: s.moved.top6,
      };
    })
    .toSorted((x, y) => y.stakes - x.stakes);
})();
