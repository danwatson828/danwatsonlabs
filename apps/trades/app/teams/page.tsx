import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { TeamLogo } from "@/components/team-mark";
import { Th } from "@/components/tip";
import { pts } from "@/lib/briefing";
import { seasonLabel } from "@/lib/players";
import { forecastOf, SEASON, TEAMS_NOW } from "@/lib/season";
import { LAST_SEASON, TEAM_ROWS, TEAM_SOURCE, type TeamRow } from "@/lib/teams";

export const metadata: Metadata = { title: "Teams · Front Office" };

/** Rating points either way that fill half the bar. */
const SCALE = 12;
/** How many places apart last season's and this season's ranks have to be to call it a move. */
const MOVED = 8;

export default function TeamsPage() {
  const rows = TEAMS_NOW.map((now) => ({
    now,
    team: TEAM_ROWS.find((t) => t.abbreviation === now.code)!,
    forecast: forecastOf(now.code)!,
  }))
    .toSorted((a, b) => b.now.strength.mean - a.now.strength.mean)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const names = (list: typeof rows) => list.map((r) => r.team.name).join(", ");
  const up = rows.filter((r) => r.team.netRank - r.rank >= MOVED);
  const down = rows.filter((r) => r.rank - r.team.netRank >= MOVED);
  const label = seasonLabel(LAST_SEASON);
  return (
    <div className="page-container flex flex-col gap-6 py-8 md:py-12">
      <PageHeader
        title="Who's actually good right now?"
        lead={`Every team ranked by how good we think it is with everyone healthy: how it has played, adjusted for who it has faced, mixed with how good its roster looks on paper. Forecast wins also count who's hurt and how long they'll be out, so a good team can have a low forecast.`}
      />
      {up.length + down.length > 0 && (
        <dl className="grid gap-3 sm:grid-cols-2">
          {[
            { title: `Much better than ${label}`, list: up },
            { title: `Much worse than ${label}`, list: down },
          ].map((g) => (
            <div key={g.title} className="panel p-3">
              <dt className="label">{g.title}</dt>
              <dd className="text-link text-ink">{names(g.list) || "Nobody"}</dd>
            </div>
          ))}
        </dl>
      )}
      <section className="panel overflow-x-auto">
        <table className="dt">
          <thead>
            <tr>
              <Th num tip="Rank by how good we think the team is today.">
                #
              </Th>
              <Th tip="Click a team for its briefing.">Team</Th>
              <Th num tip="Wins and losses so far.">
                W–L
              </Th>
              <Th tip="Points a game better or worse than an average team. It mixes results so far with the roster, and leans on results more as the season goes.">
                How good
              </Th>
              <Th num tip="The middle of 10,000 simulated seasons, with today's injuries counted.">
                <span className="max-sm:hidden">Forecast </span>wins
              </Th>
              <Th
                num
                className="max-sm:hidden"
                tip="Rank by projected Game Score of the eight players likely to play the most. It can't see fit, depth or coaching."
              >
                Roster rank
              </Th>
              <Th
                num
                className="max-sm:hidden"
                tip={`Points scored minus allowed per 100 possessions in ${label}, and where that ranked.`}
              >
                {label}
              </Th>
              <Th
                className="max-md:hidden"
                tip="Net rating every season since 2004-05. The line across is league average."
              >
                Since 2004-05
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ now, team, forecast, rank }) => (
              <tr key={now.code}>
                <td className="num">{rank}</td>
                <td>
                  <Link
                    href={`/team/${now.code}`}
                    className="inline-flex items-center gap-2 font-semibold text-ink hover:underline"
                  >
                    <TeamLogo code={now.code} size={18} />
                    <span className="max-sm:hidden">{team.name}</span>
                    <span className="sm:hidden">{now.code}</span>
                  </Link>
                </td>
                <td className="num whitespace-nowrap">
                  {now.wins}–{now.losses}
                </td>
                <td>
                  <span className="flex items-center gap-2">
                    <Diverging value={now.strength.mean} />
                    <span className="w-10 text-right tabular-nums">{pts(now.strength.mean)}</span>
                  </span>
                </td>
                <td className="num">{forecast.p50}</td>
                <td className="num max-sm:hidden">{team.strengthRank}</td>
                <td className="num max-sm:hidden">
                  {pts(team.lastSeason.netRating)}{" "}
                  <span className="text-muted-foreground">({team.netRank})</span>
                </td>
                <td className="max-md:hidden">
                  <History team={team} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-footer text-muted-foreground">
        Results through {SEASON.asOf}. Past seasons: {TEAM_SOURCE.name}, possessions{" "}
        {TEAM_SOURCE.possessions}.{" "}
        <Link href="/lab" className="underline">
          How much to trust this
        </Link>
      </p>
    </div>
  );
}

/** A bar out from the middle: right is better than average, left is worse. */
function Diverging({ value }: { value: number }) {
  const width = `${(Math.min(Math.abs(value), SCALE) / SCALE) * 50}%`;
  return (
    <span aria-hidden className="relative h-2 w-10 shrink-0 rounded-full bg-muted sm:w-28">
      <span
        className={`absolute inset-y-0 ${value >= 0 ? "left-1/2 bg-accent" : "right-1/2 bg-low"}`}
        style={{ width }}
      />
      <span className="absolute -inset-y-0.5 left-1/2 border-l border-ink" />
    </span>
  );
}

const W = 120;
const H = 24;
function History({ team }: { team: TeamRow }) {
  const h = team.history;
  const y = (n: number) => H / 2 - (Math.max(-15, Math.min(15, n)) / 15) * (H / 2 - 2);
  const points = h.map((s, i) => `${(i / (h.length - 1)) * W},${y(s.netRating).toFixed(1)}`);
  const best = h.reduce((a, b) => (b.netRating > a.netRating ? b : a));
  const worst = h.reduce((a, b) => (b.netRating < a.netRating ? b : a));
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      role="img"
      aria-label={`Best ${pts(best.netRating)} in ${seasonLabel(best.season)}, worst ${pts(worst.netRating)} in ${seasonLabel(worst.season)}`}
    >
      <title>{`Best ${pts(best.netRating)} in ${seasonLabel(best.season)}, worst ${pts(worst.netRating)} in ${seasonLabel(worst.season)}`}</title>
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} className="stroke-border" />
      <polyline points={points.join(" ")} fill="none" className="stroke-ink" strokeWidth={1.5} />
    </svg>
  );
}
