"use client";

import { useEffect, useState } from "react";
import { Choose } from "@/components/choose";
import {
  BEHIND,
  cellOf,
  clock,
  DOWNS,
  scoreName,
  SPOTS,
  THEIR_TIMEOUTS,
  TIMES,
  type Cell,
  type Spot,
} from "@/lib/no-score";

const ORDINAL = { 1: "1st", 2: "2nd", 3: "3rd" };
const ROWS = TIMES.filter((t) => t % 15 === 0).toReversed();
const LOOK: Record<Cell["call"], [text: string, className: string]> = {
  wait: ["Wait", "bg-accent-soft font-bold text-accent"],
  score: ["Score", "bg-slot font-bold text-ink"],
  even: ["Even", "bg-panel text-muted-foreground"],
};

function Segments<T extends number>(p: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={p.label} className="segments max-sm:w-full">
      {p.options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          aria-pressed={p.value === value}
          onClick={() => p.onChange(value)}
          className="px-3 max-sm:flex-1"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function GoalLine({ start }: { start: Spot }) {
  const [at, setAt] = useState(start);
  const { behind, down, yards } = at;
  useEffect(() => {
    const q = `?behind=${behind}&down=${down}&yards=${yards}`;
    window.history.replaceState(window.history.state, "", q);
  }, [behind, down, yards]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b py-4">
        <Segments
          label="Score"
          value={behind}
          options={BEHIND.map((b) => [b, scoreName(b)] as const)}
          onChange={(v) => setAt({ ...at, behind: v })}
        />
        <Segments
          label="Down"
          value={down}
          options={DOWNS.map((d) => [d, ORDINAL[d]] as const)}
          onChange={(v) => setAt({ ...at, down: v })}
        />
        <span className="flex items-center gap-2">
          <span className="text-muted-foreground">Goal to go from the</span>
          <Choose
            label="Yard line"
            value={String(yards)}
            options={SPOTS.map((s) => [String(s), String(s)])}
            onChange={(v) => setAt({ ...at, yards: Number(v) })}
            className="menu-box px-4 font-bold text-ink"
          />
        </span>
      </div>
      <section aria-labelledby="table" className="max-w-3xl pt-5">
        <h2 id="table" className="text-section font-semibold text-ink">
          {scoreName(behind)}, {ORDINAL[down]} and goal at the {yards}
        </h2>
        <p className="mt-1 mb-2 text-sm">
          <span className="bg-accent-soft px-1 text-accent">Wait</span>: stop short of the goal
          line, in bounds, and run the clock down. The defense should let them score.{" "}
          <span className="bg-slot px-1 text-ink">Score</span>: take the touchdown if it&apos;s
          there. Small numbers: chance of winning by waiting, then after a touchdown now.
        </p>
        <table className="w-full table-fixed border-collapse text-center tabular-nums">
          <thead>
            <tr className="text-sm text-ink">
              <td className="w-14" />
              <th scope="colgroup" colSpan={4} className="pt-2 font-semibold">
                Other team&apos;s timeouts
              </th>
            </tr>
            <tr className="border-b-2 border-ink text-sm text-ink">
              <th scope="col" className="py-2 text-left font-semibold">
                Clock
              </th>
              {THEIR_TIMEOUTS.map((o) => (
                <th key={o} scope="col" className="py-2 font-semibold">
                  {o}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((t) => (
              <tr key={t} className="border-b">
                <th scope="row" className="py-1 text-left text-sm font-normal">
                  {clock(t)}
                </th>
                {THEIR_TIMEOUTS.map((o) => {
                  const cell = cellOf(at, o, t);
                  const [text, look] = LOOK[cell.call];
                  return (
                    <td key={o} className="p-0.5">
                      <span
                        className={`flex min-h-11 flex-col items-center justify-center leading-none ${look}`}
                      >
                        {text}
                        <span className="mt-1 text-xs font-normal text-muted-foreground">
                          {Math.round(cell.wait)} / {Math.round(cell.score)}
                        </span>
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
