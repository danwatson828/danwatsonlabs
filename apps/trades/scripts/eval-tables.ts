/**
 * Prints the numbers in docs/evals/season-sim-v1.md from the same lib/season.ts the site builds
 * from, as Markdown, so the doc can be brought up to date instead of drifting from the lab:
 *
 *   pnpm --filter @dwl/trades eval
 *
 * Paste the tables into the doc after a data refresh or a model change.
 */
import {
  ABSENCE_CHECK,
  ABSENCE_COST,
  ABSENCES,
  BACKTEST,
  CHAMPIONS,
  DRIFT,
  GAME_SPREAD,
  HOME_EDGE,
  PER_GS,
  PLAYER_SD,
  POSTSEASON_BACKTEST,
  PRIOR_COEF,
  PRIOR_R2,
  MODEL,
  PRIOR_SD,
  PRIOR_STRENGTH_SD,
  RELIABILITY,
  REPLAY_SEASONS,
  ROTATION_CHECK,
  SEASON,
} from "../lib/season";

const f = (x: number, d = 1) => x.toFixed(d);
const pct = (x: number) => `${Math.round(100 * x)}%`;
const label = (s: number) => `${s}-${String((s + 1) % 100).padStart(2, "0")}`;

/** A Markdown table, numbers right-aligned. */
function table(head: string[], rows: (string | number)[][]) {
  const cells = [head, ...rows.map((r) => r.map(String))];
  const width = head.map((_, i) => Math.max(...cells.map((r) => r[i]!.length), 3));
  const line = (r: string[]) => `| ${r.map((c, i) => c.padStart(width[i]!)).join(" | ")} |`;
  return [line(head), `| ${width.map((w) => `${"-".repeat(w - 1)}:`).join(" | ")} |`]
    .concat(rows.map((r) => line(r.map(String))))
    .join("\n");
}

const out: string[] = [];
const say = (s = "") => out.push(s);

say(`# Numbers for docs/evals/season-sim-v1.md`);
say();
say(
  `Build data: ${SEASON.source}, season ${label(SEASON.season)} through ${SEASON.asOf} ` +
    `(${SEASON.played} games played, ${SEASON.upcoming} left). Replayed seasons: ` +
    `${REPLAY_SEASONS.map(label).join(", ")}.`,
);
say();
say(`## Model`);
say();
say(
  `- Prior: final rating ≈ ${f(PRIOR_COEF[1]!, 2)} × centered top-8 Game Score + ` +
    `${f(PRIOR_COEF[2]!, 2)} × last season's rating; R² ${f(PRIOR_R2, 2)}, residual ±${f(PRIOR_SD)}, ±${f(PRIOR_STRENGTH_SD)} less the luck in a final rating.`,
);
say(
  `- One game's margin spread ${f(GAME_SPREAD)}; who wins one game ${f(MODEL.winSd ?? GAME_SPREAD)}; home edge ${f(HOME_EDGE, 2)}; drift ±${f(DRIFT)}.`,
);
say(
  `- Trade slope ${f(PER_GS, 2)} rating points per point of Game Score; one projection's miss ±${f(PLAYER_SD)}.`,
);
say();
say(`## Injuries`);
say();
say(
  `- Cost: ${f(ABSENCE_COST.perGs, 3)} ± ${f(ABSENCE_COST.se, 3)} rating points per point of ` +
    `top-8 Game Score out, on ${ABSENCE_COST.n} games. By replayed season (fitted before it): ` +
    ABSENCE_CHECK.costs.map((c) => `${label(c.season)} ${f(c.perGs, 3)}`).join(", ") +
    ".",
);
say(
  `- Persistence: first-half against second-half Game Score lost, r = ` +
    `${f(ABSENCE_CHECK.persistence.r, 2)} over ${ABSENCE_CHECK.persistence.teamSeasons} team-seasons.`,
);
say(`- Out now: ${ABSENCES.length} players with a cost.`);
say();
say(
  table(
    [
      "Games in",
      "Games",
      "Brier, before",
      "Who sat",
      "Full strength",
      "Log loss, before",
      "Who sat",
      "Full strength",
    ],
    ABSENCE_CHECK.byCut.map((c) => [
      c.at,
      c.games,
      ...c.brier.map((b) => f(b, 4)),
      ...c.logLoss.map((l) => f(l, 4)),
    ]),
  ),
);
say();
say(`## Checks`);
say();
say(
  table(
    ["Games in", "Forecast miss", "Roster only", "Record pace", "80% range held", "Range width"],
    BACKTEST.map((b) => [
      b.at,
      f(b.model, 2),
      f(b.preseason, 2),
      b.pace === undefined ? "–" : f(b.pace, 2),
      pct(b.coverage),
      f(b.width),
    ]),
  ),
);
say();
say(`## Playoffs: skill against equal odds (Brier in brackets)`);
say();
say(
  table(
    ["Games in", ...POSTSEASON_BACKTEST[0]!.stages.map((s) => s.stage)],
    POSTSEASON_BACKTEST.map((p) => [
      p.at,
      ...p.stages.map((s) => `${pct(s.skill)} (${f(s.brier, 4)})`),
    ]),
  ),
);
say();
const top3 = CHAMPIONS.filter((c) => c.byPoint.find((p) => p.at === 41)!.rank <= 3);
say(
  `Champions in the top three for the title at 41 games: ${top3.length} of ${CHAMPIONS.length} ` +
    `(${top3.map((c) => label(c.season)).join(", ")}).`,
);
say();
const r = ROTATION_CHECK;
say(
  `Playoff rotations (from ${r.at} games, ${r.n} playoff teams): most top-heavy third ` +
    `(${pct(r.share.heavy)}) ${f(r.heavy, 2)} rounds against odds, least (${pct(r.share.flat)}) ` +
    `${f(r.flat, 2)}; slope ${f(r.per10, 2)} ± ${f(r.se10, 2)} per 10 points of share.`,
);
say();
say(`## Calibration`);
for (const c of RELIABILITY) {
  say();
  say(
    `At ${c.at} games, ${c.teamSeasons} team-seasons: ${c.inside} of ${c.bins.length} bands hold the odds given.`,
  );
  if (c.at !== 41) continue;
  say();
  say(
    table(
      ["Odds given", "Calls", "Average", "Happened", "Chance allows"],
      c.bins.map((b) => [
        `${Math.round(100 * b.lo)}–${Math.round(100 * b.hi)}%`,
        b.n,
        pct(b.predicted),
        pct(b.observed),
        `${Math.round(100 * b.low)}–${Math.round(100 * b.high)}%`,
      ]),
    ),
  );
}

console.log(out.join("\n"));
