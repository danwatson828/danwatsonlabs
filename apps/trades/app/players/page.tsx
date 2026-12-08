import type { Metadata } from "next";
import { PlayersBrowser } from "@/components/players-browser";
import { LEAGUE_PLAYERS, TEAMS } from "@/lib/league";
import {
  AGE_CURVE,
  BACKTEST,
  BACKTEST_V0,
  PROJECTION_BY_SEASON,
  seasonLabel,
  STATS_SOURCE,
  TARGET_SEASON,
} from "@/lib/players";

export const metadata: Metadata = { title: "Players · Front Office" };

const one = (n: number) => n.toFixed(1);

export default function PlayersPage() {
  const gain = 1 - BACKTEST.modelMae / BACKTEST.baselineMae;
  const won = PROJECTION_BY_SEASON.filter((r) => r.ridge < r.v0).length;
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-title font-semibold tracking-tight text-ink">
          Players, projected for {seasonLabel(TARGET_SEASON)}
        </h1>
        <p className="text-footer text-muted-foreground">
          Projection beat repeating last season by {Math.round(gain * 100)}% in a backtest (
          {BACKTEST.modelMae.toFixed(2)} vs {BACKTEST.baselineMae.toFixed(2)} GS miss).
        </p>
      </div>
      <PlayersBrowser players={LEAGUE_PLAYERS} teams={TEAMS.map((t) => t.code).sort()} />
      <details className="max-w-3xl text-footer text-muted-foreground">
        <summary className="cursor-pointer text-link">How the numbers work</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>
            Proj: Game Score per game (John Hollinger) next season, from a ridge regression fitted
            on every season since {seasonLabel(PROJECTION_BY_SEASON[0]!.season - 2)}: a 3-2-1
            weighted history pulled toward league average, each of the last three seasons, minutes,
            the shape of the box score, years in the league and draft slot. Out of sample it beat
            the old 3-2-1 projection with aging in {won} of {PROJECTION_BY_SEASON.length} seasons (
            {seasonLabel(BACKTEST.season)}: {BACKTEST.modelMae.toFixed(2)} vs{" "}
            {BACKTEST_V0.modelMae.toFixed(2)} GS miss).
          </li>
          <li>
            Players who missed last season keep the 3-2-1 projection plus one year of aging (
            {one(AGE_CURVE.at(21))} per 36 at 21, {one(AGE_CURVE.at(33))} at 33). The stat line
            (points, rebounds, assists) is the 3-2-1 one for everyone.
          </li>
          <li>
            Worth: what that projection draws in salary on this season&apos;s market. Deal +/−:
            worth minus pay over the contract.
          </li>
          <li>Trade window: when his contract carries the most surplus to a partner.</li>
          <li>
            Stats: {STATS_SOURCE.name}, {STATS_SOURCE.seasons.join(", ")}, through{" "}
            {STATS_SOURCE.asOf}. Rookies have no projection.
          </li>
        </ul>
      </details>
    </div>
  );
}
