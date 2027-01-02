"use client";

import { useState } from "react";
import { capPosition, taxBill, taxBracket, type LeagueYear } from "@dwl/cba-rules";
import { Tip } from "@/components/tip";
import { CapChip, m1 } from "@/components/ui";
import { TAX_SOURCE } from "@/lib/tax-history";

/**
 * Move payroll and see the tax, the apron and the cost of the next dollar. Every number comes
 * from cba-rules (capPosition, taxBill: Art. VII §2(d), §2(e)); this only drives them.
 */

const RANGE = 40_000_000;
const STEP = 250_000;
const rate = (r: number) => `$${r.toFixed(2)}`;

export function TaxCalculator({
  payroll,
  league,
  isRepeater,
}: {
  payroll: number;
  league: LeagueYear;
  /** Their tax history puts them on the repeater rates this season. */
  isRepeater: boolean;
}) {
  const [delta, setDelta] = useState(0);
  const [repeater, setRepeater] = useState(isRepeater);
  const after = payroll + delta;
  const bill = taxBill({ taxSalary: after, repeater }, league);
  const today = taxBill({ taxSalary: payroll, repeater }, league);
  const next = taxBill({ taxSalary: after + 1_000_000, repeater }, league).amount - bill.amount;
  const pos = capPosition({ teamSalary: after }, league);
  const width = taxBracket(league);
  const shown = Math.max(4, bill.brackets.length);
  // Rates for brackets this payroll doesn't reach, from the engine, not copied here.
  const rates = taxBill({ taxSalary: league.taxLevel + width * shown, repeater }, league).brackets;
  const presets = [
    { label: "Today", to: payroll },
    { label: "Under the tax", to: league.taxLevel - 1 },
    { label: "Under 1st apron", to: league.firstApron - 1 },
    { label: "Under 2nd apron", to: league.secondApron - 1 },
  ].filter((p) => p.to === payroll || Math.abs(p.to - payroll) <= RANGE);

  return (
    <section className="panel" aria-label="Tax calculator">
      <h2 className="panel-head">
        <span>Tax calculator</span>
        <span className="flex gap-1 normal-case tracking-normal" role="radiogroup">
          {[false, true].map((r) => (
            <button
              key={String(r)}
              type="button"
              role="radio"
              aria-checked={repeater === r}
              onClick={() => setRepeater(r)}
              className="rounded border px-2 py-0.5 text-footer font-semibold text-muted-foreground aria-checked:border-ink aria-checked:bg-ink aria-checked:text-background"
            >
              {r ? "Repeater" : "Standard"}
            </button>
          ))}
        </span>
      </h2>
      <div className="flex flex-col gap-3 p-3">
        <label className="flex flex-col gap-1">
          <span className="flex items-baseline justify-between text-link">
            <span className="label">Payroll this season</span>
            <span className="tabular-nums text-ink">
              <strong>{m1(after)}</strong>
              {delta !== 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  ({delta > 0 ? "+" : "−"}
                  {m1(Math.abs(delta))})
                </span>
              )}
            </span>
          </span>
          <input
            type="range"
            min={-RANGE}
            max={RANGE}
            step={STEP}
            value={delta}
            onChange={(e) => setDelta(Number(e.target.value))}
            className="w-full accent-(--court)"
            aria-valuetext={`${m1(after)} payroll`}
          />
        </label>
        <div className="flex flex-wrap gap-1">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setDelta(Math.round((p.to - payroll) / STEP) * STEP)}
              className="chip border-border text-ink hover:bg-slot"
            >
              {p.label}
            </button>
          ))}
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <div>
            <dt className="label">
              <Tip term="tax">Tax bill</Tip>
            </dt>
            <dd className={`text-stat font-semibold tabular-nums ${bill.amount ? "text-low" : ""}`}>
              {bill.amount ? m1(bill.amount) : "None"}
            </dd>
            {delta !== 0 && (
              <dd className="text-footer tabular-nums text-muted-foreground">
                {bill.amount - today.amount <= 0 ? "saves " : "adds "}
                {m1(Math.abs(bill.amount - today.amount))} vs today
              </dd>
            )}
          </div>
          <div>
            <dt className="label">Salary plus tax</dt>
            <dd className="text-stat font-semibold tabular-nums">{m1(after + bill.amount)}</dd>
          </div>
          <div>
            <dt className="label">
              <Tip term="marginal">Next $1M costs</Tip>
            </dt>
            <dd className="text-link font-semibold tabular-nums">
              {m1(1_000_000 + next)}{" "}
              <span className="font-normal text-muted-foreground">
                ({next > 0 ? `${rate(next / 1_000_000)} tax per $1` : "no tax"})
              </span>
            </dd>
          </div>
          <div>
            <dt className="label">Status</dt>
            <dd className="pt-0.5">
              <CapChip position={pos} />
            </dd>
          </div>
        </dl>

        <div aria-label="Tax brackets">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-x-0.5 gap-y-2">
            {Array.from({ length: shown }, (_, i) => {
              const b = bill.brackets[i];
              const fill = b ? (b.to - b.from) / width : 0;
              const r = rates[i]?.rate;
              return (
                <div key={i} className="flex flex-col gap-0.5">
                  <div className="h-2.5 overflow-hidden rounded-sm bg-slot">
                    <div className="h-full bg-low/70" style={{ width: `${fill * 100}%` }} />
                  </div>
                  <span className="text-footer tabular-nums text-muted-foreground">
                    {r !== undefined ? `${rate(r)}/$` : ""}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="text-footer text-muted-foreground">
            Each bar is a {m1(width)} bracket over the tax line ({m1(league.taxLevel)}), with its
            rate per dollar; filled: what this payroll uses.
          </p>
        </div>

        <p className="text-footer text-muted-foreground">
          The bill is set at the start of the last regular-season game (Apr 11). Trades, the main
          way to cut it, end Feb 11. Repeater rates apply after three tax years in the last four.
          This team {isRepeater ? "is a repeater" : "isn't one"} this season (
          <a href={TAX_SOURCE.url} className="underline">
            {TAX_SOURCE.name}
          </a>
          ). Rules: CBA Art. VII §2(d).
        </p>
      </div>
    </section>
  );
}
