import Link from "next/link";
import { RangeBar } from "@/components/forecast";
import { TeamLogo } from "@/components/team-mark";
import { one, Panel, Stat } from "@/components/ui";
import { leagueBriefing, pct, pts } from "@/lib/briefing";
import { TEAMS } from "@/lib/league";
import { LEAGUE_YEARS } from "@/lib/player-value";
import { seasonLabel } from "@/lib/players";
import { BACKTEST, conferenceTable, SEASON } from "@/lib/season";

const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** The league briefing: who's ahead, the races, who has moved, and who's squeezed by the cap. */
export default function Home() {
  const L = leagueBriefing();
  const y = LEAGUE_YEARS[0]!;
  const perTeam = Math.round((2 * SEASON.played) / 30);
  const near = BACKTEST.reduce((best, r) =>
    Math.abs(r.at - perTeam) < Math.abs(best.at - perTeam) ? r : best,
  );
  const moved = new Map(L.rows.map((r) => [r.code, r.moved]));
  const cap = [
    {
      label: "Over the 2nd apron",
      note: "no combining salaries, no cash",
      teams: TEAMS.filter((t) => t.payroll > y.secondApron),
    },
    {
      label: "Over the 1st apron",
      note: "take back at most what they send",
      teams: TEAMS.filter((t) => t.payroll > y.firstApron && t.payroll <= y.secondApron),
    },
    {
      label: "Over the tax",
      note: "every dollar taxed",
      teams: TEAMS.filter((t) => t.payroll > y.taxLevel && t.payroll <= y.firstApron),
    },
    {
      label: "Cap room",
      note: "can absorb salary outright",
      teams: TEAMS.filter((t) => t.payroll <= y.salaryCap),
    },
  ];

  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <section className="panel flex flex-col gap-1.5 p-3 md:p-4">
        <p className="label">
          League briefing · {seasonLabel(SEASON.season)} · results through {day(SEASON.asOf)}
        </p>
        <h1 className="text-title font-semibold tracking-tight text-ink">{L.headline}</h1>
        <p className="text-link text-ink">{L.lede}</p>
        <p className="text-footer text-muted-foreground">
          Open any team for its briefing: where it stands, where it&apos;s headed and why, and what
          needs a decision.
        </p>
      </section>

      <div className="panel grid grid-cols-2 gap-x-4 gap-y-3 p-3 md:grid-cols-4">
        <Stat
          label="Season"
          value={`${perTeam} of 82`}
          sub={`${SEASON.played} of 1,230 games played`}
        />
        <Stat label="On the bubble" value={L.bubble.length} sub="teams at 20–80% for top 6" />
        <Stat
          label="Forecast miss now"
          value={`±${one(near.model)} wins`}
          sub={`past seasons, ${near.at} games in`}
        />
        <Stat
          label="Over an apron"
          value={cap[0]!.teams.length + cap[1]!.teams.length}
          sub={`${cap[0]!.teams.length} over the 2nd`}
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        {(["West", "East"] as const).map((c) => (
          <Race key={c} conference={c} moved={moved} />
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Moved most since the preseason" bodyClass="divide-y">
          {[...L.up, ...L.down].map((r) => (
            <div key={r.code} className="flex items-center gap-3 px-3 py-2">
              <TeamLogo code={r.code} size={20} />
              <div className="min-w-0 flex-1">
                <Link href={`/team/${r.code}`} className="text-link font-semibold hover:underline">
                  {r.code}
                </Link>{" "}
                <span className="text-link tabular-nums text-ink">
                  {r.preseason.p50} → {r.forecast.p50} wins
                </span>
                <p className="text-footer text-muted-foreground">
                  Playing {pts(r.rating)} a game against their schedule; the roster projected{" "}
                  {pts(r.prior.mean)}.
                </p>
              </div>
              <span
                className={`chip shrink-0 tabular-nums ${r.moved > 0 ? "border-accent/40 bg-accent-soft text-accent" : "border-low/40 bg-low-soft text-low"}`}
              >
                {pts(r.moved)}
              </span>
            </div>
          ))}
          <p className="px-3 py-2 text-footer text-muted-foreground">
            Change in forecast wins since the roster-only preseason projection. The forecast weighs
            results by how far they can be trusted, so hot and cold starts move it less than they
            move the record.
          </p>
        </Panel>

        <Panel title="Cap pressure" bodyClass="divide-y">
          {cap.map((b) => (
            <div key={b.label} className="flex flex-col gap-1 px-3 py-2">
              <p className="flex items-baseline justify-between gap-2 text-link">
                <span className="font-semibold text-ink">
                  {b.label} <span className="font-normal text-muted-foreground">· {b.note}</span>
                </span>
                <span className="tabular-nums text-ink">{b.teams.length}</span>
              </p>
              <p className="flex flex-wrap gap-1">
                {b.teams
                  .toSorted((a, z) => z.payroll - a.payroll)
                  .map((t) => (
                    <Link
                      key={t.code}
                      href={`/team/${t.code}/cap`}
                      className="chip border-border text-ink hover:bg-slot"
                    >
                      {t.code}
                    </Link>
                  ))}
              </p>
            </div>
          ))}
          <p className="px-3 py-2 text-footer text-muted-foreground">
            {seasonLabel(SEASON.season)} payroll against the cap (${one(y.salaryCap / 1e6)}M), tax
            (${one(y.taxLevel / 1e6)}M) and aprons (${one(y.firstApron / 1e6)}M, $
            {one(y.secondApron / 1e6)}M). Rules: CBA Art. VII.
          </p>
        </Panel>
      </div>
    </div>
  );
}

/** One conference in seed order, each team's final-wins range and seed odds. */
function Race({ conference, moved }: { conference: string; moved: Map<string, number> }) {
  const rows = conferenceTable(conference);
  return (
    <Panel
      title={`${conference} race`}
      action={<span className="text-footer text-muted-foreground">10,000 seasons from today</span>}
      bodyClass="overflow-x-auto"
    >
      <table className="dt">
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Team</th>
            <th className="num">W–L</th>
            <th className="w-2/5">Final wins</th>
            <th className="num">Top 6</th>
            <th className="num">Play-in</th>
            <th className="num" title="Change in forecast wins since the preseason">
              Since pre
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const d = moved.get(r.code) ?? 0;
            return (
              <tr
                key={r.code}
                className={i === 6 || i === 10 ? "border-t-2 border-t-ink/25" : undefined}
              >
                <td className="num text-muted-foreground">{i + 1}</td>
                <td>
                  <Link
                    href={`/team/${r.code}`}
                    className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                  >
                    <TeamLogo code={r.code} />
                    {r.code}
                  </Link>
                </td>
                <td className="num">
                  {r.wins}–{r.losses}
                </td>
                <td>
                  <span className="flex items-center gap-2">
                    <RangeBar t={r.forecast} />
                    <span className="w-6 text-right font-semibold tabular-nums">
                      {r.forecast.p50}
                    </span>
                  </span>
                </td>
                <td className="num">{pct(r.forecast.playoff)}</td>
                <td className="num">{pct(r.forecast.playIn)}</td>
                <td
                  className={`num ${d >= 2 ? "text-accent" : d <= -2 ? "text-low" : "text-muted-foreground"}`}
                >
                  {pts(d)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t px-2.5 py-1.5 text-footer text-muted-foreground">
        Bar: final wins, darker for the likely half of outcomes, lighter for 8 in 10; tick at the
        median. Lines mark the top-6 and play-in cuts.{" "}
        <Link href="/lab#forecast" className="underline">
          Method and track record
        </Link>
      </p>
    </Panel>
  );
}
