import type { Metadata } from "next";
import { PlayerList } from "@/components/player-list";
import {
  AGE_CURVE,
  BACKTEST,
  BACKTEST_NO_AGE,
  PLAYER_ROWS,
  seasonLabel,
  STATS_SOURCE,
  TARGET_SEASON,
} from "@/lib/players";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Players · NBA Front Office Hub" };

const one = (n: number) => n.toFixed(1);

export default function PlayersPage() {
  const gain = 1 - BACKTEST.modelMae / BACKTEST.baselineMae;
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title={<>Who will play well in {seasonLabel(TARGET_SEASON)}?</>}
        lead={
          <>
            Every player with NBA minutes in the last three seasons, ranked by projected Game Score
            per game. The top 30 project at {one(PLAYER_ROWS[29]!.gameScore)} or more; number 150,
            about the last starter if every team starts five, at {one(PLAYER_ROWS[149]!.gameScore)}.
          </>
        }
        note={
          <>
            Real data: {STATS_SOURCE.name}, regular seasons {STATS_SOURCE.seasons.join(", ")},
            through {STATS_SOURCE.asOf}. Teams are as of the database&apos;s last roster update.
            Salaries aren&apos;t in this data yet.
          </>
        }
      />

      <section className="flex max-w-2xl flex-col gap-2 rounded-lg border bg-accent-soft p-4">
        <h2 className="font-semibold text-ink">How good is the projection?</h2>
        <p className="text-blurb">
          Projecting {seasonLabel(BACKTEST.season)} from the seasons before it, it missed by{" "}
          {BACKTEST.modelMae.toFixed(2)} Game Score per game on average, across {BACKTEST.n} players
          with 500+ minutes. Just repeating last season missed by {BACKTEST.baselineMae.toFixed(2)}.
          That is {Math.round(gain * 100)}% better: a small edge, not a crystal ball. Without the
          age adjustment it missed by {BACKTEST_NO_AGE.modelMae.toFixed(2)}. The
          &ldquo;likely&rdquo; range covers 8 in 10 of those misses.
        </p>
      </section>

      <PlayerList rows={PLAYER_ROWS} />

      <details className="max-w-2xl text-footer text-muted-foreground">
        <summary className="cursor-pointer text-link">How it works</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>
            Per-minute production from the last three seasons, weighted 3-2-1 toward the most
            recent, with 500 minutes of league-average play added so small samples don&apos;t run
            wild.
          </li>
          <li>Minutes per game and games are projected from the same seasons, separately.</li>
          <li>
            Game Score (John Hollinger) adds points, shooting efficiency, rebounds, assists, steals
            and blocks, and subtracts misses, fouls and turnovers.
          </li>
          <li>
            Then one year of aging: young players get a bump, older ones a cut. The curve comes from
            this data, each player&apos;s change from one season to the next by age ({AGE_CURVE.n}{" "}
            pairs): about {AGE_CURVE.at(21) >= 0 ? "+" : ""}
            {one(AGE_CURVE.at(21))} Game Score per 36 minutes at 21, about {one(AGE_CURVE.at(33))}{" "}
            at 33. Players who left the league aren&apos;t in it, so it&apos;s likely kind to older
            players. Birth dates come from the contracts data, matched by name.
          </li>
          <li>Rookies have no projection.</li>
        </ul>
      </details>
    </div>
  );
}
