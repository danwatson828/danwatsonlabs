import { readable } from "@dwl/cba-rules";
import Link from "next/link";
import { Bracket } from "@/components/bracket";
import { RangeBar } from "@/components/forecast";
import { TeamLogo } from "@/components/team-mark";
import { Th } from "@/components/tip";
import { TitleOdds } from "@/components/title-odds";
import { TitleRaceChart } from "@/components/title-race-chart";
import { m1, one, Panel, signed } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import { Freshness } from "@/components/freshness";
import { YourTeam } from "@/components/your-team";
import { pct, pts, vsAverage } from "@/lib/briefing";
import {
  bracket,
  gamesThatMatter,
  raceOverSeason,
  stories,
  teamCards,
  titleRace,
  trust,
} from "@/lib/home";
import { TEAMS } from "@/lib/league";
import { LEAGUE_YEARS } from "@/lib/player-value";
import { seasonLabel } from "@/lib/players";
import { conferenceTable, postseasonOf, SEASON } from "@/lib/season";
import { AHEAD } from "@/lib/timing";

const day = (iso: string) => readable(iso).replace(/, \d{4}$/, "");

/**
 * The start screen, in five blocks: the title race and your team (with how far to trust the
 * numbers in one line), how the race got here and the games that move it this week, the playoff
 * picture, what moved, and who the cap binds. Every figure links to where it's worked out.
 */
