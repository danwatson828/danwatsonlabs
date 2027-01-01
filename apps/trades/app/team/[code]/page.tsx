import { nowGs } from "@/lib/now-gs";
import type { Metadata } from "next";
import Link from "next/link";
import { SkillChips } from "@/components/skill-chips";
import { NEED_RANK, SKILLS } from "@/lib/fit-player";
import { teamSkillRanks } from "@/lib/team-fit";
import { SELLER_TOP6, upgradeTargets } from "@/lib/targets";
import { notFound } from "next/navigation";
import { DaysTo } from "@/components/countdown";
import { RangeBar, SeedOdds, WinsDistribution } from "@/components/forecast";
import { Th, Tip } from "@/components/tip";
import { WhatIf } from "@/components/what-if";
import { MIDSEASON_SHARE } from "@dwl/player-model/fit";
import { PlayerName } from "@/components/player-name";
import { TeamRail, Workspace } from "@/components/team-rail";
import { m1, one, Panel, signed, Stat } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import { briefingOf, pct, pts, type Item, type Tone } from "@/lib/briefing";
import { TEAMS } from "@/lib/league";
import { profileOf } from "@/lib/profiles";
import { ordinal } from "@/lib/ranks";
import {
  BACKTEST,
  conferenceTable,
  DRIFT,
  GAME_SPREAD,
  BACK_TO_BACKS,
  HOME_EDGE,
  REPLAY_SEASONS,
  SEASON,
} from "@/lib/season";
import { draftSummary, portfolio } from "@/lib/draft";
import { SEASON_INPUTS } from "@/lib/season-inputs";
import { dateOf, MOVE_POINTS, PHASE, strategyOf, TODAY, TRADES_CLOSED } from "@/lib/timing";

export async function generateMetadata({ params }: PageProps<"/team/[code]">): Promise<Metadata> {
  const b = briefingOf((await params).code);
  return { title: b ? `${b.name} briefing · Front Office` : "Team not found" };
}

/** A note beside a hurt player's name: wins added assume he's healthy. */
function OutUntil({ id }: { id?: number }) {
  const injury = id === undefined ? undefined : profileOf(id)?.injury;
  if (injury?.status !== "Out") return null;
  return (
    <span className="block text-footer text-low">
      Out{injury.returnDate ? `, est. back ${day(injury.returnDate)}` : ""}
    </span>
  );
}

