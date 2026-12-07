import type { Metadata } from "next";
import Link from "next/link";
import { TeamMark } from "@/components/team-mark";
import { Tip } from "@/components/tip";
import { m1, Panel, Stat } from "@/components/ui";
import { ValueCurve } from "@/components/value-curve";
import {
  board,
  CURVE,
  DRAFT_YEAR,
  draftSim,
  HISTORY_DRAFTS,
  LOTTERY,
  PERSISTENCE,
  PICKS,
  PICKS_SOURCE,
  portfolio,
  YEARS,
} from "@/lib/draft";
import { TEAMS } from "@/lib/league";
import { describeTerms } from "@/lib/pick-terms";

export const metadata: Metadata = { title: "Draft · Front Office" };

const pct = (p: number) => (p >= 0.995 ? "100%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
const nameOf = (code: string) => TEAMS.find((t) => t.code === code)?.name ?? code;
const SLOTS = [1, 2, 3, 5, 8, 10, 14, 20, 25, 30, 31, 40, 50, 60];

/** The league's draft: this year's projected order, what each slot is worth, who holds the most. */
export default function DraftPage() {
  const rows = board();
  const caps = portfolio();
  const sim = draftSim();
  const values = CURVE.map((c) => c.surplus);
  const owedNow = rows.filter(
    (r) => (r.outlook.holders.find((h) => h.team === r.pick.original)?.p ?? 0) < 0.5,
  );
  const top = rows[0]!;
  const mostCap = caps[0]!;
  const tangled = PICKS.filter((p) => p.terms.type === "complex").length;
  const swaps = PICKS.filter((p) => p.terms.type === "swap").length;
  const protectedPicks = PICKS.filter((p) => p.terms.type === "split").length;

  const lead =
    `${nameOf(top.pick.original)} project to pick first in ${DRAFT_YEAR} on average, with a ${pct(top.outlook.slots[0]!)} chance at No. 1. ` +
    `${owedNow.length} of this year's 30 firsts will probably be made by someone other than the team whose record sets them. ` +
    `${nameOf(mostCap.code)} hold the most draft capital through ${YEARS.at(-1)} (${m1(mostCap.value)}). ` +
    `A No. 1 pick is worth about ${m1(values[0]!)} over four seasons, No. 14 about ${m1(values[13]!)}, No. 30 about ${m1(values[29]!)}.`;

  return (
    <div className="flex flex-col gap-4 p-3 md:p-4">
      <section className="panel flex flex-col gap-3 p-3 md:p-4">
        <p className="label">
          Draft · {DRAFT_YEAR} and every pick through {YEARS.at(-1)}
        </p>
        <h1 className="text-title font-semibold tracking-tight text-ink">
          Who picks where, and what it&apos;s worth
        </h1>
        <p className="max-w-3xl text-lead text-body">{lead}</p>
        <div className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-4">
          <Stat
            label="Picks tracked"
            value={PICKS.length}
            sub={`${YEARS[0]}-${YEARS.at(-1)}, both rounds`}
          />
          <Stat
            label={<Tip term="protected">Protected</Tip>}
            value={protectedPicks}
            sub="convey only in a range"
          />
          <Stat
            label={<Tip term="swap">Swaps</Tip>}
            value={swaps}
            sub="rights to the better pick"
          />
          <Stat label="Tangled" value={tangled} sub="valued with a best guess" />
        </div>
      </section>

      <Panel
        title={`${DRAFT_YEAR} first round, projected`}
        action={
          <span className="text-footer text-muted-foreground">
            {sim.runs.toLocaleString()} simulated seasons + lotteries
          </span>
        }
      >
        <ol className="divide-y">
          {rows.map((r, i) => {
            const o = r.outlook;
            const top4 = o.slots.slice(0, 4).reduce((a, b) => a + b, 0);
            const holders = o.holders.filter((h) => h.p >= 0.01).sort((a, b) => b.p - a.p);
            return (
              <li
                key={r.pick.original}
                className="grid grid-cols-[2rem_1fr_auto] items-baseline gap-x-2 px-3 py-2"
              >
                <span className="text-right font-semibold tabular-nums text-muted-foreground">
                  {i + 1}
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <TeamMark code={r.pick.original} />
                  {holders.map((h) =>
                    h.team === r.pick.original && holders.length === 1 ? null : (
                      <Link
                        key={h.team}
                        href={`/team/${h.team}/draft`}
                        className={`chip ${h.team === r.pick.original ? "border-border text-muted-foreground" : "border-accent/40 bg-accent-soft text-accent"}`}
                      >
                        {h.team === r.pick.original ? "keeps" : `→ ${h.team}`} {pct(h.p)}
                      </Link>
                    ),
                  )}
                </span>
                <span className="text-right font-semibold tabular-nums text-ink">
                  {m1(o.value)}
                </span>
                <span className="col-start-2 col-end-4 text-footer text-muted-foreground">
                  <span className="tabular-nums">
                    Likely No. {Math.round(o.expectedSlot)} · top 4 {pct(top4)} · No. 1{" "}
                    {pct(o.slots[0]!)}
                  </span>
                  {r.pick.terms.type !== "own" && (
                    <>
                      {" · "}
                      <Tip tip={`Source: ${r.pick.text}`}>{describeTerms(r.pick)}</Tip>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Panel
          title={<Tip term="pickValue">What a pick is worth</Tip>}
          action={
            <span className="text-footer text-muted-foreground">
              {HISTORY_DRAFTS[0]}-{HISTORY_DRAFTS[1]} drafts, today&apos;s prices
            </span>
          }
          bodyClass="flex flex-col gap-3 p-3"
        >
          <p className="text-link text-muted-foreground">
            Four seasons of what players taken at each slot produced, priced at today&apos;s market,
            minus their salary. Value falls fast through the lottery and flattens by the 20s. Early
            seconds can rival late firsts: they pay the minimum and aren&apos;t guaranteed.
          </p>
          <ValueCurve values={values} label="Four-season surplus by draft slot, 1 to 60" />
          <div className="overflow-x-auto">
            <table className="w-full text-link">
              <thead>
                <tr className="border-b text-left text-footer text-muted-foreground">
                  <th className="py-1 pr-2 font-medium">Slot</th>
                  <th className="py-1 pr-2 text-right font-medium">
                    <Tip term="pickValue">Value</Tip>
                  </th>
                  <th className="hidden py-1 pr-2 text-right font-medium sm:table-cell">
                    Before salary
                  </th>
                  <th className="py-1 pr-2 text-right font-medium">
                    <Tip term="starterOdds">Starter</Tip>
                  </th>
                  <th className="hidden py-1 pr-2 text-right font-medium sm:table-cell">
                    Rotation
                  </th>
                  <th className="py-1 text-right font-medium">
                    <Tip term="bust">Bust</Tip>
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {SLOTS.map((s) => {
                  const c = CURVE[s - 1]!;
                  return (
                    <tr
                      key={s}
                      className={`border-b last:border-0 ${s === 31 ? "border-t-2" : ""}`}
                    >
                      <td className="py-1 pr-2 font-semibold text-ink">No. {s}</td>
                      <td className="py-1 pr-2 text-right text-ink">{m1(c.surplus)}</td>
                      <td className="hidden py-1 pr-2 text-right text-muted-foreground sm:table-cell">
                        {m1(c.worth)}
                      </td>
                      <td className="py-1 pr-2 text-right">{pct(c.starter)}</td>
                      <td className="hidden py-1 pr-2 text-right sm:table-cell">
                        {pct(c.rotation)}
                      </td>
                      <td className="py-1 text-right">{pct(c.bust)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title={<Tip term="draftCapital">Draft capital</Tip>}
          action={<span className="text-footer text-muted-foreground">through {YEARS.at(-1)}</span>}
        >
          <ol className="divide-y">
            {caps.map((c, i) => (
              <li
                key={c.code}
                className="grid grid-cols-[1.5rem_4.5rem_1fr_auto] items-center gap-2 px-3 py-1.5 text-link"
              >
                <span className="text-right tabular-nums text-muted-foreground">{i + 1}</span>
                <Link href={`/team/${c.code}/draft`} className="hover:underline">
                  <TeamMark code={c.code} link={false} />
                </Link>
                <span className="h-2 overflow-hidden rounded-sm bg-slot" aria-hidden>
                  <span
                    className="block h-full rounded-sm bg-series-1"
                    style={{ width: `${Math.max(2, (c.value / mostCap.value) * 100)}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">
                  <span className="font-semibold text-ink">{m1(c.value)}</span>
                  <span className="ml-1.5 text-footer text-muted-foreground">
                    {c.firsts.toFixed(1)} firsts
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title={<Tip term="lottery">Lottery odds</Tip>}
          action={<span className="text-footer text-muted-foreground">since 2019</span>}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-link tabular-nums">
              <thead>
                <tr className="border-b text-left text-footer text-muted-foreground">
                  <th className="px-3 py-1 font-medium">Record</th>
                  <th className="px-2 py-1 text-right font-medium">No. 1</th>
                  <th className="px-2 py-1 text-right font-medium">Top 4</th>
                  <th className="px-2 py-1 text-right font-medium">Average</th>
                  <th className="px-3 py-1 text-right font-medium">Lowest</th>
                </tr>
              </thead>
              <tbody>
                {LOTTERY.map((row, i) => {
                  const avg = row.reduce((s, p, j) => s + p * (j + 1), 0);
                  const lowest = row.findLastIndex((p) => p > 1e-9) + 1;
                  return (
                    <tr key={i} className="border-b last:border-0">
                      <td className="px-3 py-1 text-ink">
                        {i === 0
                          ? "Worst"
                          : `${i + 1}${["th", "st", "nd", "rd"][i + 1] ?? "th"} worst`}
                      </td>
                      <td className="px-2 py-1 text-right">{(row[0]! * 100).toFixed(1)}%</td>
                      <td className="px-2 py-1 text-right">
                        {(row.slice(0, 4).reduce((a, b) => a + b, 0) * 100).toFixed(1)}%
                      </td>
                      <td className="px-2 py-1 text-right">{avg.toFixed(1)}</td>
                      <td className="px-3 py-1 text-right">No. {lowest}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="How later drafts are projected" bodyClass="flex flex-col gap-3 p-3">
          <p className="text-link text-muted-foreground">
            This season comes from the forecast. Later seasons start from it and drift back toward
            .500 as teams have since 2013: the share of a team&apos;s distance from .500 still there
            after each year, and how far records scatter around that.
          </p>
          <table className="w-full text-link tabular-nums">
            <thead>
              <tr className="border-b text-left text-footer text-muted-foreground">
                <th className="py-1 pr-2 font-medium">Years later</th>
                <th className="py-1 pr-2 text-right font-medium">Still there</th>
                <th className="py-1 pr-2 text-right font-medium">Scatter (wins)</th>
                <th className="py-1 text-right font-medium">Seasons</th>
              </tr>
            </thead>
            <tbody>
              {PERSISTENCE.map((p) => (
                <tr key={p.lag} className="border-b last:border-0">
                  <td className="py-1 pr-2 text-ink">{p.lag}</td>
                  <td className="py-1 pr-2 text-right">{pct(Math.max(0, p.rho))}</td>
                  <td className="py-1 pr-2 text-right">±{(p.sd * 82).toFixed(1)}</td>
                  <td className="py-1 text-right text-muted-foreground">{p.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-footer text-muted-foreground">
            So a 60-win team&apos;s pick three years out is close to a coin flip on the middle of
            the draft. That&apos;s why far-off firsts from good teams still carry value.
          </p>
        </Panel>
      </div>

      <p className="text-footer text-muted-foreground">
        Picks and terms:{" "}
        <a href={PICKS_SOURCE.url} className="underline">
          {PICKS_SOURCE.name}
        </a>
        , as of {PICKS_SOURCE.asOf}. Value: every draft {HISTORY_DRAFTS[0]}-{HISTORY_DRAFTS[1]},
        four seasons each, priced with today&apos;s market value per Game Score, smoothed across
        slots. Rules: the lottery, draft order, <Tip term="stepien">Stepien rule</Tip> and{" "}
        <Tip term="frozen">frozen picks</Tip> come from the rules engine, each tested against its
        source.{" "}
        <Link href="/glossary#draft" className="underline">
          Draft terms
        </Link>
        .
      </p>
    </div>
  );
}
