/**
 * Saves the morning's forecast to data/nba/forecast_history.json, so the season can later be
 * shown as the forecast stood each day rather than replayed with hindsight. The daily refresh
 * (.github/workflows/data-refresh.yml) runs it after new results land:
 *
 *   pnpm --filter @dwl/trades snapshot
 *
 * One entry per morning, keyed by the day after the last result; running it again the same
 * morning replaces that entry. It runs the same lib/season.ts the site builds from.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FORECAST, FORECAST_RUNS, FORECAST_SEED, POSTSEASON, SEASON } from "../lib/season";

const FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../data/nba/forecast_history.json",
);
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const nextDay = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

interface Day {
  date: string;
  asOf: string;
  season: number;
  teams: Record<string, Record<string, number>>;
}
const archive: { about: string; runs: number; seed: number; days: Day[] } = existsSync(FILE)
  ? JSON.parse(readFileSync(FILE, "utf8"))
  : {
      about:
        "The season forecast as it stood each morning: each team's mean final wins, top-6 odds, and odds of reaching each playoff round. Written by apps/trades/scripts/snapshot-forecast.ts.",
      runs: FORECAST_RUNS,
      seed: FORECAST_SEED,
      days: [],
    };

const post = new Map(POSTSEASON.map((p) => [p.code, p]));
const entry: Day = {
  date: nextDay(SEASON.asOf),
  asOf: SEASON.asOf,
  season: SEASON.season,
  teams: Object.fromEntries(
    FORECAST.teams
      .toSorted((a, b) => a.code.localeCompare(b.code))
      .map((t) => {
        const p = post.get(t.code)!;
        return [
          t.code,
          {
            wins: Math.round(t.mean * 10) / 10,
            top6: r3(t.playoff),
            playoffs: r3(p.playoffs),
            round2: r3(p.round2),
            confFinals: r3(p.confFinals),
            finals: r3(p.finals),
            title: r3(p.title),
          },
        ];
      }),
  ),
};
archive.days = [...archive.days.filter((d) => d.date !== entry.date), entry].sort((a, b) =>
  a.date.localeCompare(b.date),
);
writeFileSync(FILE, JSON.stringify(archive, null, 1) + "\n");
console.log(`saved the forecast for ${entry.date} (results through ${entry.asOf}) to ${FILE}`);
