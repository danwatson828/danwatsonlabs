import Link from "next/link";
import type { ForecastTeam, rotationShift } from "@dwl/player-model/season";
import { RangeBar } from "@/components/forecast";
import { TeamLogo } from "@/components/team-mark";
import { Th, Tip } from "@/components/tip";

/**
 * Change in wins for a deal: each team's strength change from its top-8 projections
 * and the rest of the season played with and without it on the same draws. Renders numbers the
 * builder computed with player-model; computes nothing itself.
 */

export interface SideImpact {
  code: string;
  shift: ReturnType<typeof rotationShift>;
  before: ForecastTeam;
  after: ForecastTeam;
  /** The same deal made at the deadline: it helps only the games after. */
  atDeadline: ForecastTeam;
}

const pct = (x: number) => (x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
const pts = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;
/** Under half a win over the rest of the season is inside what a deal's noise can do. */
const EVEN = 0.5;

const VERDICT = {
  better: { label: "More wins", tone: "border-accent/40 bg-accent-soft text-accent" },
  even: { label: "About even", tone: "border-border bg-slot text-ink" },
  worse: { label: "Fewer wins", tone: "border-low/40 bg-low-soft text-low" },
};

export function TradeImpact({
  sides,
  runs,
  perGs,
  full,
  closed,
}: {
  sides: SideImpact[];
  runs: number;
  perGs: number;
  /** The same over a full season. */
  full: number;
  /** Past the trade deadline, when there's no later date to compare. */
  closed: boolean;
}) {
  const me = sides[0]!;
  const dw = me.after.mean - me.before.mean;
  const v = VERDICT[Math.abs(dw) < EVEN ? "even" : dw > 0 ? "better" : "worse"];
  const left = me.before.remaining;
  const late = me.atDeadline.mean - me.before.mean;

  return (
    <section className="panel" aria-label="Change in wins">
      <h2 className="panel-head">
        <span>Change in wins</span>
        <span className="normal-case tracking-normal text-muted-foreground">
          this season, from today
        </span>
      </h2>
      <div className="flex flex-col gap-1 border-b px-3 py-2.5" role="status">
        <p className="flex flex-wrap items-center gap-2 text-link">
          <span className={`chip ${v.tone}`}>{v.label}</span>
          <span className="font-semibold text-ink">
            {pts(dw)} wins over the last {left} games. Top-6 odds {pct(me.before.playoff)} →{" "}
            {pct(me.after.playoff)}
          </span>
        </p>
        <p className="text-footer text-muted-foreground">
          {me.shift.changed === 0
            ? "Nobody in your best eight changes, so your forecast barely moves."
            : `With everyone healthy, the chance ${me.code} is better for it is ${pct(me.shift.pBetter)}. Player projections can miss.`}
        </p>
        {me.shift.changed > 0 && !closed && (
          <p className="text-footer text-ink">
            <Tip term="pointValue">Timing</Tip>: make the same deal at the Feb 11 deadline and
            it&apos;s worth {pts(late)} wins (top-6 odds {pct(me.atDeadline.playoff)}).{" "}
            {Math.abs(late) <= Math.abs(dw)
              ? "It counts for fewer games."
              : "That's a bigger change than doing it now, because someone in the deal is hurt right now."}
          </p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="dt">
          <thead>
            <tr>
              <Th tip="The two teams in the deal; yours first.">Team</Th>
              <Th num tip={`${"Top 8 current Game Score, summed: before → after the deal."}`}>
                Top 8
              </Th>
              <Th
                num
                tip="Change in points per game against an average team, from the change in the top 8. ± is how far player projections can miss."
              >
                Strength
              </Th>
              <Th
                className="w-1/3"
                tip="Final wins without the deal (faded) and with it (solid). Darker bar: likely range (middle half); lighter: 8 in 10; tick: median."
              >
                Final wins, before → after
              </Th>
              <Th num term="top6">
                Top 6
              </Th>
              <Th num term="stronger">
                Stronger
              </Th>
            </tr>
          </thead>
          <tbody>
            {sides.map((s) => {
              const d = s.after.mean - s.before.mean;
              return (
                <tr key={s.code}>
                  <td>
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <TeamLogo code={s.code} />
                      {s.code}
                    </span>
                  </td>
                  <td className="num whitespace-nowrap">
                    {s.shift.gsBefore.toFixed(0)} → {s.shift.gsAfter.toFixed(0)}
                  </td>
                  <td
                    className={`num whitespace-nowrap ${s.shift.mean >= 0.05 ? "text-accent" : s.shift.mean <= -0.05 ? "text-low" : ""}`}
                  >
                    {pts(s.shift.mean)}
                    {s.shift.sd > 0 && (
                      <span className="text-muted-foreground"> ±{s.shift.sd.toFixed(1)}</span>
                    )}
                  </td>
                  <td>
                    <span className="flex flex-col gap-0.5">
                      <span className="flex items-center gap-2 opacity-50">
                        <RangeBar t={s.before} />
                        <span className="w-6 text-right tabular-nums">{s.before.p50}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <RangeBar t={s.after} />
                        <span className="w-6 text-right font-semibold tabular-nums">
                          {s.after.p50}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="num whitespace-nowrap">
                    {pct(s.before.playoff)} → <strong>{pct(s.after.playoff)}</strong>
                  </td>
                  <td className={`num ${d >= EVEN ? "text-accent" : d <= -EVEN ? "text-low" : ""}`}>
                    {pct(s.shift.pBetter)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t px-3 py-1.5 text-footer text-muted-foreground">
        We play the rest of the season {runs.toLocaleString()} times with the deal and{" "}
        {runs.toLocaleString()} without it, with the same luck in both, so the gap is the deal. Each
        extra point of Game Score in the best eight is worth {perGs.toFixed(2)} points a game
        {perGs < full
          ? ` for the rest of this season, ${Math.round((100 * perGs) / full)}% of its full-season value: that's what teams have got from past midseason moves.`
          : "."}{" "}
        Injured players miss games for whichever team they&apos;re on. Roster fit isn&apos;t counted
        here; it&apos;s in the tables below.{" "}
        <Link href="/lab#forecast" className="underline">
          Method
        </Link>
      </p>
    </section>
  );
}
