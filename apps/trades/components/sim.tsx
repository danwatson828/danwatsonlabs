"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  simulateLeague,
  type SimModel,
  type SimResult,
  type SimTeam,
  type SimTeamResult,
} from "@dwl/player-model/sim";
import { TeamMark } from "@/components/team-mark";
import { Panel } from "@/components/ui";
import { Th } from "@/components/tip";

/**
 * Season simulations in the browser. Seeded: the same seed and run count always give the same
 * seasons, so a number on screen can be reproduced. "New seed" reruns with fresh randomness.
 */

export const DEFAULT_SEED = 2026;
const pct = (x: number) => (x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`);

export function useSim(teams: SimTeam[], model: SimModel, runs: number, seed: number): SimResult {
  return useMemo(() => simulateLeague(teams, model, { runs, seed }), [teams, model, runs, seed]);
}

function Controls({
  runs,
  seed,
  setRuns,
  setSeed,
  choices = [500, 1000, 5000],
}: {
  runs: number;
  seed: number;
  setRuns: (n: number) => void;
  setSeed: (n: number) => void;
  choices?: number[];
}) {
  return (
    <span className="flex items-center gap-1.5 normal-case tracking-normal">
      <select
        aria-label="Seasons to simulate"
        value={runs}
        onChange={(e) => setRuns(Number(e.target.value))}
        className="rounded-sm border bg-background px-1 text-footer text-ink"
      >
        {choices.map((c) => (
          <option key={c} value={c}>
            {c.toLocaleString()} runs
          </option>
        ))}
      </select>
      <span
        className="text-footer tabular-nums text-muted-foreground"
        title="Random seed: rerun with it to get the same result"
      >
        seed {seed}
      </span>
      <button
        type="button"
        onClick={() => setSeed(Math.floor(Math.random() * 1e6))}
        className="rounded-sm border bg-background px-1.5 text-footer font-semibold text-ink hover:bg-slot"
      >
        New seed
      </button>
    </span>
  );
}

/** Wins in every simulated season, as a histogram, with the middle 80% shaded. */
export function WinsHistogram({
  t,
  games = 82,
  height = 72,
}: {
  t: SimTeamResult;
  games?: number;
  height?: number;
}) {
  const max = Math.max(...t.histogram);
  const w = 3;
  return (
    <svg
      viewBox={`0 0 ${(games + 1) * w} ${height + 12}`}
      className="w-full"
      role="img"
      aria-label={`Wins in each simulated season: middle 80% from ${t.p10} to ${t.p90}, median ${t.p50}`}
    >
      {t.histogram.map((n, i) => {
        const h = max ? (n / max) * height : 0;
        const inside = i >= t.p10 && i <= t.p90;
        return (
          <rect
            key={i}
            x={i * w}
            y={height - h}
            width={w - 0.6}
            height={h}
            className={inside ? "fill-series-1" : "fill-series-1/30"}
          >
            <title>{`${i} wins: ${n} runs`}</title>
          </rect>
        );
      })}
      <line
        x1={t.p50 * w + 1}
        x2={t.p50 * w + 1}
        y1={0}
        y2={height}
        className="stroke-ink"
        strokeWidth={1}
      />
      {[0, 20, 41, 60, 82].map((x) => (
        <text
          key={x}
          x={x * w}
          y={height + 10}
          className="fill-muted-foreground text-[7px]"
          textAnchor="middle"
        >
          {x}
        </text>
      ))}
    </svg>
  );
}

/** One team's season outlook, for the team workspace. */
export function TeamSim({
  code,
  teams,
  model,
}: {
  code: string;
  teams: SimTeam[];
  model: SimModel;
}) {
  const [runs, setRuns] = useState(1000);
  const [seed, setSeed] = useState(DEFAULT_SEED);
  const r = useSim(teams, model, runs, seed);
  const t = r.teams.find((x) => x.code === code)!;
  const confRank =
    r.teams
      .filter((x) => x.conference === t.conference)
      .sort((a, b) => b.mean - a.mean)
      .findIndex((x) => x.code === code) + 1;
  return (
    <Panel
      title="Season outlook · simulated"
      action={<Controls runs={runs} seed={seed} setRuns={setRuns} setSeed={setSeed} />}
      bodyClass="grid gap-3 p-2.5 sm:grid-cols-[auto_1fr]"
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-link sm:w-56">
        <Fact
          label="Median wins"
          value={String(t.p50)}
          title="Half the simulated seasons end above this, half below"
        />
        <Fact
          label="80% range"
          value={`${t.p10}–${t.p90}`}
          title="8 in 10 simulated seasons land in this range"
        />
        <Fact label="Playoffs (1–6)" value={pct(t.playoff)} />
        <Fact label="Play-in (7–10)" value={pct(t.playIn)} />
        <Fact
          label={`${t.conference} rank`}
          value={`#${confRank}`}
          title="By average simulated wins"
        />
        <Fact label="Miss" value={pct(t.miss)} />
      </dl>
      <div className="min-w-0 max-w-xl">
        <WinsHistogram t={t} height={56} />
        <p className="text-footer text-muted-foreground">
          {runs.toLocaleString()} seasons. Each one redraws every player&apos;s level from the
          projection&apos;s real misses, then plays 82 games.{" "}
          <Link href="/lab" className="underline">
            How it works and how well it does
          </Link>
        </p>
      </div>
    </Panel>
  );
}

