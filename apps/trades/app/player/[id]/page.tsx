import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { gameScore, perGameOf, type SeasonLine } from "@dwl/player-model";
import { PlayerTable } from "@/components/player-table";
import { DEFINE, RangeStrip } from "@/components/range-strip";
import { TeamLogo, TeamMark } from "@/components/team-mark";
import { m1, one, Panel, SeasonTag, signed, Stat, WindowChip } from "@/components/ui";
import { ValueChart } from "@/components/value-chart";
import { cardById, LEAGUE_PLAYERS } from "@/lib/league";
import { CAP_GROWTH, CONTRACT_YEARS_SOURCE, playerValue } from "@/lib/player-value";
import {
  BACKTEST,
  historyOf,
  PLAYER_ROWS,
  seasonLabel,
  STATS_SOURCE,
  TARGET_SEASON,
} from "@/lib/players";
import { teamColor } from "@/lib/team-brand";

export const dynamicParams = false;
export const generateStaticParams = () => PLAYER_ROWS.map((r) => ({ id: String(r.id) }));

const rowOf = (id: string) => PLAYER_ROWS.find((r) => String(r.id) === id);

export async function generateMetadata({ params }: PageProps<"/player/[id]">): Promise<Metadata> {
  const row = rowOf((await params).id);
  return { title: row ? `${row.name} · Front Office` : "Player not found" };
}

