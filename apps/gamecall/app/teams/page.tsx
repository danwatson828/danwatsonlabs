import type { Metadata } from "next";
import Link from "next/link";
import { team as teamIn } from "@dwl/gamecall-engine";
import { Tabs } from "@/components/coaches/tabs";
import { TeamList, type Row } from "@/components/teams/list";
import { league } from "@/lib/league";
import { preview } from "@/lib/preview";
import { trends } from "@/lib/trend-files";
import type { TeamRecord } from "@/lib/trends";

export const metadata: Metadata = preview(
  "Teams",
  "NFL teams since 1999, graded on fourth downs and on going for two, season by season.",
);

/** Only what the list shows, so the page stays small. */
const row = (g: TeamRecord) => ({
  score: g.score,
  low: g.low,
  high: g.high,
  rank_low: g.rank_low,
  rank_high: g.rank_high,
  clear: g.clear,
  clear_right: g.clear_right,
  wins: g.wins,
  losses: g.losses,
  draws: g.draws,
});

export default function Page() {
  const data = trends();
  const rows: Row[] = data.teams.flatMap((t) => {
    const name = teamIn(league, { code: t.team, year: league.season }).name;
    return [
      { ...row(t.all), team: t.team, name, season: "all" as const, coaches: [] },
      ...t.seasons.map((s) => ({
        ...row(s),
        team: t.team,
        name,
        season: s.season,
        coaches: s.coaches.map((c) => c.coach),
      })),
    ];
  });
  const beat = data.teams.filter((t) => t.all.low > 0).length;
  const short = data.teams.filter((t) => t.all.high < 0).length;
  const { decisions } = data.repeats;
  return (
    <>
      <Tabs on="/teams" />
      <h1 className="mt-4 font-display text-verdict font-bold text-balance text-ink">
        Which teams make the best calls?
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-pretty">
        Since 1999, {beat} teams clearly beat the league&apos;s usual choices, {short} clearly fell
        short, and the other {data.teams.length - beat - short} can&apos;t be told apart from
        average. 100 points is one win.
      </p>
      <TeamList rows={rows} ranks={data.ranks} />
      <p className="mt-6 max-w-2xl text-sm text-muted-foreground">
        Covers fourth downs, extra points and two-point choices from 1999 to {data.through}, scored
        against what the league usually did in the same spot that season. Overtime until the next
        score wins and most of the last 2:15 of one-score games are left out, because the model is
        weakest there.{" "}
        {data.ranks
          ? "One season says a little about the next, so there are ranks, shown as the span each team could plausibly hold. In a single season most spans are wide."
          : "Scores didn't repeat well enough from one season to the next to put teams in order, so there are no ranks."}{" "}
        Teams go by today&apos;s names, so LV is also Oakland.
      </p>
      <details className="mt-10 max-w-2xl border-t pt-5">
        <summary className="font-display text-section font-semibold text-ink">
          How the grades work
        </summary>
        <div className="mt-4 space-y-3">
          <p>
            <strong className="font-semibold text-ink">Same rules as coaches.</strong> A team&apos;s
            season is its coaches&apos; calls added up.{" "}
            <Link href="/coaches" className="underline underline-offset-4 hover:text-ink">
              The coaches page
            </Link>{" "}
            explains the score. 100 points is one win.
          </p>
          <p>
            <strong className="font-semibold text-ink">Every season averages zero.</strong> So a
            score can&apos;t show the whole league getting better.{" "}
            <Link href="/league" className="underline underline-offset-4 hover:text-ink">
              The league page
            </Link>{" "}
            does.
          </p>
          <p>
            <strong className="font-semibold text-ink">Does it repeat?</strong> A little. The
            correlation from one season to the next is {decisions.correlation.toFixed(2)} (90% range{" "}
            {decisions.low.toFixed(2)} to {decisions.high.toFixed(2)}). It&apos;s{" "}
            {data.repeats.same_coach.correlation.toFixed(2)} when the coach stays and{" "}
            {data.repeats.new_coach.correlation.toFixed(2)} when a new one arrives.
          </p>
          <p>
            <strong className="font-semibold text-ink">Luck</strong> is on each team&apos;s page. It
            never counts toward the score or the rank.
          </p>
        </div>
      </details>
    </>
  );
}
