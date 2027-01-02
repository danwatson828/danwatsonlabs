import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlayerHero, type HeroFact } from "@/components/player-hero";
import { GLOSSARY } from "@/lib/glossary";
import { CHANGE_CARRIED, PROJECTION_GAMES } from "@dwl/player-model/fit";
import { MarketChart, RankBars, StatProjections } from "@/components/player-panels";
import { PlayerTable } from "@/components/player-table";
import { DEFINE, RangeStrip } from "@/components/range-strip";
import { StatTable } from "@/components/stat-table";
import { ValueByTeam } from "@/components/value-by-team";
import { TeamMark } from "@/components/team-mark";
import { m1, one, Panel, plus, SeasonTag, signed, WindowChip } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import { ValueChart } from "@/components/value-chart";
import { cardById, EVERYONE, LEAGUE_PLAYERS } from "@/lib/league";
import { fullName, teamByCode } from "@/lib/nba-teams";
import {
  CAP_GROWTH,
  CONTRACT_YEARS_SOURCE,
  MARKET,
  MARKET_BOUNDS,
  MARKET_POINTS,
  playerValue,
} from "@/lib/player-value";
import {
  historyOf,
  PLAYER_ROWS,
  RANGE,
  seasonLabel,
  STATS_SOURCE,
  TARGET_SEASON,
} from "@/lib/players";
import {
  CURRENT_SOURCE,
  headshotsFor,
  LAST_PROFILE_SEASON,
  SEASON_IN_PROGRESS,
  profileOf,
  PROFILES_SOURCE,
  QUALIFY,
  rankProfile,
  STAT_MISS_COUNT,
  statProjections,
  statTables,
  type ProfileLine,
} from "@/lib/profiles";
import { ordinal } from "@/lib/ranks";
import { ageOf } from "@/lib/rosters";
import { teamColor } from "@/lib/team-brand";
import { Th, Tip } from "@/components/tip";

export const dynamicParams = false;
export const generateStaticParams = () =>
  LEAGUE_PLAYERS.filter((p) => p.hasPage).map((p) => ({ id: String(p.id) }));

const rowOf = (id: string) => PLAYER_ROWS.find((r) => String(r.id) === id);

export async function generateMetadata({ params }: PageProps<"/player/[id]">): Promise<Metadata> {
  const row = rowOf((await params).id);
  return { title: row ? `${row.name} · Front Office` : "Player not found" };
}

