import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DaysTo } from "@/components/countdown";
import { RangeBar, SeedOdds, WinsDistribution } from "@/components/forecast";
import { Th, Tip } from "@/components/tip";
import { WhatIf } from "@/components/what-if";
import { PlayerName } from "@/components/player-name";
import { TeamRail, Workspace } from "@/components/team-rail";
import { m1, one, Panel, signed, Stat } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import { briefingOf, pct, pts, type Item, type Tone } from "@/lib/briefing";
import { seasonLabel } from "@/lib/players";
import { ordinal } from "@/lib/ranks";
import {
  BACKTEST,
  conferenceTable,
  DRIFT,
  GAME_SPREAD,
  HOME_EDGE,
  PER_GS,
  REPLAY_SEASONS,
  SEASON,
} from "@/lib/season";
import { draftSummary, portfolio } from "@/lib/draft";
import { SEASON_INPUTS } from "@/lib/season-inputs";
import { dateOf, MOVE_POINTS, PHASE, strategyOf, TODAY } from "@/lib/timing";

export async function generateMetadata({ params }: PageProps<"/team/[code]">): Promise<Metadata> {
  const b = briefingOf((await params).code);
  return { title: b ? `${b.name} briefing · Front Office` : "Team not found" };
}

const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** The executive briefing: where the team stands, where it's headed and why, what to decide. */
export default async function Briefing({ params }: PageProps<"/team/[code]">) {
  const b = briefingOf((await params).code);
  if (!b) notFound();
  const { code, view: v, now, forecast: f } = b;
  const gp = now.wins + now.losses;
  const payroll = v.outlook[0]!.teamSalary;
  const binding = v.lines.find((l) => l.over > 0);
  const tax = v.lines.find((l) => l.line === "tax")!;
  const at20 = BACKTEST.find((r) => r.at === 20)!;
  const s = strategyOf(code);
  const near = BACKTEST.reduce((best, r) =>
    Math.abs(r.at - gp) < Math.abs(best.at - gp) ? r : best,
  );
  const picks = draftSummary(code);
  const pickRank = portfolio().findIndex((p) => p.code === code) + 1;

  return (
    <Workspace rail={<TeamRail v={v} />}>
      <section className="panel flex flex-col gap-1.5 p-3 md:p-4">
        <p className="label">
          Briefing · {seasonLabel(SEASON.season)} · results through {day(SEASON.asOf)}
        </p>
        <h2 className="text-lead font-semibold text-ink">{b.headline}</h2>
        <p className="text-link text-ink">{b.outlook}</p>
        <p className="text-footer text-muted-foreground">{b.why}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 border-t pt-2 text-footer text-body">
          <span className="font-semibold text-ink">
            {PHASE.label} · trade deadline{" "}
            <DaysTo date={dateOf("deadline").date} fallback={TODAY} />.
          </span>
          <span>{s.play}</span>
          <Link href={`/team/${code}/calendar`} className="font-semibold text-ink underline">
            Calendar →
          </Link>
        </p>
      </section>

      {/* On a phone the team header already shows record, forecast, top 6 and payroll. */}
      <div className="panel grid grid-cols-2 gap-x-4 gap-y-3 p-3 sm:grid-cols-4 xl:grid-cols-7 [&>.dup]:max-sm:hidden">
        <Stat
          className="dup"
          label="Record"
          value={`${now.wins}–${now.losses}`}
          sub={`${ordinal(b.seedNow)} ${now.conference} · ${gp} of 82`}
        />
        <Stat
          className="dup"
          label={<Tip term="forecastWins">Forecast wins</Tip>}
          value={f.p50}
          sub={`likely ${f.p25}–${f.p75} · 80% ${f.p10}–${f.p90}`}
        />
        <Stat
          className="dup"
          label={<Tip term="top6">Top-6 seed</Tip>}
          value={pct(f.playoff)}
          sub={`play-in ${pct(f.playIn)} · out ${pct(f.miss)}`}
          tone={f.playoff >= 0.5 ? "good" : f.playoff + f.playIn < 0.15 ? "low" : undefined}
        />
        <Stat
          label={<Tip term="strength">Strength</Tip>}
          value={pts(now.strength.mean)}
          sub={`${ordinal(b.strengthRank)} of 30 · pts/game vs avg`}
        />
        <Stat
          className="dup"
          label="Payroll"
          value={m1(payroll)}
          sub={
            binding
              ? `${m1(binding.over)} over ${binding.name}`
              : `${m1(tax.amount - payroll)} under the tax`
          }
          tone={binding && binding.line !== "tax" ? "low" : undefined}
        />
        <Stat
          label={
            <Tip tip="Add up what every player is worth, take away what they're paid, over every season left on their deals. A minus means the team is paying more than the play is worth.">
              Contract value
            </Tip>
          }
          value={signed(v.summary.surplus)}
          sub="worth minus pay, all deals"
          tone={v.summary.surplus < 0 ? "low" : "good"}
        />
        <Stat
          label={<Tip term="draftCapital">Draft capital</Tip>}
          value={
            <Link href={`/team/${code}/draft`} className="hover:underline">
              {m1(picks.value)}
            </Link>
          }
          sub={`No. ${pickRank} of 30 · ${picks.firsts.toFixed(1)} firsts`}
        />
      </div>

      <ViewTabs
        label="Briefing views"
        views={[
          {
            id: "decide",
            label: "Decisions",
            content: (
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                <Panel title="What needs a decision" bodyClass="divide-y">
                  {b.items.map((it) => (
                    <Decision key={it.title} item={it} />
                  ))}
                </Panel>
                <Panel
                  title="Upgrade targets"
                  action={
                    <span className="text-footer text-muted-foreground">
                      above your 8th man ({one(v.bar)} GS)
                    </span>
                  }
                  bodyClass="flex flex-col gap-2 p-3 text-link"
                >
                  <p className="text-footer text-muted-foreground">
                    Players on other teams who project better than your 8th man, best contracts
                    first. Each extra point of Game Score makes you about {one(PER_GS)} points a
                    game better, and a full point a game from here is worth about{" "}
                    {one(b.value.wins)} wins.
                  </p>
                  <ul className="divide-y rounded-sm border">
                    {v.targets.slice(0, 5).map((p) => (
                      <li
                        key={p.key}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                      >
                        <span className="min-w-0">
                          <PlayerName card={p} />{" "}
                          <span className="text-footer text-muted-foreground">
                            {p.team} · proj {one(p.gs)} GS · {m1(p.salary)}
                          </span>
                        </span>
                        <Link
                          href={`/team/${code}/trade?with=${p.team}&get=${encodeURIComponent(p.key)}`}
                          className="shrink-0 text-footer font-semibold text-ink underline"
                        >
                          Test it →
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
            ),
          },
          {
            id: "forecast",
            label: "Forecast",
            content: (
              <>
                <Panel
                  title="Season forecast"
                  action={
                    <span className="text-footer text-muted-foreground">
                      10,000 seasons from today
                    </span>
                  }
                  bodyClass="flex flex-col gap-3 p-3"
                >
                  <WinsDistribution t={f} preseason={b.preseason.p50} />
                  <SeedOdds seeds={f.seeds} />
                  <p className="text-footer text-muted-foreground">
                    Half the seasons land in the darkest bars and 8 in 10 in the lighter ones. The
                    triangle is what we expected before the season ({b.preseason.p50}). Replayed on{" "}
                    {REPLAY_SEASONS.length} past seasons from {near.at} games in, final wins missed
                    by {one(near.model)} on average and 8-in-10 ranges held {pct(near.coverage)} of
                    the time.{" "}
                    <Link href="/lab#forecast" className="underline">
                      How it&apos;s checked
                    </Link>
                  </p>
                </Panel>
                <Panel
                  title="Where the forecast comes from"
                  bodyClass="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-4"
                >
                  <Why
                    label={<Tip term="roster">Roster projection</Tip>}
                    value={pts(now.prior.mean)}
                    detail={`The best eight players' projected Game Scores, plus how good the team was last season. It's usually within ${one(now.prior.sd)} points a game.`}
                  />
                  <Why
                    label={<Tip term="srs">{`Results, ${gp} games`}</Tip>}
                    value={pts(now.rating)}
                    detail={`Point margin per game adjusted for opponents and home court (Simple Rating System). One game swings ±${one(GAME_SPREAD)}.`}
                  />
                  <Why
                    label={<Tip term="weight">Blend</Tip>}
                    value={`${pts(now.strength.mean)} ± ${one(now.strength.sd)}`}
                    detail={`${pct(now.weight)} results, ${pct(1 - now.weight)} roster. Teams still change by spring, usually by up to ${one(DRIFT)} points a game.`}
                  />
                  <Why
                    label={
                      <Tip tip="Games left and how strong those opponents are, against the league average. Already in the forecast.">
                        Schedule left
                      </Tip>
                    }
                    value={`${f.remaining} games`}
                    detail={`Opponents average ${pts(now.schedule)} (${ordinal(b.scheduleRank)} hardest). Home court is worth ${one(HOME_EDGE)} points.`}
                  />
                </Panel>
              </>
            ),
          },
          {
            id: "whatif",
            label: "What if",
            content: (
              <Panel
                title="What if"
                action={
                  <span className="text-footer text-muted-foreground">
                    rest of season, 2,000 runs, live
                  </span>
                }
                bodyClass="p-3"
              >
                <WhatIf code={code} season={SEASON_INPUTS} starts={MOVE_POINTS} />
              </Panel>
            ),
          },
          {
            id: "race",
            label: `${now.conference} race`,
            content: (
              <Panel title={`${now.conference} race`} bodyClass="overflow-x-auto">
                <table className="dt">
                  <thead>
                    <tr>
                      <Th num tip="Seed today: by record within the conference.">
                        #
                      </Th>
                      <Th tip="Click a team for its briefing.">Team</Th>
                      <Th num tip="Wins and losses so far.">
                        W–L
                      </Th>
                      <Th
                        className="w-1/3"
                        tip="Final wins across 10,000 simulated seasons. Darker: likely range (middle half). Lighter: 8 in 10. Tick and number: median."
                      >
                        Final wins
                      </Th>
                      <Th num term="top6">
                        Top 6
                      </Th>
                      <Th num term="playIn">
                        Play-in
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {conferenceTable(now.conference).map((r, i) => (
                      <tr
                        key={r.code}
                        className={r.code === code ? "bg-accent-soft font-semibold" : undefined}
                      >
                        <td className="num">{i + 1}</td>
                        <td>
                          <Link href={`/team/${r.code}`} className="hover:underline">
                            {r.code}
                          </Link>
                        </td>
                        <td className="num">
                          {r.wins}–{r.losses}
                        </td>
                        <td>
                          <span className="flex items-center gap-2">
                            <RangeBar t={r.forecast} />
                            <span className="w-6 text-right tabular-nums">{r.forecast.p50}</span>
                          </span>
                        </td>
                        <td className="num">{pct(r.forecast.playoff)}</td>
                        <td className="num">{pct(r.forecast.playIn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            ),
          },
        ]}
      />

      <div className="grid gap-3">
        <Panel title="Go deeper" bodyClass="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-5">
          {[
            {
              href: `/team/${code}/roster`,
              title: "Roster & rotation",
              text: "Who plays, how each projects, who's hurt, contracts by player.",
            },
            {
              href: `/team/${code}/cap`,
              title: "Cap & options",
              text: "Every contract by season and the cheapest ways under each line.",
            },
            {
              href: `/team/${code}/trade`,
              title: "Trade lab",
              text: "Build a deal: is it legal, does it make you better this season, what it costs later.",
            },
            {
              href: `/team/${code}/calendar`,
              title: "Calendar",
              text: "Days to each deadline, what each date changes here, and when a move pays off most.",
            },
            {
              href: "/lab",
              title: "Model lab",
              text: `How the forecast works and how often it's right: a ${one(at20.model)}-win miss 20 games in.`,
            },
          ].map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="group flex flex-col gap-0.5 bg-panel p-3 hover:bg-slot"
            >
              <span className="text-link font-semibold text-ink group-hover:underline">
                {a.title} →
              </span>
              <span className="text-footer text-muted-foreground">{a.text}</span>
            </Link>
          ))}
        </Panel>
      </div>
    </Workspace>
  );
}

const TONE: Record<Tone, { label: string; className: string }> = {
  act: { label: "Act", className: "border-accent/40 bg-accent-soft text-accent" },
  watch: { label: "Watch", className: "border-low/40 bg-low-soft text-low" },
  note: { label: "Note", className: "border-border text-muted-foreground" },
};

function Decision({ item }: { item: Item }) {
  const t = TONE[item.tone];
  return (
    <div className="flex gap-2.5 px-3 py-2.5">
      <span className={`chip h-fit shrink-0 ${t.className}`}>{t.label}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-link font-semibold text-ink">{item.title}</p>
        <p className="text-footer text-body">{item.detail}</p>
      </div>
      {item.href && (
        <Link
          href={item.href}
          className="h-fit shrink-0 text-footer font-semibold text-ink underline"
        >
          {item.cta ?? "Open"}
        </Link>
      )}
    </div>
  );
}

function Why({ label, value, detail }: { label: React.ReactNode; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-0.5 bg-panel p-3">
      <span className="label">{label}</span>
      <span className="text-stat font-semibold tabular-nums text-ink">{value}</span>
      <span className="text-footer text-muted-foreground">{detail}</span>
    </div>
  );
}
