"use client";

import { useId, useMemo, useState } from "react";
import { compactDollars, percent, signed, trackName } from "@/lib/format";
import { beats, priceOptions, type OptionKey, type Priced, type Renewal } from "@/lib/renewal";

/** Each contract the ACO could sign, priced with the reader's own numbers. */

const INPUT =
  "mt-1 block h-11 w-full rounded-md border bg-background px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
const MINIMUMS = [0, 0.005, 0.01, 0.015, 0.02];

const NAME: Record<OptionKey, string> = {
  stay: "Stay",
  level_e: "New agreement, Level E",
  enhanced: "New agreement, ENHANCED",
};
const TERMS: Record<OptionKey, string> = {
  stay: "Same target and terms as today.",
  level_e: "Keeps 60% of savings. Pays back 30% of losses.",
  enhanced: "Keeps 75% of savings. Pays back 40% to 75% of losses.",
};

const money = (n: number) => compactDollars(Math.round(n));

export function RenewalPlanner({ renewal }: { renewal: Renewal }) {
  const [minimum, setMinimum] = useState(renewal.currentMinimum);
  const [revenue, setRevenue] = useState("");
  const [cost, setCost] = useState("");
  const millions = (s: string) => Math.max(0, Number(s) || 0) * 1e6;
  const programCost = millions(cost);
  const priced = useMemo(
    () =>
      priceOptions(renewal, {
        minimumSavingsRate: minimum,
        participantRevenue: millions(revenue) || undefined,
        programCost,
      }),
    [renewal, minimum, revenue, programCost],
  );
  const levelE = priced.find((p) => p.option.key === "level_e")!;
  const enhanced = priced.find((p) => p.option.key === "enhanced");
  // Every row shares one scale, so the bars can be compared.
  const ends = [0, ...priced.flatMap((p) => [p.low, p.high])];
  const scale = { min: Math.min(...ends), max: Math.max(...ends) };

  return (
    <div>
      <ul className="grid gap-4 lg:grid-cols-2">
        {priced.map((p) => (
          <Choice key={p.option.key} p={p} scale={scale} year={renewal.year} />
        ))}
        <li className="rounded-card border p-5">
          <h3 className="font-serif text-xl text-ink">Leave</h3>
          <p className="mt-1 text-sm">No payment, nothing owed for later years.</p>
          <p className="mt-4 font-serif text-3xl text-ink tabular-nums">$0</p>
          <p className="mt-4 text-sm">
            It takes 30 days&apos; notice. An ACO that shares losses and leaves after June 30 still
            owes its part of that year&apos;s losses, and only one that stays to December 31 gets
            paid for that year.
          </p>
        </li>
      </ul>

      {enhanced && (
        <p className="mt-5 max-w-3xl" aria-live="polite">
          ENHANCED pays more than Level E in{" "}
          <strong className="text-ink">{percent(beats(enhanced, levelE), 0)}</strong> of years. In a
          1-in-10 bad year{" "}
          {Math.abs(enhanced.low - levelE.low) < 500 ? (
            "they come out the same."
          ) : (
            <>
              it comes out{" "}
              <strong className="text-ink">{money(Math.abs(enhanced.low - levelE.low))}</strong>{" "}
              {enhanced.low < levelE.low ? "behind" : "ahead"}.
            </>
          )}
        </p>
      )}
      {renewal.aco.lowRevenue && (
        <p className="mt-3 max-w-3xl">
          Medicare counts this as a low-revenue ACO. In Level E it still gets half its usual share
          when it saves less than the minimum. In ENHANCED it gets nothing.
        </p>
      )}
      {renewal.why && <p className="mt-3 max-w-3xl">{renewal.why}</p>}

      <fieldset className="mt-8 max-w-4xl rounded-card border p-5">
        <legend className="px-2 font-serif text-xl text-ink">Your own numbers</legend>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field
            label="Smallest gain or loss that counts"
            note="The ACO picks one when it signs. Anything smaller isn't paid or owed."
          >
            {(id) => (
              <select
                id={id}
                value={minimum}
                onChange={(e) => setMinimum(Number(e.target.value))}
                className={INPUT}
              >
                {MINIMUMS.map((m) => (
                  <option key={m} value={m}>
                    {percent(m)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field
            label="Its providers' Medicare revenue, $M"
            note="Level E losses stop at 8% of this, or 4% of the target if that's less. CMS doesn't publish it."
          >
            {(id) => (
              <input
                id={id}
                type="number"
                inputMode="decimal"
                min={0}
                value={revenue}
                placeholder="Not set"
                onChange={(e) => setRevenue(e.target.value)}
                className={INPUT}
              />
            )}
          </Field>
          <Field
            label="Yearly cost to run the ACO, $M"
            note="Comes off every choice except leaving."
          >
            {(id) => (
              <input
                id={id}
                type="number"
                inputMode="decimal"
                min={0}
                step={0.1}
                value={cost}
                placeholder="0"
                onChange={(e) => setCost(e.target.value)}
                className={INPUT}
              />
            )}
          </Field>
        </div>
      </fieldset>
    </div>
  );
}

function Field({
  label,
  note,
  children,
}: {
  label: string;
  note: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      {children(id)}
      <p className="mt-2 text-footer text-muted-foreground">{note}</p>
    </div>
  );
}

function Choice({
  p,
  scale,
  year,
}: {
  p: Priced;
  scale: { min: number; max: number };
  year: number;
}) {
  const { key, track } = p.option;
  const at = (n: number) => `${(100 * (n - scale.min)) / (scale.max - scale.min || 1)}%`;
  const width = `${(100 * (p.high - p.low)) / (scale.max - scale.min || 1)}%`;
  return (
    <li className="rounded-card border p-5">
      <h3 className="font-serif text-xl text-ink">
        {NAME[key]}
        {key === "stay" && ` in ${trackName(track)}`}
      </h3>
      <p className="mt-1 text-sm">
        {key === "stay" && /BASIC_[A-D]/.test(track)
          ? "Priced at its 2025 level. Most ACOs move up a level each year, toward Level E."
          : TERMS[key]}
      </p>
      <p className="mt-4 font-serif text-3xl text-ink tabular-nums">
        {money(p.expected)}
        <span className="ml-2 font-sans text-sm text-muted-foreground">average for {year}</span>
      </p>
      <div
        className="relative mt-4 h-3 rounded-full bg-muted"
        role="img"
        aria-label={`Eight years in ten fall between ${money(p.low)} and ${money(p.high)}.`}
      >
        <span
          className="absolute inset-y-0 rounded-full bg-accent/40"
          style={{ left: at(p.low), width }}
        />
        <span className="absolute -inset-y-1 w-px bg-ink/50" style={{ left: at(0) }} />
        <span
          className="absolute -inset-y-0.5 w-1 -translate-x-1/2 rounded-full bg-accent"
          style={{ left: at(p.expected) }}
        />
      </div>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <Row label="1-in-10 bad year" value={money(p.low)} />
        <Row label="1-in-10 good year" value={money(p.high)} />
        <Row
          label="Chance of owing Medicare"
          value={p.mostOwed > 0 && p.owes < 0.01 ? "Under 1%" : percent(p.owes, 0)}
        />
        <Row label="Most it could owe in a year" value={money(p.mostOwed)} />
        {key !== "stay" && (
          <Row
            label="Rough effect of 2027 target changes"
            value={signed(money(p.adjustment), Math.round(p.adjustment))}
          />
        )}
      </dl>
    </li>
  );
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <>
    <dt>{label}</dt>
    <dd className="text-right font-semibold text-ink tabular-nums">{value}</dd>
  </>
);
