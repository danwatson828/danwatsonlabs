"use client";

import { useMemo, useState } from "react";
import { findTrades, LEAGUE_2026_27, type Roster, type TeamStatus } from "@dwl/cba-rules";
import type { ExampleTeam } from "@/lib/example-league";
import { money } from "@/lib/format";

const CONDITION: Record<TeamStatus, string> = {
  legal: "",
  not_legal: "",
  needs_consent: "needs a player's OK",
  needs_roster_move: "needs a roster move",
  cant_tell: "can't tell yet",
};

const toRoster = (t: ExampleTeam): Roster => ({
  team: t.name,
  teamSalary: t.teamSalary,
  usedTaxpayerMle: t.usedTaxpayerMle,
  hardCappedAt: t.hardCappedAt,
  rosterSize: t.rosterSize,
  players: t.players,
});

const today = () => new Date().toISOString().slice(0, 10);

export function TradeSearch({
  teams,
  initialTeam,
}: {
  teams: ExampleTeam[];
  initialTeam?: string;
}) {
  const [code, setCode] = useState(
    teams.some((t) => t.code === initialTeam) ? initialTeam! : teams[0]!.code,
  );
  const [sending, setSending] = useState<string[]>([]);
  const [maxIncoming, setMaxIncoming] = useState(2);
  const team = teams.find((t) => t.code === code)!;

  const result = useMemo(() => {
    if (sending.length === 0) return null;
    return findTrades(
      {
        tradeDate: today(),
        team: toRoster(team),
        sending,
        partners: teams.filter((t) => t.code !== code).map(toRoster),
        maxIncoming,
      },
      LEAGUE_2026_27,
    );
  }, [code, team, teams, sending, maxIncoming]);

  const clean = result?.options.filter((o) => o.works).length ?? 0;

  return (
    <div className="flex flex-col gap-8">
      {result && (
        <p role="status" className="rounded-lg border bg-accent-soft p-4 text-lead text-ink">
          {result.options.length === 0
            ? `None of the ${result.checked} packages we tried works. Try sending different players.`
            : `${clean} of ${result.checked} packages work outright${
                result.options.length > clean
                  ? `; ${result.options.length - clean} more work with a condition`
                  : ""
              }.`}
        </p>
      )}

      <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
        <legend className="px-1 text-link text-muted-foreground">Your team moves</legend>
        <select
          aria-label="Your team"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setSending([]);
          }}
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
        <ul className="flex flex-col divide-y">
          {team.players.map((p) => (
            <li key={p.name}>
              <label className="flex cursor-pointer items-start gap-3 py-3">
                <input
                  type="checkbox"
                  checked={sending.includes(p.name)}
                  onChange={() =>
                    setSending((s) =>
                      s.includes(p.name) ? s.filter((n) => n !== p.name) : [...s, p.name],
                    )
                  }
                  className="mt-1 size-4 accent-accent"
                />
                <span className="flex flex-1 justify-between gap-3 text-ink">
                  <span>
                    {p.name} <span className="text-muted-foreground">{p.position}</span>
                  </span>
                  <span className="tabular-nums">{money(p.salary)}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <label className="flex flex-wrap items-center gap-3 text-link text-muted-foreground">
          Take back up to
          <select
            value={maxIncoming}
            onChange={(e) => setMaxIncoming(Number(e.target.value))}
            className="rounded-md border bg-background px-3 py-2 text-ink"
          >
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "player" : "players"}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      {result && result.options.length > 0 && (
        <ol className="flex flex-col gap-4">
          {result.options.map((o) => {
            const conditions = o.verdicts
              .filter((v) => v.status !== "legal")
              .map((v) => `${v.team} ${CONDITION[v.status]}`);
            return (
              <li
                key={`${o.partner}:${o.incoming.map((p) => p.name).join()}`}
                className="flex flex-col gap-2 rounded-lg border p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <span className="font-semibold text-ink">
                    {o.partner} sends {o.incoming.map((p) => p.name).join(" + ")}
                  </span>
                  <span
                    className={`text-link font-semibold ${o.works ? "text-accent" : "text-low"}`}
                  >
                    {o.works ? "Works" : "Works if…"}
                  </span>
                </div>
                <p className="text-blurb">
                  You take back {money(o.incoming.reduce((a, p) => a + p.salary, 0))} (
                  {o.salaryChange >= 0 ? "+" : "−"}
                  {money(Math.abs(o.salaryChange))} payroll).
                  {conditions.length > 0 && ` Condition: ${conditions.join("; ")}.`}
                </p>
                <details className="text-footer text-muted-foreground">
                  <summary className="cursor-pointer">Why</summary>
                  <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
                    {o.verdicts.map((v) => (
                      <li key={v.team}>
                        {v.team}:{" "}
                        {v.status === "legal" ? v.matching.explanation : v.reasons.join(" ")}
                        {v.hardCapAfter && ` Hard-capped at the ${v.hardCapAfter} apron after.`}
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
