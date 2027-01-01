"use client";

import { useMemo, useState } from "react";
import { simulateRest } from "@dwl/player-model/season";
import type { SeasonInputs } from "@/components/trade-builder";
import { RangeBar } from "@/components/forecast";
import { Tip } from "@/components/tip";

/**
 * "What if we were N points better (or worse) from a given date?" The rest of the season with
 * and without the change, same draws (player-model simulateRest with shift and shiftFrom).
 */

const RUNS = 2000;
const pct = (x: number) => (x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
const pts = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;

export function WhatIf({
  code,
  season,
  starts,
}: {
  code: string;
  season: SeasonInputs;
  starts: { label: string; date: string }[];
}) {
  const [points, setPoints] = useState(1);
  const [from, setFrom] = useState(starts[0]!.date);
  const base = useMemo(
    () =>
      simulateRest(season.teams, season.fixtures, season.model, {
        runs: RUNS,
        seed: season.seed,
        played: season.played,
        absences: season.absences,
      }).teams.find((t) => t.code === code)!,
    [season, code],
  );
  const after = useMemo(
    () =>
      simulateRest(season.teams, season.fixtures, season.model, {
        runs: RUNS,
        seed: season.seed,
        played: season.played,
        absences: season.absences,
        shift: { [code]: { mean: points, sd: 0 } },
        shiftFrom: from,
      }).teams.find((t) => t.code === code)!,
    [season, code, points, from],
  );
  const gs = points / season.perGs;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="flex items-baseline justify-between text-link">
            <Tip term="strength" className="label">
              Strength change
            </Tip>
            <strong className="tabular-nums text-ink">{pts(points)} pts/game</strong>
          </span>
          <input
            type="range"
            min={-4}
            max={4}
            step={0.5}
            value={points}
            onChange={(e) => setPoints(Number(e.target.value))}
            className="w-full accent-(--court)"
            aria-valuetext={`${pts(points)} points per game`}
          />
          <span className="text-footer text-muted-foreground">
            About a rotation player {Math.abs(gs).toFixed(1)} Game Score{" "}
            {points >= 0 ? "better" : "worse"} than the one replaced
            {Math.abs(points) >= 3 ? ": a star-level swing" : ""}.
          </span>
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="label pb-1">Starting</legend>
          <div className="flex flex-wrap gap-1" role="radiogroup">
            {starts.map((s) => (
              <button
                key={s.label}
                type="button"
                role="radio"
                aria-checked={from === s.date}
                onClick={() => setFrom(s.date)}
                className="rounded border px-2 py-0.5 text-footer font-semibold text-muted-foreground aria-checked:border-ink aria-checked:bg-ink aria-checked:text-background"
              >
                {s.label}
              </button>
            ))}
          </div>
          <span className="text-footer text-muted-foreground">
            The later it starts, the fewer games it helps.
          </span>
        </fieldset>
      </div>

      <dl className="grid grid-cols-3 gap-3">
        <div>
          <dt className="label">
            <Tip term="forecastWins">Wins</Tip>
          </dt>
          <dd className="text-lead font-semibold whitespace-nowrap tabular-nums text-ink">
            {base.p50} → {after.p50}
          </dd>
          <dd className="text-footer tabular-nums text-muted-foreground">
            {pts(after.mean - base.mean)} on average
          </dd>
        </div>
        <div>
          <dt className="label">
            <Tip term="top6">Top 6</Tip>
          </dt>
          <dd className="text-lead font-semibold whitespace-nowrap tabular-nums text-ink">
            {pct(base.playoff)} → {pct(after.playoff)}
          </dd>
        </div>
        <div>
          <dt className="label">
            <Tip tip="Chance of finishing 1st–10th: a playoff spot or the play-in.">Top 10</Tip>
          </dt>
          <dd className="text-lead font-semibold whitespace-nowrap tabular-nums text-ink">
            {pct(base.playoff + base.playIn)} → {pct(after.playoff + after.playIn)}
          </dd>
        </div>
      </dl>
      <div className="flex flex-col gap-1" aria-label="Final wins before and after">
        <span className="flex items-center gap-2 text-footer text-muted-foreground">
          <span className="w-10">Now</span>
          <RangeBar t={base} />
          <span className="w-6 text-right tabular-nums">{base.p50}</span>
        </span>
        <span className="flex items-center gap-2 text-footer text-ink">
          <span className="w-10 font-semibold">If</span>
          <RangeBar t={after} />
          <span className="w-6 text-right font-semibold tabular-nums">{after.p50}</span>
        </span>
      </div>
    </div>
  );
}
