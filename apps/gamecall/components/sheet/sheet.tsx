"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { team, type TeamSeason } from "@dwl/gamecall-engine";
import { Choose } from "@/components/choose";
import { colors, league } from "@/lib/league";
import { toLink } from "@/lib/link";
import {
  sureText,
  favored,
  marginName,
  MARGINS,
  mostFrom,
  situationOf,
  spotName,
  SPOTS,
  TIMES,
  TRIES,
  type Cell,
  type Setup,
  type Try,
  yardsText,
} from "@/lib/sheet";
import { doneOf, useSheet, type Found } from "@/lib/use-sheet";

const CLUBS = league.seasons[league.season]!.teams.map((t) => t.code).sort();
const SITES: [Setup["site"], string][] = [
  ["home", "Home"],
  ["away", "Away"],
  ["neutral", "Neutral"],
];
/** A phone has room for five scores. */
const wide = (m: number) => (Math.abs(m) === 10 ? "max-sm:hidden print:table-cell" : "");

function Segments<T extends string>(p: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={p.label}
      className="segments max-sm:w-full max-sm:overflow-x-auto"
    >
      {p.options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          aria-pressed={p.value === value}
          onClick={() => p.onChange(value)}
          className="px-3 max-sm:flex-1 max-sm:px-0.5! max-sm:text-sm max-sm:leading-tight max-sm:whitespace-normal!"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function TeamPick(p: { label: string; value: TeamSeason; onChange: (code: string) => void }) {
  return (
    <span className="flex items-center gap-2">
      <span className="text-muted-foreground">{p.label}</span>
      <span style={colors(p.value)}>
        <Choose
          label={p.label}
          value={p.value.code}
          options={CLUBS.map((c) => [c, team(league, { code: c, year: league.season }).name])}
          onChange={p.onChange}
          className="team-block px-3 font-bold"
        />
      </span>
    </span>
  );
}

function GoTable({ setup, found }: { setup: Setup; found: Found }) {
  return (
    <table className="w-full table-fixed border-collapse text-center tabular-nums">
      <thead>
        <tr className="border-b-2 border-ink text-sm text-ink">
          <th scope="col" className="w-[4.25rem] py-2 text-left font-semibold">
            Ball on
          </th>
          {MARGINS.map((m) => (
            <th key={m} scope="col" className={`py-2 font-semibold ${wide(m)}`}>
              {marginName(m)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {SPOTS.toReversed().map((spot) => (
          <tr key={spot} className={`border-b ${spot === 50 ? "bg-panel" : ""}`}>
            <th scope="row" className="py-1 text-left text-sm font-normal whitespace-nowrap">
              {spotName(spot)}
            </th>
            {MARGINS.map((m) => {
              const cell = found[`${m}:${spot}`] as Cell | undefined;
              const most = mostFrom(spot);
              const sure = cell && sureText(cell, most);
              // Opens where the call is hardest: the first distance that isn't clear.
              const at = cell
                ? Math.min(
                    Math.max(cell.go === cell.clear ? cell.go : (cell.clear ?? 0) + 1, 1),
                    most,
                  )
                : 1;
              return (
                <td key={m} className={`p-0.5 ${wide(m)}`}>
                  {cell ? (
                    <Link
                      href={toLink(
                        situationOf(setup, m, { yardsToGoal: spot, yardsToGo: at }, league),
                      )}
                      prefetch={false}
                      aria-label={`${spotName(spot)}, ${marginName(m)}: ${cell.go ? `go with ${yardsText(cell.go, most)} or fewer` : "don't go"}${sure ? `, ${sure}` : ""}`}
                      className={`flex min-h-11 flex-col items-center justify-center leading-none hover:outline-2 hover:outline-accent print:min-h-0 ${cell.clear ? "bg-accent-soft text-accent" : "bg-slot text-ink"}`}
                    >
                      <span className="text-lg font-bold">{yardsText(cell.go, most)}</span>
                      <span className="mt-0.5 text-xs text-muted-foreground">
                        {sure?.replace("to ", "\u2264\u2009") || "\u00a0"}
                      </span>
                    </Link>
                  ) : (
                    <span className="block min-h-11 bg-panel" />
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const TRY = { go_two: "Go for 2", kick_one: "Kick", even: "Even" };
const LEAN = { go_two: "Lean 2", kick_one: "Lean kick", even: "Even" };

function TryTable({ rows, setup, found }: { rows: number[]; setup: Setup; found: Found }) {
  return (
    <table className="w-full border-collapse text-sm tabular-nums">
      <thead>
        <tr className="border-b-2 border-ink text-ink">
          <th scope="col" className="py-2 text-left font-semibold">
            Score
          </th>
          <th scope="col" className="w-22 py-2 font-semibold">
            Call
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((m) => {
          const call = found[`t${m}`] as Try | undefined;
          return (
            <tr key={m} className="border-b">
              <th scope="row" className="py-1 text-left font-normal whitespace-nowrap">
                {marginName(m)}
              </th>
              <td className="p-0.5 text-center">
                {call ? (
                  <Link
                    href={toLink(situationOf(setup, m, "try", league))}
                    prefetch={false}
                    className={`flex min-h-8 items-center justify-center whitespace-nowrap hover:underline print:min-h-0 ${call.clear ? "bg-accent-soft font-bold text-accent" : "bg-slot text-ink"}`}
                  >
                    {(call.clear === false ? LEAN : TRY)[call.best]}
                  </Link>
                ) : (
                  <span className="block min-h-8 bg-panel" />
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Sheet({ start }: { start: Setup }) {
  const [setup, setSetup] = useState(start);
  const { found, failed } = useSheet(setup);
  const done = doneOf(found);
  const { us, them, site, time } = setup;
  useEffect(() => {
    const q = `?team=${us.code}&against=${them.code}&site=${site}&time=${time}`;
    window.history.replaceState(window.history.state, "", q);
  }, [us, them, site, time]);

  /** Picking the other side's team swaps them. */
  const pick = (side: "us" | "them") => (code: string) => {
    const next = { code, year: league.season };
    const other = side === "us" ? "them" : "us";
    setSetup({
      ...setup,
      [side]: next,
      [other]: setup[other].code === code ? setup[side] : setup[other],
    });
  };
  const by = favored(setup, league);
  const clock = TIMES.find((t) => t.id === time)!;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b py-4 print:hidden">
        <TeamPick label="Team" value={us} onChange={pick("us")} />
        <TeamPick label="Against" value={them} onChange={pick("them")} />
        <Segments
          label="Where"
          value={site}
          options={SITES}
          onChange={(v) => setSetup({ ...setup, site: v })}
        />
        <Segments
          label="When"
          value={time}
          options={TIMES.map((t) => [t.id, t.name] as const)}
          onChange={(v) => setSetup({ ...setup, time: v })}
        />
        <button
          type="button"
          onClick={() => window.print()}
          disabled={done < 1}
          className="menu-box ml-auto px-4 hover:bg-slot disabled:text-muted-foreground max-sm:hidden"
        >
          Print
        </button>
      </div>
      <p className="py-3 text-sm text-muted-foreground" aria-live="polite">
        <span className="font-semibold text-ink">
          {us.code} {site === "home" ? "vs" : site === "away" ? "at" : "vs"} {them.code},{" "}
          {clock.text}.
        </span>{" "}
        {by === 0 ? "Even teams" : `${by > 0 ? us.code : them.code} favored by ${Math.abs(by)}`}.
        Three timeouts each.{" "}
        {failed
          ? "The model didn't load. Reload the page to try again."
          : done < 1 && `Checking how sure each call is: ${Math.floor(100 * done)}%.`}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_19rem] print:grid-cols-[minmax(0,1fr)_15rem]">
        <section aria-labelledby="go">
          <h2 id="go" className="text-section font-semibold text-ink">
            Fourth down: go with this many yards or fewer
          </h2>
          <p className="mt-1 mb-2 text-sm">
            Past the number, kick or punt.{" "}
            <span className="bg-accent-soft px-1 text-accent">Blue</span> is a clear call, as far as
            the small line says. <span className="bg-slot px-1 text-ink">Gray</span> is the
            model&apos;s lean, but too close to call. Tap a box to see the chances.
          </p>
          <GoTable setup={setup} found={found} />
        </section>
        <section aria-labelledby="two">
          <h2 id="two" className="text-section font-semibold text-ink">
            After a touchdown
          </h2>
          <p className="mt-1 mb-2 text-sm">The score counts the touchdown, before the try.</p>
          <div className="grid grid-cols-2 gap-6 lg:gap-4">
            <TryTable rows={TRIES.filter((m) => m <= 0).toReversed()} setup={setup} found={found} />
            <TryTable rows={TRIES.filter((m) => m > 0)} setup={setup} found={found} />
          </div>
        </section>
      </div>
    </>
  );
}
