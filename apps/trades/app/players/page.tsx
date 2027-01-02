import { readable } from "@dwl/cba-rules";
import { PROJECTION_GAMES } from "@dwl/player-model/fit";
import type { Metadata } from "next";
import { PlayersBrowser } from "@/components/players-browser";
import { trust } from "@/lib/home";
import { EVERYONE, TEAMS } from "@/lib/league";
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
  const t = trust();
  const gain = 1 - t.playerMiss! / t.playerRepeatMiss!;
  const won = PROJECTION_BY_SEASON.filter((r) => r.ridge < r.v0).length;
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-title font-semibold tracking-tight text-ink">
          Players, {seasonLabel(TARGET_SEASON)}
        </h1>
        <p className="text-footer text-muted-foreground">
          On {t.playerSeasons} past seasons it hadn&apos;t seen, the preseason projection was{" "}
          {Math.round(gain * 100)}% closer than just repeating last year ({t.playerMiss!.toFixed(2)}{" "}
          Game Score off, against {t.playerRepeatMiss!.toFixed(2)}).
        </p>
      </div>
      <PlayersBrowser players={EVERYONE} teams={TEAMS.map((t) => t.code).sort()} />
      <details className="max-w-3xl text-footer text-muted-foreground">
        <summary className="cursor-pointer text-link">How the numbers work</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>
            Current GS: his projection updated by this season&apos;s games. The projection counts as{" "}
            {PROJECTION_GAMES} games. Worth and contract value use it.
          </li>
          <li>
            Proj GS: the Game Score per game we expect this season. It&apos;s a ridge regression on
            every season since {seasonLabel(PROJECTION_BY_SEASON[0]!.season - 2)}, using his last
            three seasons (recent ones count more), minutes, playing style, years in the league and
            draft slot. On seasons it hadn&apos;t seen, it beat our older, simpler projection in{" "}
            {won} of {PROJECTION_BY_SEASON.length} ({seasonLabel(BACKTEST.season)}:{" "}
            {BACKTEST.modelMae.toFixed(2)} vs {BACKTEST_V0.modelMae.toFixed(2)} GS miss).
          </li>
          <li>
            If he missed all of last season, we use the simpler one: his last three seasons weighted
            3-2-1, then a year of aging ({one(AGE_CURVE.at(21))} per 36 minutes at 21,{" "}
            {one(AGE_CURVE.at(33))} at 33). Everyone&apos;s points, rebounds and assists come from
            that one too.
          </li>
          <li>
            Worth: what teams are paying this season for that level of play. Contract value: what
            he&apos;s worth minus what he&apos;s paid, over the whole contract.
          </li>
          <li>
            Trade window: when his contract would look best to another team. &ldquo;Paid over
            value&rdquo; means he&apos;s paid at least what his play is worth every season. Worth
            tops out at the league&apos;s max salary, so the very best players can land there too.
          </li>
          <li>
            Stats: {STATS_SOURCE.name}, {STATS_SOURCE.seasons[0]} to {STATS_SOURCE.seasons.at(-1)},
            through {readable(STATS_SOURCE.asOf)}. Rookies have no projection: they (*) start at
            what their draft slot usually returns, and their games update it.
          </li>
        </ul>
      </details>
    </div>
  );
}
