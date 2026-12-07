import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RangeBar, SeedOdds, WinsDistribution } from "@/components/forecast";
import { PlayerName } from "@/components/player-name";
import { TeamRail, Workspace } from "@/components/team-rail";
import { m1, one, Panel, signed, Stat } from "@/components/ui";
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
  SEASON,
} from "@/lib/season";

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
  const near = BACKTEST.reduce((best, r) =>
    Math.abs(r.at - gp) < Math.abs(best.at - gp) ? r : best,
  );

  return (
    <Workspace rail={<TeamRail v={v} />}>
      <section className="panel flex flex-col gap-1.5 p-3 md:p-4">
        <p className="label">
          Briefing · {seasonLabel(SEASON.season)} · results through {day(SEASON.asOf)}
        </p>
        <h2 className="text-lead font-semibold text-ink">{b.headline}</h2>
        <p className="text-link text-ink">{b.outlook}</p>
        <p className="text-footer text-muted-foreground">{b.why}</p>
      </section>

      <div className="panel grid grid-cols-2 gap-x-4 gap-y-3 p-3 sm:grid-cols-3 xl:grid-cols-6">
        <Stat
          label="Record"
          value={`${now.wins}–${now.losses}`}
          sub={`${ordinal(b.seedNow)} ${now.conference} · ${gp} of 82`}
        />
        <Stat
          label="Forecast wins"
          value={f.p50}
          sub={`likely ${f.p25}–${f.p75} · 80% ${f.p10}–${f.p90}`}
        />
        <Stat
          label="Top-6 seed"
          value={pct(f.playoff)}
          sub={`play-in ${pct(f.playIn)} · out ${pct(f.miss)}`}
          tone={f.playoff >= 0.5 ? "good" : f.playoff + f.playIn < 0.15 ? "low" : undefined}
        />
        <Stat
          label="Strength"
          value={pts(now.strength.mean)}
          sub={`${ordinal(b.strengthRank)} of 30 · pts/game vs avg`}
        />
        <Stat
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
          label="Contract value"
          value={signed(v.summary.surplus)}
          sub="worth minus pay, all deals"
          tone={v.summary.surplus < 0 ? "low" : "good"}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Panel title="What needs a decision" bodyClass="divide-y">
          {b.items.map((it) => (
            <Decision key={it.title} item={it} />
          ))}
        </Panel>

        <Panel
          title="Season forecast"
          action={
            <span className="text-footer text-muted-foreground">10,000 seasons from today</span>
          }
          bodyClass="flex flex-col gap-3 p-3"
        >
          <WinsDistribution t={f} preseason={b.preseason.p50} />
          <SeedOdds seeds={f.seeds} />
          <p className="text-footer text-muted-foreground">
            Darkest bars: the likely range (half of seasons). Lighter: 8 in 10. Triangle: the
            preseason roster projection ({b.preseason.p50}). Replayed on six past seasons from{" "}
            {near.at} games in, final wins missed by {one(near.model)} on average and 8-in-10 ranges
            held {pct(near.coverage)} of the time.{" "}
            <Link href="/lab#forecast" className="underline">
              How it&apos;s checked
            </Link>
          </p>
        </Panel>
      </div>

      <Panel
        title="Where the forecast comes from"
        bodyClass="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-4"
      >
        <Why
          label="Roster projection"
          value={pts(now.prior.mean)}
          detail={`Top 8 players' projected Game Score plus last season's rating, fitted on past seasons. Misses by ±${one(now.prior.sd)} a game.`}
        />
        <Why
          label={`Results, ${gp} games`}
          value={pts(now.rating)}
          detail={`Point margin per game adjusted for opponents and home court (Simple Rating System). One game swings ±${one(GAME_SPREAD)}.`}
        />
        <Why
          label="Blend"
          value={`${pts(now.strength.mean)} ± ${one(now.strength.sd)}`}
          detail={`${pct(now.weight)} results, ${pct(1 - now.weight)} roster, each weighted by how far it can be trusted. Strength still drifts ±${one(DRIFT)} by spring (injuries, trades).`}
        />
        <Why
          label="Schedule left"
          value={`${f.remaining} games`}
          detail={`Opponents average ${pts(now.schedule)} (${ordinal(b.scheduleRank)} hardest). Home court is worth ${one(HOME_EDGE)} points.`}
        />
      </Panel>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="What would move it" bodyClass="flex flex-col gap-2 p-3 text-link">
          <p>
            Each point of strength added for the rest of the season is worth about{" "}
            <strong className="tabular-nums">{pts(b.value.wins)} wins</strong> and{" "}
            <strong className="tabular-nums">{pts(100 * b.value.playoff)} points</strong> of top-6
            odds. A rotation player who projects 1 Game Score better adds {one(PER_GS)} points of
            strength.
          </p>
          <p className="text-footer text-muted-foreground">
            Upgrade targets: players who project above your 8th man ({one(v.bar)} Game Score), best
            contract value first.
          </p>
          <ul className="divide-y rounded-sm border">
            {v.targets.slice(0, 4).map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="min-w-0">
                  <PlayerName card={p} />{" "}
                  <span className="text-footer text-muted-foreground">
                    {p.team} · proj {one(p.gs)} · {m1(p.salary)}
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

        <Panel title="Go deeper" bodyClass="grid gap-px bg-border sm:grid-cols-2">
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

      <Panel title={`${now.conference} race`} bodyClass="overflow-x-auto">
        <table className="dt">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Team</th>
              <th className="num">W–L</th>
              <th className="w-1/3">Final wins</th>
              <th className="num">Top 6</th>
              <th className="num">Play-in</th>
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

function Why({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-0.5 bg-panel p-3">
      <span className="label">{label}</span>
      <span className="text-stat font-semibold tabular-nums text-ink">{value}</span>
      <span className="text-footer text-muted-foreground">{detail}</span>
    </div>
  );
}
