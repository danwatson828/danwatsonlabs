import Link from "next/link";
import type { ForecastTeam, rotationShift } from "@dwl/player-model/season";
import { RangeBar } from "@/components/forecast";
import { TeamLogo } from "@/components/team-mark";

/**
 * "Does this make us better?" for a deal: each team's strength change from its top-8 projections
 * and the rest of the season played with and without it on the same draws. Renders numbers the
 * builder computed with player-model; computes nothing itself.
 */

export interface SideImpact {
  code: string;
  shift: ReturnType<typeof rotationShift>;
  before: ForecastTeam;
  after: ForecastTeam;
}

const pct = (x: number) => (x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
const pts = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;
/** Under half a win over the rest of the season is inside what a deal's noise can do. */
const EVEN = 0.5;

const VERDICT = {
  better: { label: "Better", tone: "border-accent/40 bg-accent-soft text-accent" },
  even: { label: "About even", tone: "border-border bg-slot text-ink" },
  worse: { label: "Worse", tone: "border-low/40 bg-low-soft text-low" },
};

export function TradeImpact({
  sides,
  runs,
  perGs,
}: {
  sides: SideImpact[];
  runs: number;
  perGs: number;
}) {
  const me = sides[0]!;
  const dw = me.after.mean - me.before.mean;
  const v = VERDICT[Math.abs(dw) < EVEN ? "even" : dw > 0 ? "better" : "worse"];
  const left = me.before.remaining;

  return (
    <section className="panel" aria-label="Does it make you better?">
      <h2 className="panel-head">
        <span>Does it make you better?</span>
        <span className="normal-case tracking-normal text-muted-foreground">
          this season, from today
        </span>
      </h2>
      <div className="flex flex-col gap-1 border-b px-3 py-2.5" role="status">
        <p className="flex flex-wrap items-center gap-2 text-link">
          <span className={`chip ${v.tone}`}>{v.label}</span>
          <span className="font-semibold text-ink">
            {pts(dw)} wins over the last {left} games · top-6 odds {pct(me.before.playoff)} →{" "}
            {pct(me.after.playoff)}
          </span>
        </p>
        <p className="text-footer text-muted-foreground">
          {pct(me.shift.pBetter)} chance it makes {me.code} stronger, allowing for how far player
          projections miss.
          {me.shift.changed === 0 && " Neither top 8 changes, so the forecast doesn't move."}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="dt">
          <thead>
            <tr>
              <th>Team</th>
              <th className="num" title="Top 8 projected Game Score, summed">
                Top 8
              </th>
              <th className="num" title="Points per game against an average team">
                Strength
              </th>
              <th className="w-1/3">Final wins, before → after</th>
              <th className="num">Top 6</th>
              <th className="num">Stronger</th>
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
        The rest of the season played {runs.toLocaleString()} times with and without the deal on the
        same draws, so the gap is the deal, not luck. Strength moves {perGs.toFixed(2)} points a
        game per point of top-8 Game Score; the ± comes from the projections of players who enter or
        leave a top 8. Doesn&apos;t see fit, position or minutes beyond the top 8.{" "}
        <Link href="/lab#forecast" className="underline">
          Method
        </Link>
      </p>
    </section>
  );
}
