import type { Metadata } from "next";
import { DaysTo } from "@/components/countdown";
import { KeyDates } from "@/components/key-dates";
import { SeasonClock } from "@/components/season-clock";
import { Panel } from "@/components/ui";
import { leagueBriefing } from "@/lib/briefing";
import { nextCall } from "@/lib/contract-calls";
import { LEAGUE_PLAYERS, TEAMS } from "@/lib/league";
import { LEAGUE_YEARS } from "@/lib/player-value";
import { rosterOf } from "@/lib/rosters";
import { certaintyAt, DATES, dateOf, gamesBy, PHASE, TODAY } from "@/lib/timing";

export const metadata: Metadata = { title: "Key dates · Front Office" };

/** The league calendar: what each date changes, how many teams it touches, how sure the forecast is by then. */
export default function CalendarPage() {
  const y = LEAGUE_YEARS[0]!;
  const L = leagueBriefing();
  const ng = LEAGUE_PLAYERS.flatMap((c) => {
    const call = nextCall(c);
    return call?.kind === "guarantee" ? [{ team: c.team, amount: call.amount }] : [];
  });
  const ngTeams = new Set(ng.map((x) => x.team)).size;
  const open = TEAMS.filter((t) => (rosterOf(t.code)?.standardCount ?? 15) < 15).length;
  const overTax = TEAMS.filter((t) => t.payroll > y.taxLevel).length;
  const over2 = TEAMS.filter((t) => t.payroll > y.secondApron).length;
  const deadlineGames = gamesBy(dateOf("deadline").date);
  const atDeadline = certaintyAt(deadlineGames);
  const now = certaintyAt(gamesBy(TODAY));

  const notes: Record<string, React.ReactNode> = {
    guarantee: `${ng.length} non-guaranteed contracts on ${ngTeams} teams, $${(ng.reduce((a, x) => a + x.amount, 0) / 1e6).toFixed(1)}M in all.`,
    deadline: `${L.bubble.length} teams on the bubble (20–80% for a top-6 seed). By the deadline about ${Math.round(deadlineGames)} games are played and the forecast misses by about ±${atDeadline.miss.toFixed(1)} wins, down from ±${now.miss.toFixed(1)} today.`,
    waiver: `${open} teams have an open standard roster spot today.`,
    end: `${overTax} teams are over the tax on today's payrolls; ${over2} over the second apron.`,
  };

  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <section className="panel flex flex-col gap-1.5 p-3 md:p-4">
        <p className="label">Key dates · 2026-27 · {PHASE.label}</p>
        <h1 className="text-title font-semibold tracking-tight text-ink">
          Trade deadline:{" "}
          <span className="tabular-nums">
            <DaysTo date={dateOf("deadline").date} fallback={TODAY} />
          </span>
        </h1>
        <p className="text-link text-body">
          The dates that change what a team can do, from the league calendar and the CBA. Open a
          team&apos;s Calendar tab for what each date means for it and when a move pays off most.
        </p>
      </section>
      <Panel title="The season" bodyClass="px-3 py-2">
        <SeasonClock dates={DATES} today={TODAY} />
      </Panel>
      <KeyDates dates={DATES} today={TODAY} notes={notes} />
      <p className="text-footer text-muted-foreground">
        Dates: NBA.com key dates, updated Dec 7, 2026. The 2027 draft and the start of free agency
        aren&apos;t published yet. Rules: 2023 CBA, as cited on each date.
      </p>
    </div>
  );
}