/** Every projected Game Score, sorted, for percentiles. */
const DIST = PLAYER_ROWS.map((r) => r.gameScore).sort((a, b) => a - b);
const pct = (x: number) => (x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
const signed1 = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;
const POSITION: Record<string, string> = {
  G: "Guard",
  F: "Forward",
  C: "Center",
  "G-F": "Guard-forward",
  "F-G": "Forward-guard",
  "F-C": "Forward-center",
  "C-F": "Center-forward",
};
const day = (iso: string, year = false) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
const per48 = (pm: number, min: number) => (min > 0 ? (pm * 48) / min : undefined);

export default async function PlayerPage({ params }: PageProps<"/player/[id]">) {
  const row = rowOf((await params).id);
  const value = row && playerValue(row.id);
  const history = row && historyOf(row.id);
  const card = row && cardById(row.id);
  const profile = row && profileOf(row.id);
  if (!row || !value || !history || !card || !profile) notFound();

  const team = card.team || value.team || "";
  const teamInfo = team ? teamByCode(team) : undefined;
  const tables = statTables(profile, TARGET_SEASON);
  const ranks = rankProfile(profile);
  const projections = statProjections(profile);
  const regular = profile.lines
    .filter((l) => l.type === "regular")
    .sort((a, b) => b.season - a.season);
  const last = regular.find((l) => l.season === LAST_PROFILE_SEASON);
  /** The latest season is still under way: its numbers are to date. */
  const toDate = SEASON_IN_PROGRESS?.season === LAST_PROFILE_SEASON;
  const lastLabel = `${seasonLabel(LAST_PROFILE_SEASON)}${toDate ? " so far" : ""}`;
  const lastCells = tables.rows.regular.perGame.find((r) => r.key === String(LAST_PROFILE_SEASON));
  const lastAdv = tables.rows.regular.advanced.find((r) => r.key === String(LAST_PROFILE_SEASON));

  // Chances, read straight off the projection's real misses (no assumed bell curve).
  const outcomes = RANGE.errors.map((e) => row.gameScore + e);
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

  const nowScore = value.seasons[0]!.gameScore;
  const comps = LEAGUE_PLAYERS.filter(
    (p) =>
      p.id !== row.id &&
      p.now !== undefined &&
      Math.abs(p.now - nowScore) <= 1.5 &&
      (card.age === undefined || p.age === undefined || Math.abs(p.age - card.age) <= 2),
  )
    .sort((a, b) => Math.abs(a.now! - nowScore) - Math.abs(b.now! - nowScore))
    .slice(0, 8);

  const under = value.seasons.filter((s) => s.salary !== undefined);
  const worthNow = value.seasons[0]!.value;
  const b = profile.bio;
  const ageNow = history.birthDate
    ? ageOf(history.birthDate, Date.parse(PROFILES_SOURCE.asOf))
    : undefined;

  const bio: HeroFact[] = [
    b.heightRaw
      ? {
          label: "Ht",
          value: b.heightRaw.replace(/^(\d+)-(\d+)$/, "$1′$2″"),
          title: b.heightInches ? `${b.heightInches} inches` : undefined,
        }
      : undefined,
    b.weight ? { label: "Wt", value: `${b.weight} lb` } : undefined,
    ageNow !== undefined
      ? {
          label: "Age",
          value: String(ageNow),
          title: `Born ${day(history.birthDate!, true)}`,
        }
      : undefined,
    {
      label: "Draft",
      value: b.draftYear
        ? `${b.draftYear}${b.draftRound ? ` · R${b.draftRound}` : ""}${b.draftNumber ? ` #${b.draftNumber}` : ""}`
        : "Undrafted",
    },
    b.college ? { label: "From", value: b.college } : undefined,
    b.country ? { label: "", value: b.country } : undefined,
    {
      label: "Exp",
      value: `${new Set(regular.map((l) => l.season)).size} seasons`,
      title: `Regular seasons with a box score since ${seasonLabel(PROFILES_SOURCE.firstSeason)}`,
    },
  ].filter((f): f is HeroFact => !!f);

  const rankSub = (lg?: number) => (lg === undefined ? undefined : `${ordinal(lg)} pct`);
  const lastFacts: HeroFact[] =
    last && last.gp > 0
      ? [
          {
            label: "Pts",
            value: lastCells?.cells.pts?.t ?? "–",
            sub: rankSub(lastCells?.cells.pts?.lg),
          },
          {
            label: "Reb",
            value: lastCells?.cells.reb?.t ?? "–",
            sub: rankSub(lastCells?.cells.reb?.lg),
          },
          {
            label: "Ast",
            value: lastCells?.cells.ast?.t ?? "–",
            sub: rankSub(lastCells?.cells.ast?.lg),
          },
          {
            label: "TS%",
            value: lastAdv?.cells.ts?.t ?? "–",
            sub: rankSub(lastAdv?.cells.ts?.lg),
            title: "True shooting: points per shot, counting threes and free throws",
          },
          {
            label: "Games",
            value: `${last.gp}`,
            sub: `of ${last.rostered}`,
            title: "Games played of team games on the roster",
          },
        ]
      : [{ label: "Games", value: "0", sub: last ? `of ${last.rostered}` : "Didn't play" }];
  const nextFacts: HeroFact[] = [
    {
      label: "Current GS",
      value: one(nowScore),
      sub: `projected ${one(row.gameScore)}`,
      title: `${GLOSSARY.currentGs.short} ${DEFINE.range} His: ${one(row.low)} to ${one(row.high)}.`,
    },
    {
      label: "Rank",
      value: `#${card.nowRank}`,
      sub: `of ${EVERYONE.length}`,
      title: "League rank by current Game Score.",
    },
    { label: "Salary", value: card.salary ? m1(card.salary) : "–" },
    { label: "Worth", value: m1(worthNow), title: DEFINE.worth },
    {
      label: "Contract value",
      value: card.surplus !== undefined ? signed(card.surplus) : "–",
      title: DEFINE.surplus,
    },
  ];

  const g = profile.recent[0];
  const latest = g
    ? `Last game: ${day(g.date, true)}${g.type === "playoff" ? " (playoffs)" : g.type === "play_in" ? " (play-in)" : ""} ${g.home ? "vs" : "at"} ${g.opp}, ${g.teamScore > g.oppScore ? "W" : "L"} ${g.teamScore}–${g.oppScore}: ${Math.round(g.min)} min, ${g.pts} pts, ${g.reb} reb, ${g.ast} ast. Data through ${day(PROFILES_SOURCE.asOf, true)}.`
    : undefined;

  const onOff = regular.filter((l) => l.onOff);
  const availability = regular.filter((l) => l.season >= PROFILES_SOURCE.absencesFrom);
  const longest = (season: number) =>
    profile.absences.filter((a) => a.season === season).reduce((m, a) => Math.max(m, a.games), 0);

  return (
    <div className="flex flex-col">
      <PlayerHero
        name={row.name}
        team={team}
        teamName={teamInfo && fullName(teamInfo)}
        color={teamColor(team)}
        photos={headshotsFor(row.name)}
        tagline={[POSITION[profile.position] ?? profile.position, b.jersey && `#${b.jersey}`]
          .filter(Boolean)
          .join(" · ")}
        bio={bio}
        lastSeason={{ label: lastLabel, facts: lastFacts }}
        nextSeason={{
          label: `${seasonLabel(TARGET_SEASON)}${TARGET_SEASON === LAST_PROFILE_SEASON ? " now" : ""}`,
          facts: nextFacts,
        }}
        latest={latest}
        status={
          profile.injury
            ? {
                label: profile.injury.status,
                detail: [
                  profile.injury.injury,
                  profile.injury.returnDate && `est. back ${day(profile.injury.returnDate)}`,
                ]
                  .filter(Boolean)
                  .join(" · "),
              }
            : undefined
        }
        chip={card.window && <WindowChip verdict={card.window.verdict} peak={card.window.peak} />}
      />

      <div className="grid gap-3 p-3 md:p-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <ViewTabs
            label="Player views"
            views={[
              {
                id: "stats",
                label: "Stats",
                content: (
                  <>
                    <Panel
                      title="Stats"
                      action={
                        <span className="text-footer text-muted-foreground">
                          {seasonLabel(Math.min(...profile.lines.map((l) => l.season)))} to{" "}
                          {seasonLabel(LAST_PROFILE_SEASON)}
                        </span>
                      }
                    >
                      <StatTable
                        tables={tables}
                        missCount={STAT_MISS_COUNT}
                        qualify={QUALIFY}
                        advancedNote={
                          CURRENT_SOURCE &&
                          `${seasonLabel(CURRENT_SOURCE.season)}: estimated from ESPN box scores (checked on 2025-26: usage within 0.2 points of official, rebound shares within 0.3). ORtg, DRtg and net need lineup data, so they're blank.`
                        }
                      />
                    </Panel>
                    {profile.recent.length > 0 && (
                      <Panel title="Last 10 games" bodyClass="overflow-x-auto">
                        <RecentGames profileGames={profile.recent} season={last} toDate={toDate} />
                      </Panel>
                    )}
                  </>
                ),
              },
              {
                id: "projection",
                label: "Projection",
                content: (
                  <div className="grid gap-3 lg:grid-cols-2">
                    <Panel
                      title={`Projection by stat, ${seasonLabel(TARGET_SEASON)}`}
                      action={
                        <span className="flex items-center gap-2 text-[0.625rem] text-muted-foreground">
                          <span className="inline-block h-2 w-4 rounded-sm bg-series-1/30" /> 80%
                          range
                          <span className="inline-block h-2.5 w-0.5 bg-ink" /> projection
                          <span className="inline-block size-2 rounded-full border-[1.5px] border-series-2" />{" "}
                          {toDate ? "so far" : "last season"}
                        </span>
                      }
                    >
                      {projections.length ? (
                        <>
                          <StatProjections
                            rows={projections}
                            lastLabel={toDate ? "So far" : "Last"}
                          />
                          <p className="px-2.5 py-1.5 text-footer text-muted-foreground">
                            Each stat: his last three seasons per minute, weighted 3-2-1 and pulled
                            toward league average, times last season&apos;s minutes per game. The
                            range is that stat&apos;s own misses on{" "}
                            {STAT_MISS_COUNT.toLocaleString()} past player-seasons, scaled to his
                            level. Rank: among players projected for 15+ minutes.
                            {toDate &&
                              ` Made before the season; "so far" is ${seasonLabel(LAST_PROFILE_SEASON)} to date (${last?.gp ?? 0} games).`}
                          </p>
                        </>
                      ) : (
                        <p className="p-2.5 text-footer text-muted-foreground">No projection.</p>
                      )}
                    </Panel>

                    <Panel title="Overall: Game Score" bodyClass="flex flex-col gap-2 p-2.5">
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <span className="text-stat font-semibold tabular-nums text-ink">
                          {one(row.gameScore)}
                        </span>
                        <span
                          className="cursor-help text-footer text-muted-foreground"
                          title={DEFINE.range}
                        >
                          per game · 80% likely {one(row.low)} to {one(row.high)} ·{" "}
                          {row.ridge
                            ? "ridge model, age built in"
                            : `3-2-1 model, aging ${signed1(row.ageAdjustment)}`}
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
                        Tick: projection · blue bar: likely range · ring: last season · grey band:
                        middle half of the league · line: top 10%
                      </p>
                      <table className="dt">
                        <tbody>
                          {odds.map((o) => (
                            <tr key={o.label}>
                              <td>{o.label}</td>
                              <td className="num font-semibold">
                                {o.p === undefined ? "–" : pct(o.p)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="text-[0.625rem] text-muted-foreground">
                        Chances: his projection plus each of {RANGE.n.toLocaleString()} real misses
                        the model made, {seasonLabel(RANGE.seasons[0]!)} to{" "}
                        {seasonLabel(RANGE.season)}, one outcome per miss.
                      </p>
                    </Panel>
                  </div>
                ),
              },
              {
                id: "impact",
                label: "On/off & health",
                content: (
                  <div className="grid gap-3 lg:grid-cols-2">
                    <Panel title="On/off and with/without" bodyClass="overflow-x-auto">
                      {onOff.length ? (
                        <OnOffTable lines={onOff} />
                      ) : (
                        <p className="p-2.5 text-footer text-muted-foreground">
                          No season with enough plus-minus data.
                        </p>
                      )}
                      <p className="px-2.5 py-1.5 text-footer text-muted-foreground">
                        On and off: the team&apos;s point margin per 48 minutes with him on the
                        floor and on the bench, from box score plus-minus. With and without: the
                        team&apos;s average margin in games he played and games he sat. Both are
                        noisy: they also measure his teammates and opponents.
                      </p>
                    </Panel>

                    <Panel title="Availability" bodyClass="overflow-x-auto">
                      <table className="dt">
                        <thead>
                          <tr>
                            <th>Season</th>
                            <th>Team</th>
                            <th className="num">Played</th>
                            <th className="num">Of</th>
                            <th className="num">Share</th>
                            <Th num tip="Longest run of straight games he sat">
                              Longest out
                            </Th>
                          </tr>
                        </thead>
                        <tbody>
                          {availability.map((l) => (
                            <tr key={l.season}>
                              <td>{seasonLabel(l.season)}</td>
                              <td>
                                <TeamMark code={l.team} size={14} />
                              </td>
                              <td className="num">{l.gp}</td>
                              <td className="num text-muted-foreground">{l.rostered}</td>
                              <td className={`num ${l.gp < 0.7 * l.rostered ? "text-low" : ""}`}>
                                {l.rostered ? `${Math.round((100 * l.gp) / l.rostered)}%` : "–"}
                              </td>
                              <td className="num">{longest(l.season) || "–"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {profile.absences.length > 0 && (
                        <ul className="divide-y border-t">
                          {profile.absences.slice(0, 6).map((a) => (
                            <li
                              key={`${a.season}-${a.from}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1 text-footer"
                            >
                              <span>
                                {day(a.from)} – {day(a.to, true)}
                              </span>
                              <span className="text-muted-foreground">
                                {a.games} straight games{a.reason ? ` · ${a.reason}` : ""} ·{" "}
                                {a.team}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="px-2.5 py-1.5 text-footer text-muted-foreground">
                        Missed stretches: 3+ straight team games he sat while on the roster, since{" "}
                        {seasonLabel(PROFILES_SOURCE.absencesFrom)}.{" "}
                        {CURRENT_SOURCE
                          ? `Reasons come from ESPN for ${seasonLabel(CURRENT_SOURCE.season)}; earlier seasons' data records none, so injury, rest and coach's decision look the same.`
                          : "The data records no reasons, so injury, rest and coach's decision look the same."}
                        {profile.injury &&
                          ` Latest report${profile.injury.updated ? ` (${day(profile.injury.updated)})` : ""}: ${profile.injury.status}${profile.injury.injury ? `, ${profile.injury.injury}` : ""}${profile.injury.returnDate ? `, estimated back ${day(profile.injury.returnDate)}` : ""}.`}
                      </p>
                    </Panel>
                  </div>
                ),
              },
              {
                id: "worth",
                label: "Worth",
                content: (
                  <>
                    <Panel title="Worth: how it's set" bodyClass="grid gap-3 p-2.5 lg:grid-cols-2">
                      <div>
                        <MarketChart
                          points={MARKET_POINTS}
                          line={{
                            replacement: MARKET.replacement,
                            floor: MARKET.floor,
                            dollarsPerPoint: MARKET.dollarsPerPoint,
                            max: MARKET_BOUNDS.maximumSalary,
                          }}
                          me={{
                            id: row.id,
                            gameScore: nowScore,
                            worth: MARKET.at(nowScore),
                            salary: card.salary || undefined,
                          }}
                        />
                        <p className="text-[0.625rem] text-muted-foreground">
                          Grey dots: {MARKET.n} players&apos; projected Game Score and 2026-27
                          salary. Line: the market. White dot: his worth; orange: his pay
                          {card.salary
                            ? " (the gap, added up over the deal, is his contract value)"
                            : ""}
                          .
                        </p>
                      </div>
                      <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-footer text-body">
                        <li>
                          <b className="text-ink">Projection.</b> {one(row.gameScore)} Game Score a
                          game in {seasonLabel(TARGET_SEASON)}.
                        </li>
                        {card.soFar && (
                          <li>
                            <b className="text-ink">This season.</b> {one(card.soFar.gs)} in{" "}
                            {card.soFar.gp} games. The projection counts as {PROJECTION_GAMES}{" "}
                            games, so his <Tip term="currentGs">current GS</Tip> is {one(nowScore)}.
                          </li>
                        )}
                        <li>
                          <b className="text-ink">Replacement level.</b> The {MARKET.nMinimum}{" "}
                          players paid near the minimum (up to {m1(MARKET_BOUNDS.minimumCeiling)})
                          project {one(MARKET.replacement)} and are paid {m1(MARKET.floor)}{" "}
                          (medians). Anyone can sign that player, so it&apos;s worth no more.
                        </li>
                        <li>
                          <b className="text-ink">Price of a point.</b> Above that, teams pay{" "}
                          {m1(MARKET.dollarsPerPoint)} per point of Game Score: a straight line
                          through replacement, fitted on the {MARKET.n - MARKET.nMinimum} players
                          paid more.
                        </li>
                        <li>
                          <b className="text-ink">His worth.</b> {m1(MARKET.floor)} +{" "}
                          {m1(MARKET.dollarsPerPoint)} × ({one(nowScore)} −{" "}
                          {one(MARKET.replacement)}) ={" "}
                          <b className="text-ink">{m1(MARKET.at(nowScore))}</b>
                          {MARKET.at(nowScore) >= MARKET_BOUNDS.maximumSalary
                            ? `, capped at the max (${m1(MARKET_BOUNDS.maximumSalary)})`
                            : nowScore <= MARKET.replacement
                              ? " (at or below replacement, so the floor)"
                              : ""}
                          .
                        </li>
                        <li>
                          <b className="text-ink">Later seasons.</b>{" "}
                          {Math.round(CHANGE_CARRIED * 100)}% of this season&apos;s change carries
                          forward. Then he moves along the age curve and the dollars grow with the
                          cap ({(CAP_GROWTH * 100).toFixed(1)}% a year after 2026-27).
                        </li>
                        <li className="text-muted-foreground">
                          The market as it stands, not a fair price: rookie deals (cheap) and old
                          deals (dear) pull on the line.
                        </li>
                      </ol>
                      <div className="max-w-md">
                        <ValueChart rows={value.seasons} />
                      </div>
                      <table className="dt self-start">
                        <thead>
                          <tr>
                            <th>Season</th>
                            <th className="num">Age</th>
                            <th className="num">GS</th>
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
                      <p className="text-[0.625rem] text-muted-foreground lg:col-span-2">
                        * Cap projected. Contracts: {CONTRACT_YEARS_SOURCE.name}.
                      </p>
                    </Panel>

                    <Panel
                      title="Comparable players"
                      action={
                        <span className="text-footer text-muted-foreground">
                          Current GS within 1.5, age within 2
                        </span>
                      }
                    >
                      <PlayerTable
                        players={comps}
                        cols={[
                          "team",
                          "pos",
                          "age",
                          "now",
                          "nowRank",
                          "salary",
                          "worth",
                          "surplus",
                          "thru",
                          "window",
                        ]}
                        empty="No close comparables."
                      />
                    </Panel>
                  </>
                ),
              },
            ]}
          />
          <p className="text-[0.625rem] text-muted-foreground">
            Stats: {STATS_SOURCE.name}, through {day(STATS_SOURCE.asOf, true)}
            {CURRENT_SOURCE &&
              `; ${seasonLabel(CURRENT_SOURCE.season)}: ESPN box scores through ${day(CURRENT_SOURCE.asOf, true)}, advanced stats estimated`}
            . Advanced stats are minute-weighted from game-level box scores. Team: where he played
            the most minutes that season.
          </p>
        </div>

        <aside className="flex flex-col gap-3 xl:sticky xl:top-12 xl:self-start">
          {ranks && (
            <Panel
              title={`Where he ranks, ${seasonLabel(ranks.season)}`}
              action={
                <span className="text-[0.625rem] text-muted-foreground">
                  bar: league · tick: {ranks.groupLabel ?? "position"}
                </span>
              }
            >
              <RankBars bars={ranks.bars} groupLabel={ranks.groupLabel} />
              <p className="px-2.5 pb-2 text-[0.625rem] text-muted-foreground">
                Percentile among {ranks.poolAll} players with {ranks.qualify}+ minutes
                {ranks.toDate ? " so far" : ""}
                {ranks.poolPos ? ` (${ranks.poolPos} ${ranks.groupLabel})` : ""}. Blue: good for
                him, orange: bad, whichever way the stat runs.
              </p>
            </Panel>
          )}
          {card.impact && (
            <Panel title="Second opinion" bodyClass="flex flex-col gap-2 p-2.5">
              <dl className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["Offense", plus(card.impact.off)],
                    ["Defense", plus(card.impact.def)],
                    ["Total", plus(card.impact.off + card.impact.def)],
                  ] as const
                ).map(([label, v]) => (
                  <div key={label}>
                    <dt className="label">{label}</dt>
                    <dd className="text-lead font-semibold tabular-nums text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-footer text-body">
                Points per 100 possessions against an average player, from who was on the floor.
                {card.impact.rank &&
                  ` With his minutes, he ranks #${card.impact.rank} on this and #${card.impact.gsRank} on Game Score.`}
              </p>
              <Link href="/second-opinion" className="text-footer underline">
                Where the two differ most
              </Link>
            </Panel>
          )}
          {card.gs !== undefined && <ValueByTeam card={card} />}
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
                : `His play is worth ${m1(card.window.now)} more than his pay from here on. That gap is biggest at the start of ${card.window.peak}.`}
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}

function OnOffTable({ lines }: { lines: ProfileLine[] }) {
  return (
    <table className="dt">
      <thead>
        <tr>
          <th>Season</th>
          <Th num tip="Minutes with plus-minus recorded">
            Min
          </Th>
          <Th num tip="Team margin per 48 minutes with him on the floor">
            On
          </Th>
          <Th num tip="Team margin per 48 minutes with him on the bench">
            Off
          </Th>
          <Th num tip="On minus off">
            Swing
          </Th>
          <Th num tip="Team's average margin in games he played (games)">
            With
          </Th>
          <Th num tip="Team's average margin in games he sat (games)">
            Without
          </Th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => {
          const o = l.onOff!;
          const on = per48(o.onPm, o.onMin);
          const off = per48(o.offPm, o.offMin);
          const swing = on !== undefined && off !== undefined ? on - off : undefined;
          return (
            <tr key={l.season}>
              <td className="whitespace-nowrap">{seasonLabel(l.season)}</td>
              <td className="num text-muted-foreground">{Math.round(o.onMin).toLocaleString()}</td>
              <td className="num">{on === undefined ? "–" : signed1(on)}</td>
              <td className="num">{off === undefined ? "–" : signed1(off)}</td>
              <td
                className="num font-semibold"
                style={{
                  color:
                    swing === undefined || Math.abs(swing) < 2
                      ? undefined
                      : swing > 0
                        ? "var(--series-1)"
                        : "var(--series-2)",
                }}
              >
                {swing === undefined ? "–" : signed1(swing)}
              </td>
              <td className="num whitespace-nowrap">
                {o.withMargin === null ? "–" : signed1(o.withMargin)}
                <span className="text-muted-foreground"> ({o.withGames})</span>
              </td>
              <td className="num whitespace-nowrap">
                {o.withoutMargin === null ? "–" : signed1(o.withoutMargin)}
                <span className="text-muted-foreground"> ({o.withoutGames})</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function RecentGames({
  profileGames,
  season,
  toDate,
}: {
  profileGames: NonNullable<ReturnType<typeof profileOf>>["recent"];
  season?: ProfileLine;
  toDate: boolean;
}) {
  const avg = (k: keyof ProfileLine) =>
    season && season.gp ? ((season[k] as number) / season.gp).toFixed(1) : "–";
  const shot = (m: number, a: number) => `${m}-${a}`;
  return (
    <table className="dt">
      <thead>
        <tr>
          <th>Date</th>
          <th>Opp</th>
          <th>Result</th>
          <th className="num">Min</th>
          <th className="num">Pts</th>
          <th className="num">Reb</th>
          <th className="num">Ast</th>
          <th className="num">Stl</th>
          <th className="num">Blk</th>
          <th className="num">Tov</th>
          <th className="num">FG</th>
          <th className="num">3P</th>
          <th className="num">FT</th>
          <th className="num">+/-</th>
        </tr>
      </thead>
      <tbody>
        {season && (
          <tr className="bg-slot/50 text-muted-foreground">
            <td colSpan={3}>
              {seasonLabel(season.season)} {toDate ? "average so far" : "regular-season average"}
            </td>
            <td className="num">{avg("min")}</td>
            <td className="num">{avg("pts")}</td>
            <td className="num">{avg("reb")}</td>
            <td className="num">{avg("ast")}</td>
            <td className="num">{avg("stl")}</td>
            <td className="num">{avg("blk")}</td>
            <td className="num">{avg("tov")}</td>
            <td className="num">
              {avg("fgm")}-{avg("fga")}
            </td>
            <td className="num">
              {avg("fg3m")}-{avg("fg3a")}
            </td>
            <td className="num">
              {avg("ftm")}-{avg("fta")}
            </td>
            <td className="num">{season.pmGames ? signed1(season.pm / season.pmGames) : "–"}</td>
          </tr>
        )}
        {profileGames.map((g) => {
          const won = g.teamScore > g.oppScore;
          return (
            <tr key={g.date}>
              <td className="whitespace-nowrap">
                {day(g.date)}
                {g.type === "playoff" && (
                  <span className="ml-1 text-[0.625rem] text-muted-foreground">PO</span>
                )}
              </td>
              <td className="whitespace-nowrap">
                <span className="text-muted-foreground">{g.home ? "vs" : "@"}</span>{" "}
                <TeamMark code={g.opp} size={14} />
              </td>
              <td className="whitespace-nowrap">
                <span className={won ? "font-semibold text-accent" : "font-semibold text-low"}>
                  {won ? "W" : "L"}
                </span>{" "}
                {g.teamScore}–{g.oppScore}
              </td>
              <td className="num">{Math.round(g.min)}</td>
              <td className="num font-semibold text-ink">{g.pts}</td>
              <td className="num">{g.reb}</td>
              <td className="num">{g.ast}</td>
              <td className="num">{g.stl}</td>
              <td className="num">{g.blk}</td>
              <td className="num">{g.tov}</td>
              <td className="num">{shot(g.fgm, g.fga)}</td>
              <td className="num">{shot(g.fg3m, g.fg3a)}</td>
              <td className="num">{shot(g.ftm, g.fta)}</td>
              <td className="num">{g.pm === null ? "–" : signed1(g.pm)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
