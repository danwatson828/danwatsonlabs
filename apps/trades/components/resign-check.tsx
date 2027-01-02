"use client";

import { useMemo, useState } from "react";
import { type BirdStatus, capHold, LEAGUE_2026_27 as L, resignOwnFreeAgent } from "@dwl/cba-rules";
import { money } from "@/lib/format";

const RIGHTS: { value: BirdStatus; label: string }[] = [
  { value: "full", label: "3+ seasons with us (Bird rights)" },
  { value: "early", label: "2 seasons with us (Early Bird)" },
  { value: "none", label: "1 season with us (Non-Bird)" },
];

export function ResignCheck() {
  const [bird, setBird] = useState<BirdStatus>("full");
  const [priorM, setPriorM] = useState("12");
  const [yos, setYos] = useState(6);
  const [avgM, setAvgM] = useState("");

  const prior = Math.max(0, Number(priorM) || 0) * 1_000_000;
  const avg = Number(avgM) > 0 ? Number(avgM) * 1_000_000 : undefined;
  const fa = { bird, priorSalary: prior, yearsOfService: yos, averageSalaryPriorYear: avg };
  const r = useMemo(() => resignOwnFreeAgent(fa, L), [bird, prior, yos, avg]); // eslint-disable-line react-hooks/exhaustive-deps
  const holdHigh = capHold(fa, 0, L);
  const holdLow = capHold(fa, Infinity, L);

  return (
    <div className="flex flex-col gap-3">
      <div
        role="status"
        className="flex flex-col gap-1 rounded-md border bg-accent-soft p-3 md:p-4"
      >
        <p className="text-lead text-ink">
          We can pay him up to {money(r.maxFirstYear)} next season, for{" "}
          {r.minSeasons === 2 ? "2 to " : "up to "}
          {r.maxSeasons} seasons, with raises of up to {r.raisePercent}% a year.
          {bird === "full" && " That's his max, and it can take us over the cap."}
        </p>
        {r.note && <p className="text-footer text-muted-foreground">{r.note}</p>}
        <p className="text-footer text-muted-foreground">CBA: {r.rule}</p>
      </div>

      <fieldset className="panel flex flex-col gap-4 p-3 md:p-4">
        <legend className="label float-left w-full">Our free agent</legend>
        <select
          aria-label="How long he's been with us"
          value={bird}
          onChange={(e) => setBird(e.target.value as BirdStatus)}
          className="w-full min-w-0 rounded-md border bg-background px-3 py-2 font-semibold text-ink"
        >
          {RIGHTS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            Last salary ($M)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={priorM}
              onChange={(e) => setPriorM(e.target.value)}
              className="w-24 rounded-md border bg-background px-3 py-2 text-ink"
            />
          </label>
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            Years in the league
            <select
              value={yos}
              onChange={(e) => setYos(Number(e.target.value))}
              className="rounded-md border bg-background px-3 py-2 text-ink"
            >
              {Array.from({ length: 16 }, (_, n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {bird === "early" && (
            <label className="flex items-center gap-2 text-link text-muted-foreground">
              Last season&apos;s average salary ($M, optional)
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step={0.1}
                value={avgM}
                onChange={(e) => setAvgM(e.target.value)}
                className="w-24 rounded-md border bg-background px-3 py-2 text-ink"
              />
            </label>
          )}
        </div>
      </fieldset>

      <section className="flex flex-col gap-2 panel p-3 md:p-4">
        <h2 className="text-heading text-ink">Until he signs</h2>
        <p className="text-blurb text-body">
          He stays on our cap as a hold:{" "}
          {bird === "full" ? (
            <>
              <span className="font-semibold text-ink tabular-nums">{money(holdHigh)}</span> if his
              salary was at least the league&apos;s estimated average, or{" "}
              <span className="font-semibold text-ink tabular-nums">{money(holdLow)}</span> if it
              was below.
            </>
          ) : (
            <span className="font-semibold text-ink tabular-nums">{money(holdHigh)}</span>
          )}{" "}
          Renouncing him clears the hold, and his rights with it.
        </p>
        <p className="text-footer text-muted-foreground">CBA: Art. VII §4(d)</p>
      </section>
    </div>
  );
}
