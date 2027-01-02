"use client";

import { useEffect, useState, type ReactNode } from "react";
import { simulateDrafts, type Carryover, type SeasonRun } from "@dwl/player-model/draft";
import {
  simulateRest,
  winProbability,
  winSpread,
  type Absence,
  type Strength,
} from "@dwl/player-model/season";
import { Th, Tip } from "@/components/tip";
import { TradeImpact, type SideImpact } from "@/components/trade-impact";
import type { SeasonInputs } from "@/components/trade-builder";
import { m1, signed } from "@/components/ui";
import {
  holderOf,
  ownPick,
  repricePick,
  type DealPick,
  type PicksData,
  type SlotOdds,
} from "@/lib/deal-picks";

/**
 * Simulate a deal: the rest of this season and every draft through the last pick year, with and
 * without it, on the same draws. The user picks how many seasons and can re-roll the draws. The
 * models are player-model's (simulateRest, simulateDrafts); this wires the deal into them.
 */

/** What the browser needs to replay the drafts: how records carry over, and roster ages. */
export interface DraftInputs {
  carryover: Carryover[];
  /** Each team's roster experience this season and its minutes, in `SeasonInputs.teams` order. */
  experience: { years: number; minutes: number }[];
  years: number[];
}

const RUN_CHOICES = [1000, 2000, 5000, 10000];
/** Drafts close enough for a deal's strength change to show; later ones are near coin flips. */
const SHOWN_DRAFTS = 4;

interface Outcome {
  ms: number;
  runs: number;
  draw: number;
  sides: SideImpact[];
  before: SlotOdds;
  after: SlotOdds;
}

function run(
  me: string,
  partner: string,
  season: SeasonInputs,
  drafts: DraftInputs,
  sides: Record<string, SideImpact["shift"]>,
  absences: Absence[],
  years: Record<string, number>,
  curve: number[],
  runs: number,
  draw: number,
): Outcome {
  const t0 = performance.now();
  const seed = season.seed + draw;
  const shift: Record<string, Strength> = sides;
  const play = (hurt: Absence[], s?: Record<string, Strength>) => {
    const out: SeasonRun[] = [];
    const f = simulateRest(season.teams, season.fixtures, season.model, {
      runs,
      seed,
      played: season.played,
      absences: hurt,
      shift: s,
      onRun: (r) => out.push({ wins: [...r.wins], place: [...r.place], strength: [...r.strength] }),
    });
    return { f, runs: out };
  };
  const base = play(season.absences);
  const after = play(absences, shift);
  // Made at the deadline: who's out as things stand until then, and as the deal leaves it after.
  const swap = season.afterDeadline;
  const lateOut = [
    ...season.absences.map((a) => ({ ...a, until: a.until < swap ? a.until : swap })),
    ...absences.map((a) => ({ ...a, from: swap })),
  ];
  const late = simulateRest(season.teams, season.fixtures, season.model, {
    runs,
    seed,
    played: season.played,
    absences: lateOut,
    shift,
    shiftFrom: swap,
  });
  const playIn = (h: number, a: number) =>
    winProbability(h, a, season.model.edge, winSpread(season.model));
  const value = (slot: number) => curve[slot - 1] ?? 0;
  const draft = (r: SeasonRun[], exp: number[]) =>
    simulateDrafts({
      teams: season.teams,
      season: r,
      carryover: drafts.carryover,
      experience: exp,
      years: drafts.years,
      picks: [],
      value,
      playIn,
      seed,
    }).slotOdds;
  const expBefore = drafts.experience.map((e) => e.years);
  const expAfter = season.teams.map((t, i) => years[t.code] ?? expBefore[i]!);
  const find = (f: typeof base.f, code: string) => f.teams.find((t) => t.code === code)!;
  return {
    ms: performance.now() - t0,
    runs,
    draw,
    sides: [me, partner].map((code) => ({
      code,
      shift: sides[code]!,
      before: find(base.f, code),
      after: find(after.f, code),
      atDeadline: find(late, code),
    })),
    before: draft(base.runs, expBefore),
    after: draft(after.runs, expAfter),
  };
}