export default function Home() {
  const race = titleRace();
  const fav = race[0]!;
  const other = race.find((r) => r.conference !== fav.conference)!;
  const s = stories();
  const t = trust();
  const deadline = AHEAD.find((d) => d.id === "deadline");

  return (
    <div className="flex flex-col gap-3 p-3 md:gap-4 md:p-4">
      {/* 1. The finding, and the picture behind it. */}
      <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="panel flex flex-col gap-4 p-3 md:p-5">
          <div className="flex flex-col gap-2">
            <p className="label">
              {seasonLabel(SEASON.season)} · {t.perTeam} games in ·{" "}
              <Freshness asOf={SEASON.asOf} label={day(SEASON.asOf)} />
            </p>
            <h1 className="max-w-[34ch] text-hero font-semibold text-balance text-ink">
              The {fav.name} have the highest title odds: {pct(fav.title)}.
            </h1>
            <p className="max-w-[62ch] text-lead text-pretty text-body">
              The {other.name} are highest in the {other.conference}, at {pct(other.title)}.{" "}
              {s.bubble} teams are on the playoff bubble
              {deadline ? `, and the trade deadline is ${day(deadline.date)}` : ""}. The odds come
              from 10,000 simulations of the rest of the season and the playoffs.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="flex items-baseline justify-between gap-3">
              <span className="label">Title odds</span>
              <Link
                href="/lab#forecast"
                className="text-footer text-muted-foreground hover:underline"
              >
                How it&apos;s simulated
              </Link>
            </p>
            <TitleOdds rows={race} />
            <p className="text-footer text-muted-foreground">
              Accuracy on past seasons: {t.forecastAt} games in, the win forecast missed by{" "}
              {one(t.forecastMiss)} on average. Player projections missed by{" "}
              {t.playerMiss?.toFixed(2) ?? "–"} Game Score a game. Up against standard models, ours
              came first or tied in {t.firstOrTied} of {t.targets} tests.{" "}
              <Link href="/lab#forecast" className="font-semibold text-ink hover:underline">
                How often the odds were right →
              </Link>
            </p>
          </div>
        </section>

        <YourTeam cards={teamCards()} />
      </div>

      {/* 2. How the race got here, and what moves it next. */}
      <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <RaceOverSeason />
        <GamesThatMatter />
      </div>

      {/* 3. The playoff picture: the likeliest bracket, then each conference's race. */}
      <PlayoffPicture />

      {/* 4. What moved. */}
      <section aria-labelledby="moving" className="flex flex-col gap-2">
        <h2 id="moving" className="text-heading font-semibold text-ink">
          Around the league
        </h2>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {s.riser && (
            <Story
              label="Biggest riser"
              figure={`${pts(s.riser.moved)} wins`}
              tone="good"
              code={s.riser.code}
              title={`${s.riser.name}: ${s.riser.before} → ${s.riser.now} wins`}
              body={`Playing ${vsAverage(s.riser.rating)}. The roster looked ${vsAverage(s.riser.prior)}.`}
              href={`/team/${s.riser.code}`}
              cta="Their briefing"
            />
          )}
          {s.faller && (
            <Story
              label="Biggest faller"
              figure={`${pts(s.faller.moved)} wins`}
              tone="low"
              code={s.faller.code}
              title={`${s.faller.name}: ${s.faller.before} → ${s.faller.now} wins`}
              body={`Playing ${vsAverage(s.faller.rating)}. The roster looked ${vsAverage(s.faller.prior)}.`}
              href={`/team/${s.faller.code}`}
              cta="Their briefing"
            />
          )}
          <section className="panel col-span-2 flex flex-col gap-2 p-3">
            <p className="label">Lottery race</p>
            <p className="text-link font-semibold text-ink">
              {s.lottery[0]?.name}: {pct(s.lottery[0]?.first ?? 0)} to land the No. 1 pick, the
              highest.
            </p>
            <ul className="flex flex-col gap-1">
              {s.lottery.map((l) => (
                <li
                  key={l.code}
                  className="grid grid-cols-[1.25rem_5.5rem_1fr_2.75rem] items-center gap-2"
                >
                  <TeamLogo code={l.code} size={18} />
                  <span className="truncate text-link text-ink">{l.name}</span>
                  <span className="h-2.5 rounded-sm bg-slot">
                    <span
                      className="block h-2.5 rounded-r-[4px] bg-series-1"
                      style={{ width: `${(100 * l.first) / Math.max(0.01, s.lottery[0]!.first)}%` }}
                    />
                  </span>
                  <span className="text-right text-link font-semibold tabular-nums text-ink">
                    {pct(l.first)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-footer text-muted-foreground">
              Chance of landing the No. 1 pick, lottery included. Over a rookie deal, a top pick has
              been worth about {m1(s.firstPick)} more than he&apos;s paid.{" "}
              <Link href="/draft" className="font-semibold text-ink hover:underline">
                Draft board →
              </Link>
            </p>
          </section>
          {s.best && (
            <Story
              label="Highest contract value"
              figure={signed(s.best.surplus)}
              tone="good"
              code={s.best.team}
              title={`${s.best.name}, ${s.best.team}`}
              body={`That's how much more his play is worth than he's paid${s.best.thru ? ` through ${s.best.thru}` : " over his deal"}.`}
              href={`/player/${s.best.id}`}
              cta="His value by season"
              wide
            />
          )}
          {s.worst && (
            <Story
              label="Lowest contract value"
              figure={signed(s.worst.surplus)}
              tone="low"
              code={s.worst.team}
              title={`${s.worst.name}, ${s.worst.team}`}
              body={`That's how much more he's paid than his play is worth${s.worst.thru ? ` through ${s.worst.thru}` : " over his deal"}.`}
              href={`/player/${s.worst.id}`}
              cta="His value by season"
              wide
            />
          )}
        </div>
      </section>

      {/* 5. Who the cap binds. Key dates and every tool are in the sidebar (More, on a phone). */}
      <CapPressure />
    </div>
  );
}

function Story({
  label,
  figure,
  tone,
  code,
  title,
  body,
  href,
  cta,
  wide = false,
}: {
  label: string;
  figure: string;
  tone: "good" | "low";
  code: string;
  title: string;
  body: string;
  href: string;
  cta: string;
  wide?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`panel group flex flex-col gap-1.5 p-3 transition-colors hover:border-ink/30 ${wide ? "col-span-2" : ""}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="label">{label}</span>
        <TeamLogo code={code} size={20} />
      </span>
      <span
        className={`text-figure font-semibold tabular-nums ${tone === "good" ? "text-accent" : "text-low"}`}
      >
        {figure}
      </span>
      <span className="text-link font-semibold text-ink">{title}</span>
      <span className={`text-footer text-muted-foreground ${wide ? "" : "max-sm:hidden"}`}>
        {body}
      </span>
      <span className="mt-auto pt-1 text-footer font-semibold text-ink group-hover:underline">
        {cta} →
      </span>
    </Link>
  );
}

/** Title odds week by week since opening night, replayed from each week's results. */
function RaceOverSeason() {
  const r = raceOverSeason();
  const last = r.dates.length - 1;
  const opened = r.since === 0;
  return (
    <section className="panel flex flex-col gap-3 p-3 md:p-4">
      <div className="flex flex-col gap-1">
        <p className="label">How the title race got here</p>
        <h2 className="text-title font-semibold text-balance text-ink">
          {opened
            ? `The ${r.leader.name} have led since opening night: ${pct(r.leader.title[0]!)} then, ${pct(r.leader.title[last]!)} now.`
            : `The ${r.leader.name} took the lead the week of ${day(r.sinceDate)}, up from ${pct(r.leader.title[0]!)} on opening night.`}
        </h2>
        {r.climber.code !== r.leader.code && r.gain > 0.005 && (
          <p className="text-lead text-body">
            The {r.climber.name} have climbed most among the contenders: up{" "}
            {Math.round(100 * r.gain)} points since opening night.
          </p>
        )}
      </div>
      <TitleRaceChart dates={r.dates} replayed={r.replayed} lines={r.lines} />
      <p className="text-footer text-muted-foreground">
        {r.savedFrom
          ? `Saved each morning since ${day(r.savedFrom)}. Before that (shaded), `
          : "Shaded dates: "}
        we went back and ran the same forecast with only the results up to each date. It uses
        today&apos;s rosters, so a trade made since then shows up early.{" "}
        <Link href="/lab#forecast" className="font-semibold text-ink hover:underline">
          Method →
        </Link>
      </p>
    </section>
  );
}

/** This week's games that move the top-6 race most, each played out both ways. */
function GamesThatMatter() {
  const games = gamesThatMatter(4);
  const top = games[0];
  const weekday = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  const side = (code: string, win: number, odds: { win: number; loss: number }) => (
    <li className="grid grid-cols-[1.25rem_2.25rem_2.5rem_minmax(0,1fr)_4.75rem] items-center gap-2">
      <TeamLogo code={code} size={18} />
      <Link href={`/team/${code}`} className="text-link font-semibold text-ink hover:underline">
        {code}
      </Link>
      <span className="text-right text-footer tabular-nums text-muted-foreground">{pct(win)}</span>
      <span className="relative h-2 rounded-full bg-slot" aria-hidden>
        <span
          className="absolute inset-y-0 rounded-full bg-series-1/30"
          style={{ left: `${100 * odds.loss}%`, width: `${100 * (odds.win - odds.loss)}%` }}
        />
        <span
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground ring-2 ring-panel"
          style={{ left: `${100 * odds.loss}%` }}
        />
        <span
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-series-1 ring-2 ring-panel"
          style={{ left: `${100 * odds.win}%` }}
        />
      </span>
      <span className="text-right text-footer tabular-nums text-ink">
        {pct(odds.loss)} → <span className="font-semibold">{pct(odds.win)}</span>
      </span>
    </li>
  );
  return (
    <section className="panel flex flex-col gap-3 p-3 md:p-4">
      <div className="flex flex-col gap-1">
        <p className="label">Biggest games this week</p>
        <h2 className="text-title font-semibold text-balance text-ink">
          {!top
            ? "No games in the coming week."
            : games[1] && top.stakes - games[1].stakes < 0.01
              ? `${games.length} games this week each swing the top-6 race by about ${Math.round(100 * top.stakes)} points.`
              : `${top.awayName} at ${top.homeName}, ${weekday(top.date)}, has the most riding on it: the top-6 race swings ${Math.round(100 * top.stakes)} points.`}
        </h2>
      </div>
      {top && (
        <>
          <p className="grid grid-cols-[1.25rem_2.25rem_2.5rem_minmax(0,1fr)_4.75rem] gap-2 text-[0.625rem] font-semibold tracking-wide text-muted-foreground uppercase">
            <span className="col-span-2">Team</span>
            <span className="text-right">Win</span>
            <span className="flex justify-between">
              <span className="max-sm:hidden">Top-6 odds</span>
              <span className="flex items-center gap-2 normal-case tracking-normal font-normal">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-muted-foreground" /> lose
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-series-1" /> win
                </span>
              </span>
            </span>
            <span className="text-right">Lose → win</span>
          </p>
          <ol className="flex flex-col divide-y">
            {games.map((g) => (
              <li key={g.date + g.home} className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0">
                <p className="flex justify-between gap-2 text-footer text-muted-foreground">
                  <span>
                    <span className="font-semibold text-ink">{weekday(g.date)}</span> · {g.away} at{" "}
                    {g.home}
                    {g.tired && ` · ${g.tired} played the night before`}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    swings {Math.round(100 * g.stakes)} pts
                  </span>
                </p>
                <ul className="flex flex-col gap-1">
                  {side(g.away, 1 - g.homeWin, g.top6.away)}
                  {side(g.home, g.homeWin, g.top6.home)}
                </ul>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="mt-auto text-footer text-muted-foreground">
        We play out {(2000).toLocaleString("en-US")} seasons where one team wins, then the same
        seasons where the other does. The gap is what the game is worth. &ldquo;Swings&rdquo; adds
        up everyone&apos;s top-6 odds that change, rivals included. &ldquo;Win&rdquo; is each
        team&apos;s chance to win the game, counting who&apos;s hurt and who played the night
        before. Results through {day(SEASON.asOf)}.
      </p>
    </section>
  );
}

/** The likeliest bracket, with each conference's race a tab away. */
function PlayoffPicture() {
  const b = bracket();
  const c = b.closest;
  return (
    <section aria-labelledby="picture" className="panel flex flex-col gap-3 p-3 md:p-4">
      <div className="flex flex-col gap-1">
        <p id="picture" className="label">
          The playoff picture
        </p>
        <h2 className="text-title font-semibold text-balance text-ink">
          If the favorites hold, the {b.championName} meet the {b.runnerUpName} in the Finals.
        </h2>
        <p className="max-w-[70ch] text-lead text-body">
          The {b.championName} would win that series {pct(b.finalsP)} of the time, but only win it
          all from here {pct(postseasonOf(b.champion)?.title ?? 0)}, because they have to get there
          first. The closest first-round series is {c.hiSeed} {c.hi} against {c.loSeed} {c.lo},{" "}
          {pct(c.p)} to {pct(1 - c.p)}.
        </p>
      </div>
      <ViewTabs
        label="Playoff picture"
        views={[
          {
            id: "bracket",
            label: "Likeliest bracket",
            content: (
              <>
                <Bracket conferences={b.conferences} finals={b.finals} />
                <p className="text-footer text-muted-foreground">
                  Teams are seeded by forecast wins, and the favorite wins every series. The better
                  seed gets home court. This is only one way it could go; for the real odds, see the
                  title table and the two races.
                </p>
              </>
            ),
          },
          { id: "west", label: "West race", content: <Race conference="West" /> },
          { id: "east", label: "East race", content: <Race conference="East" /> },
        ]}
      />
    </section>
  );
}

/** One conference in seed order: each team's final-wins range, top-6 and title odds. */
function Race({ conference }: { conference: string }) {
  const rows = conferenceTable(conference);
  const leader = rows.toSorted(
    (a, b) => (b.forecast.seeds[0] ?? 0) - (a.forecast.seeds[0] ?? 0),
  )[0];
  return (
    <Panel
      title={`${conference} race`}
      action={
        leader && (
          <span className="text-footer text-muted-foreground">
            {leader.code} {pct(leader.forecast.seeds[0] ?? 0)} for the 1 seed
          </span>
        )
      }
      bodyClass="overflow-x-auto"
    >
      <table className="dt">
        <thead>
          <tr>
            <Th tip="Seed today, then the team. Click a team for its briefing.">Team</Th>
            <Th num tip="Wins and losses so far.">
              W–L
            </Th>
            <Th
              className="w-2/5"
              tip="Final wins across 10,000 simulated seasons. Darker bar: likely range (middle half). Lighter: 8 in 10. Tick and number: median."
            >
              Forecast wins
            </Th>
            <Th num term="top6">
              Top 6
            </Th>
            <Th
              num
              tip="How often they win the title when we play out the season and the playoffs."
            >
              Title
            </Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={r.code}
              className={i === 6 || i === 10 ? "border-t-2 border-t-ink/25" : undefined}
            >
              <td>
                <Link
                  href={`/team/${r.code}`}
                  className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                >
                  <span className="w-4 text-right font-normal tabular-nums text-muted-foreground">
                    {i + 1}
                  </span>
                  <TeamLogo code={r.code} />
                  {r.code}
                </Link>
              </td>
              <td className="num whitespace-nowrap">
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
              <td className="num">{pct(postseasonOf(r.code)?.title ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t px-2.5 py-1.5 text-footer text-muted-foreground">
        The lines mark the top-6 and play-in cutoffs. On each bar, the dark part is where half the
        seasons land, the light part is 8 in 10, and the tick is the middle.{" "}
        <Link href="/lab#forecast" className="underline">
          Method and track record
        </Link>
      </p>
    </Panel>
  );
}

/** Who the aprons bind: the teams over each line, heaviest first. */
function CapPressure() {
  const y = LEAGUE_YEARS[0]!;
  const bands = [
    {
      label: "Over the 2nd apron",
      note: "no combining salaries or sending cash",
      teams: TEAMS.filter((t) => t.payroll > y.secondApron),
    },
    {
      label: "Over the 1st apron",
      note: "can't take back more than they send",
      teams: TEAMS.filter((t) => t.payroll > y.firstApron && t.payroll <= y.secondApron),
    },
    {
      label: "Over the tax",
      note: "taxed on every dollar over",
      teams: TEAMS.filter((t) => t.payroll > y.taxLevel && t.payroll <= y.firstApron),
    },
    {
      label: "Cap room",
      note: "can just add players",
      teams: TEAMS.filter((t) => t.payroll <= y.salaryCap),
    },
  ];
  const aprons = bands[0]!.teams.length + bands[1]!.teams.length;
  return (
    <Panel
      title={`Who's squeezed by the cap: ${aprons} teams over an apron`}
      bodyClass="grid divide-y sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-4"
    >
      {bands.map((b) => (
        <div key={b.label} className="flex flex-col gap-1 px-3 py-2 sm:border-b xl:border-b-0">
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
                  className="inline-flex items-center gap-1 rounded-sm border px-1 py-0.5 text-[0.625rem] leading-4 font-semibold text-ink transition-colors hover:bg-slot"
                >
                  <TeamLogo code={t.code} size={12} />
                  {t.code}
                </Link>
              ))}
          </p>
        </div>
      ))}
      <p className="col-span-full border-t px-3 py-2 text-footer text-muted-foreground">
        {seasonLabel(SEASON.season)} payroll against the cap (${one(y.salaryCap / 1e6)}M), tax ($
        {one(y.taxLevel / 1e6)}M) and aprons (${one(y.firstApron / 1e6)}M, $
        {one(y.secondApron / 1e6)}M). Rules: CBA Art. VII.
      </p>
    </Panel>
  );
}