/** Items shown before "more": a phone screen's worth. */
const SHOWN = 3;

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
  const skills = teamSkillRanks(code);
  const targets = upgradeTargets(code);
  const needs = SKILLS.filter((k) => skills[k] >= NEED_RANK);
  const gp = now.wins + now.losses;
  const at20 = BACKTEST.find((r) => r.at === 20)!;
  const s = strategyOf(code);
  const near = BACKTEST.reduce((best, r) =>
    Math.abs(r.at - gp) < Math.abs(best.at - gp) ? r : best,
  );
  const picks = draftSummary(code);
  const surplusRank = TEAMS.filter((t) => t.surplus > v.summary.surplus).length + 1;
  const [first, ...rest] = b.items;
  const pickRank = portfolio().findIndex((p) => p.code === code) + 1;

  return (
    <Workspace rail={<TeamRail v={v} />}>
      {/* The one thing to do first, then the rest of the list. Stats and charts come after. */}
      <section className="panel" aria-labelledby="first">
        <div className="flex flex-col gap-2 p-3 md:p-4">
          <p className="label">
            {first!.tone === "act" ? "Top item" : "Season outlook"} · results through{" "}
            {day(SEASON.asOf)}
          </p>
          <h2 id="first" className="text-title font-semibold text-balance text-ink">
            {first!.title}
          </h2>
          <p className="max-w-[70ch] text-lead text-body">{first!.detail}</p>
          {first!.href && (
            <Link
              href={first!.href}
              className="mt-1 inline-flex min-h-10 items-center self-start rounded bg-ink px-4 text-link font-semibold text-background hover:opacity-90"
            >
              {first!.cta ?? "Open"}
            </Link>
          )}
        </div>
        {rest.length > 0 && (
          <div className="border-t">
            <h3 className="label px-3 pt-2.5 md:px-4">Also on the list</h3>
            <div className="divide-y md:px-1">
              {rest.slice(0, SHOWN).map((it) => (
                <Decision key={it.title} item={it} />
              ))}
            </div>
            {rest.length > SHOWN && (
              <details className="border-t md:px-1">
                <summary className="cursor-pointer px-3 py-2.5 text-link font-semibold text-ink">
                  {rest.length - SHOWN} more
                </summary>
                <div className="divide-y border-t">
                  {rest.slice(SHOWN).map((it) => (
                    <Decision key={it.title} item={it} />
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </section>

      <section className="panel flex flex-col gap-1.5 p-3 md:p-4">
        <p className="label">Current position</p>
        <h2 className="text-lead font-semibold text-ink">{b.headline}</h2>
        <p className="text-link text-ink">{b.outlook}</p>
        <p className="text-footer text-muted-foreground">{b.why}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 border-t pt-2 text-footer text-body">
          <span className="font-semibold text-ink">
            {TRADES_CLOSED ? (
              "The trade deadline has passed."
            ) : (
              <>
                {PHASE.label}, <DaysTo date={dateOf("deadline").date} fallback={TODAY} /> to the
                deadline.
              </>
            )}
          </span>
          <span>{s.play}</span>
          <Link href={`/team/${code}/calendar`} className="font-semibold text-ink underline">
            Calendar →
          </Link>
        </p>
      </section>

      {/* The team header already shows record, forecast, top 6 and payroll. */}
      <div className="panel grid grid-cols-2 gap-x-4 gap-y-3 p-3 sm:grid-cols-3">
        <Stat
          label={<Tip term="strength">Strength</Tip>}
          value={pts(now.strength.mean)}
          sub={`${ordinal(b.strengthRank)} of 30 · pts/game vs avg`}
        />
        <Stat
          label={
            <Tip tip="Add up what every player is worth, take away what they're paid, over every season left on their deals, up to five. A minus means the team is paying more than the play is worth. Most teams are below zero, because long deals outlast a player's best years, so compare the rank.">
              Contract value
            </Tip>
          }
          value={signed(v.summary.surplus)}
          sub={`No. ${surplusRank} of 30 · worth minus pay`}
          tone={surplusRank <= 10 ? "good" : surplusRank > 20 ? "low" : undefined}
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
                    detail={`Opponents average ${pts(now.schedule)} (${ordinal(b.scheduleRank)} hardest), with ${BACK_TO_BACKS.get(code)} back-to-backs left. Home court is worth ${one(HOME_EDGE)} points.`}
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
            id: "targets",
            label: "Upgrades",
            content: (
              <Panel
                title="Upgrade targets"
                action={
                  <span className="text-footer text-muted-foreground">
                    better than the 8th man ({one(v.bar)} GS)
                  </span>
                }
                bodyClass="overflow-x-auto"
              >
                {targets.length ? (
                  <table className="dt">
                    <thead>
                      <tr>
                        <Th>Get</Th>
                        <Th
                          num
                          tip="Change in wins over 82 games after the whole deal, everyone healthy."
                        >
                          Net wins
                        </Th>
                        <Th tip="The one or two players that leave this team with the most wins, with salaries that work and contract values close.">
                          Send
                        </Th>
                        <Th num term="currentGs">
                          Current GS
                        </Th>
                        <Th num tip="Salary this season.">
                          Salary
                        </Th>
                        <Th tip="Skills well above the average rotation player. Green: a skill this team ranks 21st or lower in.">
                          Strengths
                        </Th>
                        <Th tip="Opens this deal in the trade lab.">Deal</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {targets.map(({ card: p, send, wins }) => (
                        <tr key={p.key}>
                          <td className="whitespace-nowrap">
                            <PlayerName card={p} />{" "}
                            <span className="text-footer text-muted-foreground">{p.team}</span>
                            <OutUntil id={p.id} />
                          </td>
                          <td className="num text-accent">+{one(wins)}</td>
                          <td className="whitespace-nowrap">
                            {send.map((c) => c.name).join(", ")}
                          </td>
                          <td className="num">{one(nowGs(p))}</td>
                          <td className="num">{m1(p.salary)}</td>
                          <td>
                            <SkillChips card={p} needs={needs} />
                          </td>
                          <td>
                            <Link
                              href={`/team/${code}/trade?${new URLSearchParams([
                                ["with", p.team],
                                ...send.map((c) => ["send", c.key]),
                                ["get", p.key],
                              ])}`}
                              className="whitespace-nowrap font-semibold text-ink underline"
                            >
                              Test it →
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="p-3 text-link text-muted-foreground">
                    No deal of one or two players for one meets these limits.
                  </p>
                )}
                <p className="border-t px-3 py-2 text-footer text-muted-foreground">
                  {TRADES_CLOSED &&
                    "The deadline has passed, so none of these can happen until after the season. "}
                  The best legal deal for each player on a team with under{" "}
                  {Math.round(SELLER_TOP6 * 100)}% top-6 odds, sending one or two players. Contract
                  values are within {m1(SEASON_INPUTS.topPick)}, what a No. 1 pick is worth. Some
                  deals need a team to open a roster spot first. Net wins are for a full season:
                  after midseason trades, teams have got about {Math.round(100 * MIDSEASON_SHARE)}%
                  of it that year.
                </p>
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
              text: "What each player adds to this team, team skills, injuries and contracts.",
            },
            {
              href: `/team/${code}/cap`,
              title: "Cap & options",
              text: "Every contract by season and the cheapest ways under each line.",
            },
            {
              href: `/team/${code}/trade`,
              title: "Trade lab",
              text: "Build a deal and see if it’s legal, the wins it adds or loses, and what it costs later.",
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
    <div className="flex gap-2.5 px-3 py-2.5 max-sm:flex-wrap">
      <span className={`chip h-fit w-12 shrink-0 justify-center text-center ${t.className}`}>
        {t.label}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-link font-semibold text-ink">{item.title}</p>
        <p className="text-footer text-body">{item.detail}</p>
      </div>
      {item.href && (
        <Link
          href={item.href}
          className="h-fit shrink-0 text-footer font-semibold text-ink underline max-sm:basis-full max-sm:py-1 max-sm:pl-14"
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
