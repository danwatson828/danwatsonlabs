"use client";

import { useMemo, useState } from "react";
import { protectedValue, swapValue } from "@dwl/player-model/draft";
import { SlotChart } from "@/components/slot-chart";
import { Tip } from "@/components/tip";
import { m1 } from "@/components/ui";

/**
 * Price terms before offering them: put protection on one of your own firsts, or offer a swap
 * instead. Uses the team's slot odds for that draft and the value of each slot; protection
 * that rolls to a later year isn't priced.
 */
export function ProtectionTool({
  me,
  years,
  open,
  odds,
  curve,
  teams,
}: {
  me: string;
  years: number[];
  /** Years whose own first the team holds outright. */
  open: number[];
  /** odds[team][year] = round-1 slot probabilities. */
  odds: Record<string, Record<number, number[]>>;
  curve: number[];
  teams: string[];
}) {
  const choices = years.filter((y) => open.includes(y));
  const [year, setYear] = useState(choices[0] ?? years[0]!);
  const [top, setTop] = useState(4);
  const [mode, setMode] = useState<"protect" | "swap">("protect");
  const [partner, setPartner] = useState(teams.find((t) => t !== me)!);
  const value = useMemo(() => (slot: number) => curve[slot - 1] ?? 0, [curve]);
  const mine = useMemo(() => odds[me]?.[year] ?? [], [odds, me, year]);
  const full = useMemo(() => protectedValue(mine, value, 0), [mine, value]);
  const prot = useMemo(() => protectedValue(mine, value, top), [mine, value, top]);
  const swap = useMemo(
    () => swapValue(odds[partner]?.[year] ?? [], mine, value),
    [odds, partner, year, mine, value],
  );
  if (!choices.length) {
    return (
      <p className="p-3 text-link text-muted-foreground">
        No first-round pick through {years.at(-1)} is fully this team&apos;s to put terms on.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-link">
          <span className="label">Pick</span>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="rounded border bg-background px-2 py-1.5 text-link font-semibold text-ink"
          >
            {choices.map((y) => (
              <option key={y} value={y}>
                {y} first
              </option>
            ))}
          </select>
        </label>
        <div className="inline-flex rounded border p-0.5" role="radiogroup" aria-label="Terms">
          {(
            [
              ["protect", "Protect it"],
              ["swap", "Offer a swap"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={mode === k}
              onClick={() => setMode(k)}
              className={`rounded px-2.5 py-1 text-link font-semibold ${mode === k ? "bg-ink text-background" : "text-muted-foreground hover:text-ink"}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {mode === "protect" ? (
        <>
          <label className="flex flex-col gap-1">
            <span className="flex justify-between text-link">
              <span className="font-semibold text-ink">
                {top === 0 ? "Unprotected" : `Top-${top} protected`}
              </span>
              <span className="text-muted-foreground">
                {top === 0 ? "buyer gets it wherever it lands" : `you keep it at 1-${top}`}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={20}
              value={top}
              onChange={(e) => setTop(Number(e.target.value))}
              className="w-full accent-[var(--series-1)]"
              aria-label="Protection: you keep the pick if it lands in the top N"
            />
          </label>
          <SlotChart
            odds={mine}
            mine={mine.map((_, i) => i + 1 > top)}
            label={`${me} ${year} first: chance of each slot. Slots after ${top} go to the buyer.`}
          />
          <p className="-mt-1 text-footer text-muted-foreground">
            Blue: slots where the buyer gets it. Red: slots where you keep it.
          </p>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded border p-2">
              <dt className="label">
                <Tip tip="Chance the pick lands outside the protected range and goes to the buyer this year.">
                  Conveys
                </Tip>
              </dt>
              <dd className="text-stat font-semibold tabular-nums text-ink">
                {Math.round(prot.conveys * 100)}%
              </dd>
            </div>
            <div className="rounded border p-2">
              <dt className="label">
                <Tip term="pickValue">Buyer gets</Tip>
              </dt>
              <dd className="text-stat font-semibold tabular-nums text-ink">{m1(prot.buyer)}</dd>
            </div>
            <div className="rounded border p-2">
              <dt className="label">You keep</dt>
              <dd className="text-stat font-semibold tabular-nums text-accent">
                {m1(prot.seller)}
              </dd>
            </div>
          </dl>
          <p className="text-footer text-muted-foreground">
            Unprotected, this pick is worth {m1(full.buyer)}. Top-{top} protection keeps{" "}
            {full.buyer ? Math.round((prot.seller / full.buyer) * 100) : 0}% of that value at home
            and conveys {Math.round(prot.conveys * 100)}% of the time. If it doesn&apos;t convey,
            real deals roll the protection to the next year; that part isn&apos;t priced here.
          </p>
        </>
      ) : (
        <>
          <label className="flex items-center gap-1.5 text-link">
            <span className="label">Swap with</span>
            <select
              value={partner}
              onChange={(e) => setPartner(e.target.value)}
              className="rounded border bg-background px-2 py-1.5 text-link font-semibold text-ink"
            >
              {teams
                .filter((t) => t !== me)
                .map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
            </select>
          </label>
          <dl className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded border p-2">
              <dt className="label">
                <Tip term="swap">Swap happens</Tip>
              </dt>
              <dd className="text-stat font-semibold tabular-nums text-ink">
                {Math.round(swap.chance * 100)}%
              </dd>
            </div>
            <div className="rounded border p-2">
              <dt className="label">It costs you</dt>
              <dd className="text-stat font-semibold tabular-nums text-low">{m1(swap.gain)}</dd>
            </div>
          </dl>
          <p className="text-footer text-muted-foreground">
            {partner} gets the right to take your {year} first when it&apos;s better than its own.
            You still pick in the first round either way, so a swap doesn&apos;t count against the
            Stepien rule. Priced as if the two teams&apos; records were unrelated.
          </p>
        </>
      )}
    </div>
  );
}
