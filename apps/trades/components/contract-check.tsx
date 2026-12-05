"use client";

import { useMemo, useState } from "react";
import { type BirdStatus, checkContract, LEAGUE_2026_27 as L } from "@dwl/cba-rules";
import { money } from "@/lib/format";

const SEASONS = ["2026-27", "2027-28", "2028-29", "2029-30", "2030-31"];
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

const WHO: { value: BirdStatus; label: string }[] = [
  { value: "none", label: "Signing with a new team" },
  { value: "early", label: "Re-signing, 2 seasons with his team (Early Bird)" },
  { value: "full", label: "Re-signing, 3+ seasons with his team (Bird)" },
];

export function ContractCheck() {
  const [yos, setYos] = useState(5);
  const [bird, setBird] = useState<BirdStatus>("none");
  const [firstM, setFirstM] = useState("25");
  const [priorM, setPriorM] = useState("");
  const [seasons, setSeasons] = useState(4);
  const [raise, setRaise] = useState(5);

  const first = Math.max(0, Number(firstM) || 0) * 1_000_000;
  const prior = Number(priorM) > 0 ? Number(priorM) * 1_000_000 : undefined;
  const salaries = useMemo(
    () => Array.from({ length: seasons }, (_, i) => Math.round(first * (1 + (raise / 100) * i))),
    [first, seasons, raise],
  );
  const v = useMemo(
    () => checkContract({ yearsOfService: yos, bird, priorSalary: prior, salaries }, L),
    [yos, bird, prior, salaries],
  );
  const total = salaries.reduce((a, b) => a + b, 0);
  // One line per rule: a raise that's too big repeats every season.
  const problems = v.problems.filter(
    (p, i) => v.problems.findIndex((q) => q.rule === p.rule) === i,
  );

  return (
    <div className="flex flex-col gap-8">
      <div
        role="status"
        className={`flex flex-col gap-2 rounded-lg border p-4 ${v.ok ? "bg-accent-soft" : "bg-low-soft"}`}
      >
        <p className="text-lead text-ink">
          {v.ok
            ? `Yes. ${money(total)} over ${seasons} ${seasons === 1 ? "season" : "seasons"} is allowed.`
            : `No. ${problems[0]!.message}`}
        </p>
        {problems.slice(1).map((p) => (
          <p key={p.message} className="text-blurb text-ink">
            Also: {p.message}
          </p>
        ))}
        {!v.ok && (
          <p className="text-footer text-muted-foreground">
            CBA: {problems.map((p) => p.rule).join(" · ")}
          </p>
        )}
      </div>

      <fieldset className="flex flex-col gap-4 rounded-lg border p-4">
        <legend className="px-1 text-link text-muted-foreground">The contract</legend>
        <select
          aria-label="Who he's signing with"
          value={bird}
          onChange={(e) => setBird(e.target.value as BirdStatus)}
          className="w-full min-w-0 rounded-md border bg-background px-3 py-2 font-semibold text-ink"
        >
          {WHO.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-4">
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
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            First-year salary ($M)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={firstM}
              onChange={(e) => setFirstM(e.target.value)}
              className="w-24 rounded-md border bg-background px-3 py-2 text-ink"
            />
          </label>
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            Seasons
            <select
              value={seasons}
              onChange={(e) => setSeasons(Number(e.target.value))}
              className="rounded-md border bg-background px-3 py-2 text-ink"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            Last salary ($M, optional)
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
        </div>
        <label className="flex flex-col gap-2 text-link text-muted-foreground">
          <span>
            Yearly raise: <span className="font-semibold text-ink">{raise}%</span> of the first
            season
          </span>
          <input
            type="range"
            min={-10}
            max={10}
            step={0.5}
            value={raise}
            onChange={(e) => setRaise(Number(e.target.value))}
            className="accent-accent"
          />
        </label>
      </fieldset>

      <ul className="flex flex-col divide-y rounded-lg border">
        {salaries.map((s, i) => (
          <li key={SEASONS[i]} className="flex items-baseline justify-between gap-3 p-4">
            <span className="font-semibold text-ink">{SEASONS[i]}</span>
            <span className="tabular-nums text-ink">{dollars(s)}</span>
          </li>
        ))}
      </ul>

      <dl className="grid gap-4 sm:grid-cols-2">
        <Limit
          label="Most he can get in year 1"
          value={money(v.maxFirstYear)}
          note="Art. II §7(a)"
        />
        <Limit
          label="Least he can get in year 1"
          value={money(v.minFirstYear)}
          note="Art. II §6(a)"
        />
        <Limit
          label="Biggest yearly raise or cut"
          value={`${v.raisePercent}%`}
          note={`Of the first season. Art. VII §5(a)(${v.raisePercent === 8 ? 2 : 1})`}
        />
        <Limit label="Longest contract" value={`${v.maxSeasons} seasons`} note="Art. IX §1" />
      </dl>
      <p className="text-footer text-muted-foreground">
        Not checked: bonuses, minimums after year 1, extensions, and Bird players signed with an
        exception (they get 5%, not 8%).
      </p>
    </div>
  );
}

function Limit({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg border p-4">
      <dt className="text-link text-muted-foreground">{label}</dt>
      <dd className="text-heading font-semibold tabular-nums text-ink">{value}</dd>
      <dd className="text-footer text-muted-foreground">{note}</dd>
    </div>
  );
}