export function DealSim({
  me,
  partner,
  season,
  drafts,
  shifts,
  absences,
  years,
  picks,
  dealPicks,
  active,
  children,
}: {
  me: string;
  partner: string;
  season: SeasonInputs;
  drafts: DraftInputs;
  /** Each team's strength change from its top 8. */
  shifts: Record<string, SideImpact["shift"]>;
  /** Who's out across the league once the deal is done. */
  absences: Absence[];
  /** Each team's roster experience after the deal. */
  years: Record<string, number>;
  picks: PicksData | null;
  dealPicks: DealPick[];
  /** Only run while it's on screen. */
  active: boolean;
  /** Shown between the win change and the picks. */
  children?: ReactNode;
}) {
  const [runs, setRuns] = useState(2000);
  const [draw, setDraw] = useState(0);
  const [outcome, setOutcome] = useState<{ key: string; o: Outcome } | null>(null);
  const key = JSON.stringify([me, partner, shifts, absences, years, runs, draw, !!picks]);
  const busy = !outcome || outcome.key !== key;

  useEffect(() => {
    if (!active || !picks || outcome?.key === key) return;
    // Let the "simulating" state paint before the work blocks the page.
    const t = setTimeout(() => {
      setOutcome({
        key,
        o: run(me, partner, season, drafts, shifts, absences, years, picks.curve, runs, draw),
      });
    }, 30);
    return () => clearTimeout(t);
  }, [
    active,
    key,
    outcome?.key,
    me,
    partner,
    season,
    drafts,
    shifts,
    absences,
    years,
    picks,
    runs,
    draw,
  ]);

  const o = outcome?.o;
  return (
    <div className="flex flex-col gap-3">
      <section className="panel" aria-label="Simulation settings">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
          <span className="label">Seasons</span>
          <div
            role="radiogroup"
            aria-label="Seasons to simulate"
            className="inline-flex rounded border p-0.5"
          >
            {RUN_CHOICES.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={runs === n}
                onClick={() => setRuns(n)}
                className="rounded px-2 py-1 text-footer font-semibold tabular-nums text-muted-foreground aria-checked:bg-ink aria-checked:text-background"
              >
                {n.toLocaleString()}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setDraw((d) => d + 1)}
            className="rounded border px-2.5 py-1 text-footer font-semibold text-ink hover:bg-slot"
          >
            Re-roll
          </button>
          <span className="text-footer text-muted-foreground" role="status">
            {busy
              ? "Simulating…"
              : o &&
                `${o.runs.toLocaleString()} seasons and drafts in ${(o.ms / 1000).toFixed(1)}s · draw ${o.draw + 1}`}
          </span>
        </div>
        <p className="border-t px-3 py-1.5 text-footer text-muted-foreground">
          Same draws with and without the deal, so the gap is the deal. Re-roll to see how much the
          numbers move on fresh draws; more seasons move them less.
        </p>
      </section>

      {o && (
        <div className={busy ? "opacity-50 transition-opacity" : "transition-opacity"}>
          <div className="flex flex-col gap-3">
            <TradeImpact
              sides={o.sides}
              runs={o.runs}
              perGs={season.tradePerGs}
              full={season.perGs}
              closed={season.tradesClosed}
            />
            {children}
            {picks && (
              <PicksAfter
                me={me}
                partner={partner}
                picks={picks}
                deal={dealPicks}
                before={o.before}
                after={o.after}
                years={drafts.years.slice(0, SHOWN_DRAFTS)}
                ages={drafts.experience.map((e, i) => ({
                  code: season.teams[i]!.code,
                  before: e.years,
                }))}
                agesAfter={years}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const slot = (x: number) => x.toFixed(1);

function PicksAfter({
  me,
  partner,
  picks,
  deal,
  before,
  after,
  years,
  ages,
  agesAfter,
}: {
  me: string;
  partner: string;
  picks: PicksData;
  deal: DealPick[];
  before: SlotOdds;
  after: SlotOdds;
  years: number[];
  ages: { code: string; before: number }[];
  agesAfter: Record<string, number>;
}) {
  const own = [me, partner].flatMap((team) =>
    years.map((year) => {
      const b = ownPick(before, team, year, 1, picks.curve);
      const a = ownPick(after, team, year, 1, picks.curve);
      const moving = deal.find(
        (d) => d.asset.original === team && d.asset.year === year && d.asset.round === 1,
      );
      return {
        id: `${team}-${year}`,
        label: `${year} ${team} 1st`,
        holder: moving ? moving.to : holderOf(picks, team, year, 1)?.team,
        b,
        a,
      };
    }),
  );
  const inDeal = deal.map((d) => ({
    d,
    after: repricePick(d, picks, before, after),
  }));
  const myOwn = own.filter((r) => r.id.startsWith(me));
  const drift = myOwn.reduce((s, r) => s + r.a.slot - r.b.slot, 0) / Math.max(1, myOwn.length);
  const age = (code: string) => {
    const b = ages.find((x) => x.code === code)?.before;
    const a = agesAfter[code];
    return b === undefined || a === undefined || Math.abs(a - b) < 0.1 ? undefined : { b, a };
  };
  const myAge = age(me);

  return (
    <section className="panel" aria-label="Where the picks land">
      <h2 className="panel-head">
        <span>Where the picks land</span>
        <span className="normal-case tracking-normal text-muted-foreground">
          next {years.length} drafts
        </span>
      </h2>
      <p className="border-b px-3 py-2 text-link text-ink" role="status">
        {Math.abs(drift) < 0.3
          ? `${me}'s own firsts land about where they did.`
          : `${me}'s own firsts land ${Math.abs(drift).toFixed(1)} slots ${drift > 0 ? "later" : "earlier"} on average through ${years.at(-1)}.`}
        {myAge &&
          ` The rotation gets ${myAge.a < myAge.b ? "younger" : "older"} (${myAge.b.toFixed(1)} → ${myAge.a.toFixed(1)} years in the league), which ${myAge.a < myAge.b ? "holds up" : "wears down"} later records.`}
      </p>
      <div className="overflow-x-auto">
        <table className="dt">
          <thead>
            <tr>
              <Th tip="Each team's own first: its record sets the slot, whoever makes the pick.">
                Pick
              </Th>
              <Th tip="Who makes the pick most often, after the deal.">Made by</Th>
              <Th
                num
                tip="Average slot without the deal → with it, across every simulated draft. Later means a better team."
              >
                Average slot
              </Th>
              <Th num term="pickValue">
                Value
              </Th>
              <Th num tip="Change in the pick's value for whoever makes it.">
                Change
              </Th>
            </tr>
          </thead>
          <tbody>
            {own.map((r) => {
              const dv = r.a.value - r.b.value;
              return (
                <tr key={r.id}>
                  <td className="whitespace-nowrap font-semibold text-ink">{r.label}</td>
                  <td>{r.holder ?? "–"}</td>
                  <td className="num whitespace-nowrap">
                    {slot(r.b.slot)} → <strong>{slot(r.a.slot)}</strong>
                  </td>
                  <td className="num whitespace-nowrap">{m1(r.a.value)}</td>
                  <td
                    className={`num ${dv >= 0.05 ? "text-accent" : dv <= -0.05 ? "text-low" : "text-muted-foreground"}`}
                  >
                    {signed(dv)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {inDeal.length > 0 && (
        <>
          <p className="label border-t px-3 pt-2">Picks in the deal</p>
          <div className="overflow-x-auto">
            <table className="dt">
              <thead>
                <tr>
                  <th>Pick</th>
                  <th>To</th>
                  <th className="num">Before</th>
                  <th className="num">After</th>
                </tr>
              </thead>
              <tbody>
                {inDeal.map(({ d, after: v }) => (
                  <tr key={d.key}>
                    <td className="min-w-40">{d.label}</td>
                    <td>{d.to}</td>
                    <td className="num">{m1(d.value)}</td>
                    <td
                      className={`num font-semibold ${v - d.value >= 0.05 ? "text-accent" : v - d.value <= -0.05 ? "text-low" : "text-ink"}`}
                    >
                      {m1(v)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="border-t px-3 py-1.5 text-footer text-muted-foreground">
        Each draft replayed after every simulated season: this season&apos;s strength (with the
        deal) and how long each rotation has been in the league set later records, the{" "}
        <Tip term="lottery">lottery</Tip> sets the order. Past {years.at(-1)} a deal barely moves a
        pick.
      </p>
    </section>
  );
}