function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title}>
      <dt className="label">{label}</dt>
      <dd className="text-lead font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}

/** Every team, simulated together, by conference. */
export function LeagueSim({ teams, model }: { teams: SimTeam[]; model: SimModel }) {
  const [runs, setRuns] = useState(1000);
  const [seed, setSeed] = useState(DEFAULT_SEED);
  const r = useSim(teams, model, runs, seed);
  return (
    <Panel
      title="Simulated standings"
      action={
        <Controls
          runs={runs}
          seed={seed}
          setRuns={setRuns}
          setSeed={setSeed}
          choices={[500, 1000, 5000, 10000]}
        />
      }
      bodyClass="grid gap-px bg-border lg:grid-cols-2"
    >
      {["East", "West"].map((c) => (
        <div key={c} className="min-w-0 overflow-x-auto bg-panel">
          <table className="dt">
            <thead>
              <tr>
                <th>{c}</th>
                <Th num tip="Median simulated wins">
                  Wins
                </Th>
                <Th num term="range80">
                  80% range
                </Th>
                <Th num term="top6">
                  Playoffs
                </Th>
                <Th num term="playIn">
                  Play-in
                </Th>
                <Th className="w-24" tip="Every simulated season's wins, as a histogram.">
                  Wins spread
                </Th>
              </tr>
            </thead>
            <tbody>
              {r.teams
                .filter((t) => t.conference === c)
                .sort((a, b) => b.mean - a.mean)
                .map((t, i) => (
                  <tr
                    key={t.code}
                    className={i === 5 || i === 9 ? "border-b-2 border-b-ink/30" : ""}
                  >
                    <td>
                      <span className="mr-1 inline-block w-4 text-right tabular-nums text-muted-foreground">
                        {i + 1}
                      </span>
                      <TeamMark code={t.code} />
                    </td>
                    <td className="num font-semibold">{t.p50}</td>
                    <td className="num text-muted-foreground">
                      {t.p10}–{t.p90}
                    </td>
                    <td className="num">{pct(t.playoff)}</td>
                    <td className="num text-muted-foreground">{pct(t.playIn)}</td>
                    <td>
                      <RangeBar lo={t.p10} mid={t.p50} hi={t.p90} />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ))}
    </Panel>
  );
}

function RangeBar({
  lo,
  mid,
  hi,
  max = 82,
}: {
  lo: number;
  mid: number;
  hi: number;
  max?: number;
}) {
  const x = (v: number) => `${(v / max) * 100}%`;
  return (
    <span className="relative block h-2 w-full rounded-sm bg-slot" aria-hidden>
      <span
        className="absolute inset-y-0 rounded-sm bg-series-1/40"
        style={{ left: x(lo), width: `calc(${x(hi)} - ${x(lo)})` }}
      />
      <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: x(mid) }} />
    </span>
  );
}