/** Every projected Game Score, sorted, for percentiles. */
const DIST = PLAYER_ROWS.map((r) => r.gameScore).sort((a, b) => a - b);
const pct = (x: number) => (x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
const ratio = (a: number, b: number) => (b > 0 ? a / b : undefined);
const p1 = (x: number | undefined) => (x === undefined ? "–" : `${(x * 100).toFixed(1)}`);

export default async function PlayerPage({ params }: PageProps<"/player/[id]">) {
  const row = rowOf((await params).id);
  const value = row && playerValue(row.id);
  const history = row && historyOf(row.id);
  const card = row && cardById(row.id);
  if (!row || !value || !history || !card) notFound();

  const team = card.team || value.team || "";
  const better = DIST.filter((d) => d < row.gameScore).length / DIST.length;
  // Chances, read straight off the projection's real misses (no assumed bell curve).
  const outcomes = BACKTEST.errors.map((e) => row.gameScore + e);
  const share = (f: (g: number) => boolean) => outcomes.filter(f).length / outcomes.length;
  const top = (n: number) => DIST[DIST.length - n]!;
  const odds = [
    {
      label: "Beats last season",
      p: row.last === undefined ? undefined : share((g) => g > row.last!),
    },
    { label: `Top-30 level (${one(top(30))}+)`, p: share((g) => g >= top(30)) },
    { label: `Starter level, top 150 (${one(top(150))}+)`, p: share((g) => g >= top(150)) },
    { label: "Drops 3+ from projection", p: share((g) => g <= row.gameScore - 3) },
  ];

  const comps = LEAGUE_PLAYERS.filter(
    (p) =>
      p.id !== row.id &&
      p.gs !== undefined &&
      Math.abs(p.gs - row.gameScore) <= 1.5 &&
      (row.age === undefined || p.age === undefined || Math.abs(p.age - row.age) <= 2),
  )
    .sort((a, b) => Math.abs(a.gs! - row.gameScore) - Math.abs(b.gs! - row.gameScore))
    .slice(0, 8);

  const lines = history.seasons as (SeasonLine & { team?: string })[];
  const under = value.seasons.filter((s) => s.salary !== undefined);

  return (
    <div className="flex flex-col">
      <header
        className="border-b border-t-4 bg-panel px-3 py-2.5 md:px-4"
        style={{ borderTopColor: teamColor(team) }}
      >
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="flex min-w-0 items-center gap-2.5">
            {team && <TeamLogo code={team} size={36} />}
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-footer text-muted-foreground">
                {team && <TeamMark code={team} size={14} />}
                {[row.position, row.age && `age ${row.age}`].filter(Boolean).join(" · ")}
              </p>
              <h1 className="truncate text-title font-semibold tracking-tight text-ink">
                {row.name}
              </h1>
            </div>
          </div>
          <dl className="flex flex-wrap gap-x-6 gap-y-1">
            <HeadFact label="Projection" value={one(row.gameScore)} title={DEFINE.gs} />
            <HeadFact label="Rank" value={`#${row.rank}`} title={DEFINE.rank} />
            <HeadFact
              label="Percentile"
              value={pct(better)}
              title="Share of projected players he projects above"
            />
            <HeadFact label="26-27 salary" value={card.salary ? m1(card.salary) : "–"} />
            <HeadFact
              label="Worth"
              value={card.worth ? m1(card.worth[0]!) : "–"}
              title={DEFINE.worth}
            />
            <HeadFact
              label="Deal +/−"
              value={card.surplus !== undefined ? signed(card.surplus) : "–"}
              title={DEFINE.surplus}
              tone={card.surplus !== undefined && card.surplus < 0 ? "low" : "good"}
            />
            <div className="flex items-center">
              <WindowChip verdict={card.window?.verdict} peak={card.window?.peak} />
            </div>
          </dl>
        </div>
      </header>

      <div className="grid gap-3 p-3 md:p-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <Panel
            title={`Projection, ${seasonLabel(TARGET_SEASON)}`}
            bodyClass="grid gap-4 p-2.5 lg:grid-cols-[1fr_16rem]"
          >
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-stat font-semibold tabular-nums text-ink">
                  {one(row.gameScore)}
                </span>
                <span
                  className="cursor-help text-footer text-muted-foreground"
                  title={DEFINE.range}
                >
                  Game Score per game · likely {one(row.low)}–{one(row.high)} ⓘ
                </span>
              </div>
              <RangeStrip
                value={row.gameScore}
                low={row.low}
                high={row.high}
                last={row.last}
                dist={DIST}
              />
              <p className="text-[0.625rem] text-muted-foreground">
                Tick: projection · blue bar: likely range · ring: last season · grey band: middle
                half of the league · line: top 10%
              </p>
              <dl className="grid grid-cols-3 gap-2 pt-1 sm:grid-cols-6">
                <Small label="Pts" value={one(row.pts)} />
                <Small label="Reb" value={one(row.reb)} />
                <Small label="Ast" value={one(row.ast)} />
                <Small label="Min" value={one(row.mpg)} />
                <Small label="Games" value={String(Math.round(row.games))} />
                <Small
                  label="Aging"
                  value={`${row.ageAdjustment >= 0 ? "+" : "−"}${Math.abs(row.ageAdjustment).toFixed(1)}`}
                  title="Game Score the age curve added or took away for next season"
                />
              </dl>
              <p className="text-footer text-muted-foreground">
                How it&apos;s built: the last three seasons per minute, weighted 3-2-1, pulled
                toward league average by 500 minutes, then one year of aging. Misses from the
                backtest set the range.
              </p>
            </div>
            <div>
              <p className="label pb-1">Chances, from {BACKTEST.n} real misses</p>
              <table className="dt">
                <tbody>
                  {odds.map((o) => (
                    <tr key={o.label}>
                      <td>{o.label}</td>
                      <td className="num font-semibold">{o.p === undefined ? "–" : pct(o.p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="pt-1 text-[0.625rem] text-muted-foreground">
                His projection plus each miss the model made on {seasonLabel(BACKTEST.season)}, one
                outcome per miss.
              </p>
            </div>
          </Panel>

          <Panel title="Season by season" bodyClass="overflow-x-auto">
            <table className="dt min-w-[52rem]">
              <thead>
                <tr>
                  <th>Season</th>
                  <th>Team</th>
                  <th className="num">GP</th>
                  <th className="num">Min</th>
                  <th className="num">Pts</th>
                  <th className="num">Reb</th>
                  <th className="num">Ast</th>
                  <th className="num">Stl</th>
                  <th className="num">Blk</th>
                  <th className="num">Tov</th>
                  <th className="num">FG%</th>
                  <th className="num">3PM</th>
                  <th className="num">FT%</th>
                  <th className="num" title="True shooting: points per shooting possession">
                    TS%
                  </th>
                  <th className="num" title="Effective FG%: a three counts 1.5 makes">
                    eFG%
                  </th>
                  <th className="num" title="Game Score per game">
                    GS
                  </th>
                  <th className="num" title="Game Score per 36 minutes">
                    GS/36
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-series-1/5">
                  <td className="whitespace-nowrap font-semibold">
                    {seasonLabel(TARGET_SEASON)} proj
                  </td>
                  <td>{team ? <TeamMark code={team} /> : "–"}</td>
                  <td className="num">{Math.round(row.games)}</td>
                  <td className="num">{one(row.mpg)}</td>
                  <td className="num">{one(row.pts)}</td>
                  <td className="num">{one(row.reb)}</td>
                  <td className="num">{one(row.ast)}</td>
                  <td className="num" colSpan={9} />
                  <td className="num font-semibold">{one(row.gameScore)}</td>
                  <td className="num">{one((row.gameScore / Math.max(1, row.mpg)) * 36)}</td>
                </tr>
                {lines.map((s) => {
                  const g = (n: number) => (s.gp ? n / s.gp : 0);
                  const gs = gameScore(perGameOf(s));
                  return (
                    <tr key={s.season}>
                      <td className="whitespace-nowrap">{seasonLabel(s.season)}</td>
                      <td>{s.team ? <TeamMark code={s.team} /> : "–"}</td>
                      <td className="num">{s.gp}</td>
                      <td className="num">{one(g(s.min))}</td>
                      <td className="num">{one(g(s.pts))}</td>
                      <td className="num">{one(g(s.reb))}</td>
                      <td className="num">{one(g(s.ast))}</td>
                      <td className="num">{one(g(s.stl))}</td>
                      <td className="num">{one(g(s.blk))}</td>
                      <td className="num">{one(g(s.tov))}</td>
                      <td className="num">{p1(ratio(s.fgm, s.fga))}</td>
                      <td className="num">{one(g(s.fg3m))}</td>
                      <td className="num">{p1(ratio(s.ftm, s.fta))}</td>
                      <td className="num">{p1(ratio(s.pts, 2 * (s.fga + 0.44 * s.fta)))}</td>
                      <td className="num">{p1(ratio(s.fgm + 0.5 * s.fg3m, s.fga))}</td>
                      <td className="num font-semibold">{one(gs)}</td>
                      <td className="num">{one((gs / Math.max(1, g(s.min))) * 36)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="px-2.5 py-1.5 text-footer text-muted-foreground">
              Per game, regular season. Source: {STATS_SOURCE.name}, through {STATS_SOURCE.asOf}.
              Team: where he played the most minutes that season.
            </p>
          </Panel>

          <Panel
            title="Paid vs worth, season by season"
            bodyClass="grid gap-3 p-2.5 lg:grid-cols-[1fr_20rem]"
          >
            <div className="max-w-lg">
              <ValueChart rows={value.seasons} />
            </div>
            <table className="dt self-start">
              <thead>
                <tr>
                  <th>Season</th>
                  <th className="num">Age</th>
                  <th className="num">Proj</th>
                  <th className="num">Paid</th>
                  <th className="num">Worth</th>
                </tr>
              </thead>
              <tbody>
                {value.seasons.map((s) => (
                  <tr key={s.season}>
                    <td className="whitespace-nowrap">
                      {s.season}
                      {s.projectedCap && <span className="text-muted-foreground">*</span>}
                    </td>
                    <td className="num">{s.age ?? "–"}</td>
                    <td className="num">{one(s.gameScore)}</td>
                    <td className="num whitespace-nowrap">
                      {s.salary !== undefined
                        ? m1(s.salary)
                        : value.freeAgency?.season === s.season
                          ? value.freeAgency.type
                          : "–"}
                      {s.status && <SeasonTag status={s.status} />}
                    </td>
                    <td
                      className={`num ${s.salary !== undefined && s.value < s.salary ? "text-low" : ""}`}
                    >
                      {m1(s.value)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-footer text-muted-foreground lg:col-span-2">
              Worth: what his projected Game Score draws on the market, grown with the cap (*
              {(CAP_GROWTH * 100).toFixed(1)}% a year after 2026-27). Later seasons age him along
              the curve. Contracts: {CONTRACT_YEARS_SOURCE.name}.
            </p>
          </Panel>

          <Panel
            title="Comparable players"
            action={
              <span className="text-footer text-muted-foreground">
                Projection within 1.5, age within 2
              </span>
            }
          >
            <PlayerTable
              players={comps}
              cols={[
                "team",
                "pos",
                "age",
                "gs",
                "rank",
                "salary",
                "worth",
                "surplus",
                "thru",
                "window",
              ]}
              empty="No close comparables."
            />
          </Panel>
        </div>

        <aside className="flex flex-col gap-3 xl:sticky xl:top-12 xl:self-start">
          <Panel title="Contract">
            {under.length ? (
              <ul className="divide-y">
                {card.years.map((y) => (
                  <li
                    key={y.season}
                    className="flex items-center justify-between px-2.5 py-1 text-link"
                  >
                    <span>{y.season}</span>
                    <span className="tabular-nums text-ink">
                      {m1(y.salary)}
                      <SeasonTag status={y.status} />
                    </span>
                  </li>
                ))}
                {value.freeAgency && (
                  <li className="flex justify-between px-2.5 py-1 text-link text-muted-foreground">
                    <span>{value.freeAgency.season}</span>
                    <span>{value.freeAgency.type}</span>
                  </li>
                )}
              </ul>
            ) : (
              <p className="p-2.5 text-footer text-muted-foreground">
                Not under contract for 2026-27.
              </p>
            )}
          </Panel>
          {card.window && (
            <Panel
              title="Trade window"
              action={<WindowChip verdict={card.window.verdict} peak={card.window.peak} />}
              bodyClass="p-2.5 text-footer"
            >
              {card.window.verdict === "negative"
                ? `His deal costs a partner value at every point. It costs least to move at the start of ${card.window.peak}.`
                : `${m1(card.window.now)} of surplus left on the deal now. His trade value is highest at the start of ${card.window.peak}.`}
            </Panel>
          )}
          <Panel title="At a glance" bodyClass="grid grid-cols-2 gap-3 p-2.5">
            <Stat label="Last season" value={one(row.last)} sub="Game Score per game" />
            <Stat
              label="Projection"
              value={one(row.gameScore)}
              sub={`${one(row.low)}–${one(row.high)} likely`}
            />
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function HeadFact({
  label,
  value,
  title,
  tone,
}: {
  label: string;
  value: string;
  title?: string;
  tone?: "low" | "good";
}) {
  return (
    <div className={title ? "cursor-help" : ""} title={title}>
      <dt className="label">{label}</dt>
      <dd
        className={`font-semibold tabular-nums ${tone === "low" ? "text-low" : tone === "good" ? "text-accent" : "text-ink"}`}
      >
        {value}
      </dd>
    </div>
  );
}

function Small({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title} className={title ? "cursor-help" : ""}>
      <dt className="label">{label}</dt>
      <dd className="font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
