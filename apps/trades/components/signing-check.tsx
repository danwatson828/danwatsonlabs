"use client";

import { useMemo, useState } from "react";
import { EXCEPTION_LABEL, LEAGUE_2026_27, signingOptions } from "@dwl/cba-rules";
import type { ExampleTeam } from "@/lib/example-league";
import { money } from "@/lib/format";

export function SigningCheck({
  teams,
  initialTeam,
}: {
  teams: ExampleTeam[];
  initialTeam?: string;
}) {
  const [code, setCode] = useState(
    teams.some((t) => t.code === initialTeam) ? initialTeam! : teams[0]!.code,
  );
  const [salaryM, setSalaryM] = useState("8");
  const [years, setYears] = useState(2);
  const [minimum, setMinimum] = useState(false);
  const team = teams.find((t) => t.code === code)!;
  const salary = Math.max(0, Number(salaryM) || 0) * 1_000_000;

  const result = useMemo(
    () =>
      signingOptions(
        { teamSalary: team.teamSalary, hardCappedAt: team.hardCappedAt },
        { firstYearSalary: salary, years, minimum },
        LEAGUE_2026_27,
      ),
    [team, salary, years, minimum],
  );

  return (
    <div className="flex flex-col gap-8">
      <p
        role="status"
        className={`rounded-lg border p-4 text-lead text-ink ${result.best ? "bg-accent-soft" : "bg-low-soft"}`}
      >
        {team.name}. {result.headline}
        {result.best?.hardCapAfter &&
          ` It's then hard-capped at the ${result.best.hardCapAfter} apron for the season.`}
      </p>

      <fieldset className="flex flex-col gap-4 rounded-lg border p-4">
        <legend className="px-1 text-link text-muted-foreground">The offer</legend>
        <select
          aria-label="Team"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="rounded-md border bg-background px-3 py-2 font-semibold text-ink"
        >
          {teams.map((t) => (
            <option key={t.code} value={t.code}>
              {t.name}
            </option>
          ))}
        </select>
        <p className="text-footer text-muted-foreground">
          {team.note} · payroll {money(team.teamSalary)}
        </p>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            First-year salary ($M)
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
            Seasons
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
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            <input
              type="checkbox"
              checked={minimum}
              onChange={(e) => setMinimum(e.target.checked)}
              className="size-4 accent-accent"
            />
            Minimum contract
          </label>
        </div>
      </fieldset>

      <ul className="flex flex-col divide-y rounded-lg border">
        {result.options.map((o) => (
          <li key={o.exception} className="flex flex-col gap-1 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <span className="font-semibold text-ink">{EXCEPTION_LABEL[o.exception]}</span>
              <span
                className={`text-link font-semibold ${o.fits ? "text-accent" : o.available ? "text-low" : "text-muted-foreground"}`}
              >
                {o.fits ? "Fits" : o.available ? "Doesn't fit" : "Not available"}
              </span>
            </div>
            <p className="text-blurb">
              {o.available && o.exception !== "minimum" && (
                <>
                  Up to {money(o.maxFirstYear)}
                  {o.maxYears ? `, ${o.maxYears} seasons` : ""}.{" "}
                </>
              )}
              {o.reason}
            </p>
            <p className="text-footer text-muted-foreground">CBA: {o.rules.join(" · ")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
