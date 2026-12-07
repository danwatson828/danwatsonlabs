import type { Metadata } from "next";
import { PlayersBrowser } from "@/components/players-browser";
import { LEAGUE_PLAYERS, TEAMS } from "@/lib/league";
import {
  AGE_CURVE,
  BACKTEST,
  BACKTEST_NO_AGE,
  seasonLabel,
  STATS_SOURCE,
  TARGET_SEASON,
} from "@/lib/players";

export const metadata: Metadata = { title: "Players · Front Office" };

const one = (n: number) => n.toFixed(1);

export default function PlayersPage() {
  const gain = 1 - BACKTEST.modelMae / BACKTEST.baselineMae;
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
            Proj: Game Score per game (John Hollinger) next season. Per-minute production over three
            seasons weighted 3-2-1, plus 500 league-average minutes so small samples don&apos;t run
            wild, times last season&apos;s minutes per game, then one year of aging (
            {one(AGE_CURVE.at(21))} per 36 at 21, {one(AGE_CURVE.at(33))} at 33; {AGE_CURVE.n}{" "}
            pairs). Without aging the backtest missed by {BACKTEST_NO_AGE.modelMae.toFixed(2)}.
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
