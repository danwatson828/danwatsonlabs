import { ratesName } from "@/lib/tax-history";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DaysTo } from "@/components/countdown";
import { KeyDates } from "@/components/key-dates";
import { SeasonClock } from "@/components/season-clock";
import { TimingTable } from "@/components/timing-table";
import { m1, Panel } from "@/components/ui";
import { briefingOf, pct } from "@/lib/briefing";
import { nextCall } from "@/lib/contract-calls";
import { rosterOf } from "@/lib/rosters";
import { PER_GS } from "@/lib/season";
import { DATES, dateOf, PHASE, strategyOf, timingOf, TODAY } from "@/lib/timing";

export async function generateMetadata({
  params,
}: PageProps<"/team/[code]/calendar">): Promise<Metadata> {
  const b = briefingOf((await params).code);
  return { title: b ? `${b.name} calendar · Front Office` : "Team not found" };
}

const names = (xs: { name: string; amount: number }[]) =>
  xs.map((x) => `${x.name} (${m1(x.amount)})`).join(", ");

/** The season's clock for one team: what each date changes, what it means here, and timing. */
export default async function CalendarTab({ params }: PageProps<"/team/[code]/calendar">) {
  const { code } = await params;
  const b = briefingOf(code);
  if (!b) notFound();
  const t = timingOf(code);
  const s = strategyOf(code);
  const v = b.view;
  const f = b.forecast;
  const roster = rosterOf(code);
  const open = roster ? Math.max(0, 15 - roster.standardCount) : 0;
  const calls = v.cards.flatMap((c) => {
    const call = nextCall(c);
    return call ? [{ name: c.name, amount: call.amount, kind: call.kind }] : [];
  });
  const ng = calls.filter((c) => c.kind === "guarantee");
  const expiring = calls.filter((c) => c.kind === "fa");
  const now = v.outlook[0]!;
  const tax = v.lines.find((l) => l.line === "tax")!;
  const second = v.lines.find((l) => l.line === "secondApron");
  const dl = t.rows.at(-1)!;
  const first = t.rows[0]!;
  const spots =
    open > 0
      ? `${open} open standard roster spot${open > 1 ? "s" : ""}`
      : "A full roster (15 standard contracts)";

  const notes: Record<string, React.ReactNode> = {
    dec15: `Trade talks widen: players signed this summer, here and around the league, become available. On this forecast the ${b.short} are ${f.playoff >= 0.5 ? "buyers" : "deciding between buying and selling"}: ${pct(f.playoff)} for a top-6 seed.`,
    tenday:
      open > 0
        ? `${spots}: room for 10-day signings without a cut.`
        : `${spots}: a 10-day signing means waiving someone first.`,
    guarantee: ng.length
      ? `Decide on ${names(ng)}: ${m1(ng.reduce((a, x) => a + x.amount, 0))} becomes guaranteed if kept.`
      : "No non-guaranteed contracts this season: nothing to decide.",
    deadline: (
      <>
        Getting a point a game better now is worth {first.wins.toFixed(1)} wins. Wait for the
        deadline and it&apos;s {dl.wins.toFixed(1)}.{" "}
        {expiring.length
          ? `Expiring contracts to match salary with: ${names(expiring)}.`
          : "No expiring contracts to match salary with."}
      </>
    ),
    waiver:
      open > 0
        ? `${spots}: room to add a bought-out veteran before Mar 1 without a cut.`
        : `${spots}: adding a bought-out veteran means waiving someone.`,
    end:
      now.tax > 0
        ? `Tax bill if the season ended today: ${m1(now.tax)} at ${ratesName(now.repeater)} on ${m1(now.teamSalary)}.${second && second.over > 0 ? " Over the second apron: the first-round pick seven drafts out would be frozen." : ""} To cut it, move salary by the deadline.`
        : `${m1(Math.max(0, tax.amount - now.teamSalary))} under the tax: no bill on today's payroll.`,
    playin: `Play-in odds: ${pct(f.playIn)}.`,
    playoffs: `Top-6 odds: ${pct(f.playoff)}; at least the play-in: ${pct(f.playoff + f.playIn)}.`,
  };

  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <section className="panel flex flex-col gap-1.5 p-3 md:p-4">
        <p className="label">Calendar · {PHASE.label}</p>
        <h2 className="text-lead font-semibold text-ink">
          Trade deadline:{" "}
          <span className="tabular-nums">
            <DaysTo date={dateOf("deadline").date} fallback={TODAY} />
          </span>{" "}
          <span className="font-normal text-muted-foreground">(Feb 11)</span>
        </h2>
        {s.window && <p className="text-link text-ink">{s.window}</p>}
        <p className="text-link text-body">{s.play}</p>
      </section>

      <Panel title="When a move pays off" bodyClass="flex flex-col gap-2 pt-2">
        <div className="px-3">
          <SeasonClock dates={DATES} today={TODAY} />
        </div>
        <TimingTable t={t} perGs={PER_GS} />
      </Panel>

      <KeyDates dates={DATES} today={TODAY} notes={notes} title={`Key dates for the ${b.short}`} />
    </div>
  );
}
