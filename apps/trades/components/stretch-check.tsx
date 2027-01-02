"use client";

import { useMemo, useState } from "react";
import { capPosition, LEAGUE_2026_27 as L, stretchWaived } from "@dwl/cba-rules";
import { capStatus } from "@/lib/cap-status";
import type { ExampleTeam } from "@/lib/example-league";
import { money } from "@/lib/format";

const season = (i: number) => `${2026 + i}-${String((27 + i) % 100).padStart(2, "0")}`;

const toM = (n: number) => String(Math.round(n / 10_000) / 100);

export function StretchCheck({
  teams,
  initialTeam,
}: {
  teams: ExampleTeam[];
  initialTeam?: string;
}) {
  const [code, setCode] = useState(
    teams.some((t) => t.code === initialTeam) ? initialTeam! : teams[0]!.code,
  );
  const team = teams.find((t) => t.code === code)!;
  const [playerName, setPlayerName] = useState("");
  const [years, setYears] = useState(2);
  const [salaryM, setSalaryM] = useState("30");
  const [when, setWhen] = useState<"offseason" | "season">(() => {
    // July and August are the offseason window (Art. VII §7(d)(6)); start on whichever it is now.
    const month = new Date().getMonth();
    return month === 6 || month === 7 ? "offseason" : "season";
  });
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

  // This season's payroll if the player is on it: his salary comes off, his charge goes on.
  const onRoster = team.players.some((p) => p.name === playerName);
  const thisSeason = r.allowed ? (r.schedule[0] ?? 0) : (remaining[0] ?? 0);
  const before = team.teamSalary;
  const after = onRoster ? before - (remaining[0] ?? 0) + thisSeason : before + thisSeason;
  const statusBefore = capStatus(capPosition({ teamSalary: before }, L)).label;
  const statusAfter = capStatus(capPosition({ teamSalary: after }, L)).label;

  function pickPlayer(name: string) {
    setPlayerName(name);
    const p = team.players.find((x) => x.name === name);
    if (p) setSalaryM(toM(p.salary));
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="status"
        className={`flex flex-col gap-2 rounded-md border p-3 md:p-4 ${r.allowed ? "bg-accent-soft" : "bg-low-soft"}`}
      >
        <p className="text-lead text-ink">
          {r.allowed
            ? `Stretching turns ${money(owed)} over ${years} ${years === 1 ? "season" : "seasons"} into ${money(spread[0] ?? 0)} a season for ${spread.length} seasons${when === "season" ? `, after this season's ${money(remaining[0]!)}` : ""}.`
            : `Can't stretch. ${r.reason}`}
        </p>
        <p className="text-footer text-muted-foreground">CBA: {r.rule}</p>
      </div>

      <fieldset className="panel flex flex-col gap-4 p-3 md:p-4">
        <legend className="label float-left w-full">The player you waive</legend>
        <div className="flex flex-wrap gap-4">
          <select
            aria-label="Team"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setPlayerName("");
            }}
            className="w-full min-w-0 rounded-md border bg-background px-3 py-2 font-semibold text-ink sm:w-auto"
          >
            {teams.map((t) => (
              <option key={t.code} value={t.code}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Player"
            value={playerName}
            onChange={(e) => pickPlayer(e.target.value)}
            className="w-full min-w-0 rounded-md border bg-background px-3 py-2 text-ink sm:w-auto"
          >
            <option value="">Any player (type a salary)</option>
            {[...team.players]
              .sort((a, b) => b.salary - a.salary)
              .map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}, {money(p.salary)}
                </option>
              ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-link text-muted-foreground">
            Salary a season ($M)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={salaryM}
              onChange={(e) => {
                setSalaryM(e.target.value);
                setPlayerName("");
              }}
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

      <section className="flex flex-col gap-2 panel p-3 md:p-4">
        <h2 className="text-heading text-ink">{team.name} this season</h2>
        <p className="text-blurb text-body">
          Payroll goes from{" "}
          <span className="font-semibold text-ink tabular-nums">{money(before)}</span> (
          {statusBefore}) to{" "}
          <span className="font-semibold text-ink tabular-nums">{money(after)}</span> ({statusAfter}
          ){onRoster ? "" : ", counting the waived salary on top of the roster"}.
          {!onRoster && " Pick a player above to take his salary off."}
        </p>
        <p className="text-footer text-muted-foreground">
          Payroll includes money already owed to players the team has let go.
        </p>
      </section>

      <table className="panel w-full text-blurb">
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
