"use client";

import { afterThird, stopPlan } from "@dwl/gamecall-engine";
import { useEffect, useState, type ReactNode } from "react";
import { Choose } from "@/components/choose";
import { Segments } from "@/components/segments";
import {
  BEHIND,
  callOf,
  NEXT,
  SPOTS,
  thirdDown,
  TIMEOUTS,
  TIMES,
  TO_GO,
  type Move,
} from "@/lib/clock";
import { clock, scoreName } from "@/lib/no-score";

export const SIDES = ["ball", "defense", "lead"] as const;
export interface Start {
  side: (typeof SIDES)[number];
  behind: number;
  next: number;
  yards: number;
  down: 1 | 2 | 3;
  toGo: number;
}

const NAMES = { ball: "On offense", defense: "On defense", lead: "Ahead" };
const ORDINAL = ["", "1st", "2nd", "3rd"];
const MOVES: Record<Move, string> = {
  timeout: "Timeout",
  hurry: "Hurry",
  spike: "Spike",
  wait: "Wait",
};
const LONG = [240, 225, 210, 195, 180, 165, 150, 135, 120, 105, 90, 75, 60];

/** Clock down the side, timeouts across the top. */
function Grid(p: {
  whose: string;
  times: readonly number[];
  cell: (timeouts: number, seconds: number) => ReactNode;
}) {
  return (
    <table className="w-full table-fixed border-collapse text-center tabular-nums">
      <thead>
        <tr className="text-sm text-ink">
          <td className="w-12" />
          <th scope="colgroup" colSpan={4} className="pt-2 font-semibold">
            {p.whose}
          </th>
        </tr>
        <tr className="border-b-2 border-ink text-sm text-ink">
          <th scope="col" className="py-2 text-left font-semibold">
            Clock
          </th>
          {TIMEOUTS.map((o) => (
            <th key={o} scope="col" className="py-2 font-semibold">
              {o}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {p.times.map((t) => (
          <tr key={t} className="border-b">
            <th scope="row" className="py-1 text-left text-sm font-normal">
              {clock(t)}
            </th>
            {TIMEOUTS.map((o) => (
              <td key={o} className="p-0.5">
                {p.cell(o, t)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Box(p: { strong?: boolean; main: string; small: string }) {
  return (
    <span
      className={`flex min-h-11 flex-col items-center justify-center leading-none ${p.strong ? "bg-accent-soft font-bold text-accent" : "bg-panel text-ink"}`}
    >
      {p.main}
      <span className="mt-1 text-xs font-normal text-muted-foreground">{p.small}</span>
    </span>
  );
}

function Pick(p: {
  label: string;
  before?: string;
  value: number;
  options: [number, string][];
  onChange: (v: number) => void;
}) {
  return (
    <span className="flex items-center gap-2">
      {p.before && <span className="text-muted-foreground">{p.before}</span>}
      <Choose
        label={p.label}
        value={String(p.value)}
        text={p.options.find(([v]) => v === p.value)![1]}
        options={p.options.map(([v, text]) => [String(v), text])}
        onChange={(v) => p.onChange(Number(v))}
        className="menu-box px-4 font-bold text-ink"
      />
    </span>
  );
}

function Section(p: { title: string; children: ReactNode; about: ReactNode }) {
  return (
    <section aria-labelledby="table" className="max-w-3xl pt-5">
      <h2 id="table" className="text-section font-semibold text-ink">
        {p.title}
      </h2>
      <p className="mt-1 mb-2 text-sm">{p.about}</p>
      {p.children}
    </section>
  );
}

const nextName = ([down, toGo]: readonly [number, number]) => `${ORDINAL[down]} & ${toGo}`;
const listed = (downs: number[]) => downs.map((d) => ORDINAL[d]).join(", ");
const short = (downs: number[]) => (downs.length === 3 ? "1st–3rd" : listed(downs));

export function Clock({ start }: { start: Start }) {
  const [at, set] = useState(start);
  const change = (some: Partial<Start>) => set((was) => ({ ...was, ...some }));
  useEffect(() => {
    const own = {
      ball: { behind: at.behind, next: at.next, yards: at.yards },
      defense: { down: at.down },
      lead: { togo: at.toGo },
    }[at.side];
    const q = new URLSearchParams(
      Object.entries({ side: at.side, ...own }).map(([k, v]) => [k, String(v)]),
    );
    window.history.replaceState(window.history.state, "", `?${q}`);
  }, [at]);
  const rates = thirdDown(at.toGo);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b py-4">
        <Segments
          label="Your team"
          value={at.side}
          options={SIDES.map((s) => [s, NAMES[s]] as const)}
          onChange={(side) => change({ side })}
        />
        {at.side === "ball" && (
          <span className="flex flex-wrap items-center gap-2">
            <Pick
              label="Score"
              value={at.behind}
              options={BEHIND.map((b) => [b, scoreName(b)])}
              onChange={(behind) => change({ behind })}
            />
            <Pick
              label="Next down"
              value={at.next}
              options={NEXT.map((n, i) => [i, nextName(n)])}
              onChange={(next) => change({ next })}
            />
            <Pick
              label="Yards to the goal line"
              value={at.yards}
              options={SPOTS.map((s) => [
                s,
                s > 50 ? `own ${100 - s}` : s === 50 ? "midfield" : `their ${s}`,
              ])}
              onChange={(yards) => change({ yards })}
            />
          </span>
        )}
        {at.side === "defense" && (
          <Segments
            label="Down they're about to run"
            value={at.down}
            options={([1, 2, 3] as const).map((d) => [d, `${ORDINAL[d]} down`] as const)}
            onChange={(down) => change({ down })}
          />
        )}
        {at.side === "lead" && (
          <Pick
            label="Yards to go"
            before="3rd and"
            value={at.toGo}
            options={TO_GO.map((g) => [g, String(g)])}
            onChange={(toGo) => change({ toGo })}
          />
        )}
      </div>

      {at.side === "ball" && (
        <Section
          title={`${scoreName(at.behind)}, ${nextName(NEXT[at.next]!)} coming up`}
          about={
            <>
              You were just tackled in bounds and the clock is running. Wait means let the play
              clock run down, then snap. The small number is your chance of winning.{" "}
              <span className="bg-accent-soft px-1 text-accent">Shaded</span>: clearly the best
              choice. Plain: within a point of the next one.
            </>
          }
        >
          <Grid
            whose="Your timeouts"
            times={TIMES.toReversed()}
            cell={(o, t) => {
              const c = callOf(at, o, t);
              return (
                <Box strong={c.clear} main={MOVES[c.move]} small={`${Math.round(c.chance)}%`} />
              );
            }}
          />
        </Section>
      )}

      {at.side === "defense" && (
        <Section
          title="Time left when you get the ball back"
          about={`You're behind. They run on ${listed([1, 2, 3].slice(at.down - 1))} down, you stop them, and they punt. The small text is the downs to call timeout after.`}
        >
          <Grid
            whose="Your timeouts"
            times={LONG}
            cell={(o, t) => {
              const plan = stopPlan(t, at.down, o);
              return (
                <Box
                  strong={plan.after.length > 0}
                  main={plan.left ? clock(plan.left) : "Over"}
                  small={plan.after.length ? short(plan.after) : o ? "save them" : "none left"}
                />
              );
            }}
          />
        </Section>
      )}

      {at.side === "lead" && (
        <Section
          title={`3rd and ${at.toGo}: run or throw`}
          about="How often each gets the first down, for teams ahead by 8 or less in the last five minutes."
        >
          <table className="mb-6 w-full border-collapse text-right tabular-nums">
            <thead>
              <tr className="border-b-2 border-ink text-sm text-ink">
                <td />
                <th scope="col" className="py-2 font-semibold">
                  Run
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Throw
                </th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["First down", (r) => `${r.converts}%`],
                  ["Likely range", (r) => `${r.low}–${r.high}%`],
                  ["Turnover", (r) => `${r.lost}%`],
                  ["Clock stops if it fails", (r) => `${r.stops}%`],
                ] as [string, (r: typeof rates.run) => string][]
              ).map(([name, show], i) => (
                <tr key={name} className="border-b">
                  <th scope="row" className="py-2 text-left font-normal">
                    {name}
                  </th>
                  <td className={i ? "" : "text-xl font-bold text-ink"}>{show(rates.run)}</td>
                  <td className={i ? "" : "text-xl font-bold text-ink"}>{show(rates.throw)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="font-semibold text-ink">If you don&apos;t get it</h3>
          <p className="mt-1 mb-2 text-sm">
            What the clock says when they get your punt: after a run, then after an incomplete pass.{" "}
            <span className="bg-accent-soft px-1 text-accent">Shaded</span>: the run also costs them
            a timeout.
          </p>
          <Grid
            whose="Their timeouts"
            times={LONG}
            cell={(o, t) => {
              const a = afterThird(t, o);
              return (
                <Box strong={a.costs} main={clock(a.run)} small={`throw ${clock(a.incomplete)}`} />
              );
            }}
          />
        </Section>
      )}
    </>
  );
}
