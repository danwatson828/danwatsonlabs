"use client";

import { useMemo, useState } from "react";
import { LEAGUE_2026_27 as L, stretchWaived } from "@dwl/cba-rules";
import { money } from "@/lib/format";

const season = (i: number) => `${2026 + i}-${String((27 + i) % 100).padStart(2, "0")}`;

export function StretchCheck() {
  const [years, setYears] = useState(2);
  const [salaryM, setSalaryM] = useState("30");
  const [when, setWhen] = useState<"offseason" | "season">("offseason");
  const [deadM, setDeadM] = useState("0");

  const salary = Math.max(0, Number(salaryM) || 0) * 1_000_000;
  const remaining = useMemo(() => Array<number>(years).fill(salary), [years, salary]);
  const dead = Math.max(0, Number(deadM) || 0) * 1_000_000;
  const r = useMemo(
    () =>
      stretchWaived(
        { remaining, when, existingDeadMoney: [0, ...Array<number>(10).fill(dead)] },
        L,
      ),
    [remaining, when, dead],
  );
  const owed = remaining.reduce((a, b) => a + b, 0);
  const rows = Math.max(remaining.length, r.schedule.length);
  const spread = when === "season" ? r.schedule.slice(1) : r.schedule;

  return (
    <div className="flex flex-col gap-8">
      <div
        role="status"
        className={`flex flex-col gap-2 rounded-lg border p-4 ${r.allowed ? "bg-accent-soft" : "bg-low-soft"}`}
      >
        <p className="text-lead text-ink">
          {r.allowed
            ? `Stretching turns ${money(owed)} over ${years} ${years === 1 ? "season" : "seasons"} into ${money(spread[0] ?? 0)} a season for ${spread.length} seasons${when === "season" ? `, after this season's ${money(remaining[0]!)}` : ""}.`
            : `Can't stretch. ${r.reason}`}
        </p>
        <p className="text-footer text-muted-foreground">CBA: {r.rule}</p>
      </div>

      <fieldset className="flex flex-col gap-4 rounded-lg border p-4">
        <legend className="px-1 text-link text-muted-foreground">The player you waive</legend>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            Salary a season ($M)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={salaryM}
              onChange={(e) => setSalaryM(e.target.value)}
              className="w-24 rounded-md border bg-background px-3 py-2 text-ink"
            />
          </label>
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            Seasons left, this one included
            <select
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
              className="rounded-md border bg-background px-3 py-2 text-ink"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="When you waive him">
          {(
            [
              ["offseason", "July 1 – Aug 31 (before the season)"],
              ["season", "Sept 1 – June 30 (during the season)"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-link text-ink">
              <input
                type="radio"
                name="when"
                checked={when === value}
                onChange={() => setWhen(value)}
                className="size-4 accent-accent"
              />
              {label}
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2 text-link text-muted-foreground">
          Other waived salary already on the books each future season ($M)
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step={0.1}
            value={deadM}
            onChange={(e) => setDeadM(e.target.value)}
            className="w-24 rounded-md border bg-background px-3 py-2 text-ink"
          />
        </label>
      </fieldset>

      <table className="w-full rounded-lg border text-blurb">
        <caption className="sr-only">Cap charge by season</caption>
        <thead>
          <tr className="border-b text-left text-link text-muted-foreground">
            <th className="p-3 font-normal">Season</th>
            <th className="p-3 text-right font-normal">Just waive</th>
            <th className="p-3 text-right font-normal">Waive and stretch</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i}>
              <th scope="row" className="p-3 text-left font-semibold text-ink">
                {season(i)}
              </th>
              <td className="p-3 text-right tabular-nums text-ink">
                {remaining[i] ? money(remaining[i]) : "–"}
              </td>
              <td className="p-3 text-right tabular-nums text-ink">
                {r.allowed && r.schedule[i] ? money(r.schedule[i]) : "–"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-footer text-muted-foreground">
        Same total either way: stretching lowers each season&apos;s hit but keeps it on the books
        longer. Not modeled: buyouts, salary saved if another team signs him, and waiver claims.
      </p>
    </div>
  );
}
