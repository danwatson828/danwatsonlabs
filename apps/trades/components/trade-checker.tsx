"use client";

import { useMemo, useState } from "react";
import { checkTrade, LEAGUE_2026_27, type TeamStatus, type TeamVerdict } from "@dwl/cba-rules";
import type { ExampleTeam } from "@/lib/example-league";
import { money } from "@/lib/format";

const LABEL: Record<TeamStatus, string> = {
  legal: "Works",
  not_legal: "Doesn't work",
  needs_consent: "Needs a player's OK",
  needs_roster_move: "Needs a roster move",
  cant_tell: "Can't tell yet",
};

const today = () => new Date().toISOString().slice(0, 10);

export function TradeChecker({
  teams,
  initialTeam,
}: {
  teams: ExampleTeam[];
  initialTeam?: string;
}) {
  const start = teams.some((t) => t.code === initialTeam) ? initialTeam! : teams[0]!.code;
  const [codeA, setCodeA] = useState(start);
  const [codeB, setCodeB] = useState(teams.find((t) => t.code !== start)!.code);
  const [sendA, setSendA] = useState<string[]>([]);
  const [sendB, setSendB] = useState<string[]>([]);
  const [date, setDate] = useState(today);

  const teamA = teams.find((t) => t.code === codeA)!;
  const teamB = teams.find((t) => t.code === codeB)!;
  const ready = sendA.length + sendB.length > 0;

  const verdicts = useMemo(() => {
    if (!ready) return [];
    const side = (team: ExampleTeam, out: string[], other: ExampleTeam, inc: string[]) => {
      const outgoing = team.players.filter((p) => out.includes(p.name));
      const incoming = other.players.filter((p) => inc.includes(p.name));
      const sum = (xs: { salary: number }[]) => xs.reduce((a, b) => a + b.salary, 0);
      return {
        team: team.name,
        teamSalaryBefore: team.teamSalary,
        apronSalaryAfter: team.teamSalary - sum(outgoing) + sum(incoming),
        usedTaxpayerMle: team.usedTaxpayerMle,
        hardCappedAt: team.hardCappedAt,
        phase: "regular_season" as const,
        rosterBefore: team.rosterSize,
        outgoing,
        incoming,
      };
    };
    return checkTrade(
      {
        tradeDate: date,
        teams: [side(teamA, sendA, teamB, sendB), side(teamB, sendB, teamA, sendA)],
      },
      LEAGUE_2026_27,
    );
  }, [ready, date, teamA, teamB, sendA, sendB]);

  const pickTeam = (which: "A" | "B", code: string) => {
    if (which === "A") {
      setCodeA(code);
      setSendA([]);
    } else {
      setCodeB(code);
      setSendB([]);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      {ready && <Summary verdicts={verdicts} />}

      <div className="grid gap-6 md:grid-cols-2">
        <TeamPicker
          teams={teams}
          label="Team 1"
          team={teamA}
          otherCode={codeB}
          selected={sendA}
          onTeam={(c) => pickTeam("A", c)}
          onToggle={(n) => setSendA((s) => toggle(s, n))}
        />
        <TeamPicker
          teams={teams}
          label="Team 2"
          team={teamB}
          otherCode={codeA}
          selected={sendB}
          onTeam={(c) => pickTeam("B", c)}
          onToggle={(n) => setSendB((s) => toggle(s, n))}
        />
      </div>

      <label className="flex flex-wrap items-center gap-3 text-link text-muted-foreground">
        Trade date
        <input
          type="date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="rounded-md border bg-background px-3 py-2 text-ink"
        />
      </label>

      {ready && (
        <div className="grid gap-6 md:grid-cols-2">
          {verdicts.map((v) => (
            <VerdictCard key={v.team} v={v} />
          ))}
        </div>
      )}
    </div>
  );
}

const toggle = (list: string[], name: string) =>
  list.includes(name) ? list.filter((n) => n !== name) : [...list, name];

function Summary({ verdicts }: { verdicts: TeamVerdict[] }) {
  const bad = verdicts.filter((v) => v.status !== "legal");
  const text =
    bad.length === 0
      ? "This trade works for both teams."
      : bad
          .map((v) => `${v.team}: ${LABEL[v.status].toLowerCase()}. ${v.reasons[0] ?? ""}`)
          .join(" ");
  return (
    <p
      role="status"
      className={`rounded-lg border p-4 text-lead ${bad.length === 0 ? "bg-accent-soft text-ink" : "bg-low-soft text-ink"}`}
    >
      {text}
    </p>
  );
}

function TeamPicker(props: {
  teams: ExampleTeam[];
  label: string;
  team: ExampleTeam;
  otherCode: string;
  selected: string[];
  onTeam: (code: string) => void;
  onToggle: (name: string) => void;
}) {
  const { team } = props;
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
      <legend className="px-1 text-link text-muted-foreground">{props.label} sends</legend>
      <select
        aria-label={`${props.label} team`}
        value={team.code}
        onChange={(e) => props.onTeam(e.target.value)}
        className="rounded-md border bg-background px-3 py-2 font-semibold text-ink"
      >
        {props.teams
          .filter((t) => t.code !== props.otherCode)
          .map((t) => (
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
                checked={props.selected.includes(p.name)}
                onChange={() => props.onToggle(p.name)}
                className="mt-1 size-4 accent-accent"
              />
              <span className="flex flex-1 flex-col">
                <span className="flex justify-between gap-3 text-ink">
                  <span>
                    {p.name} <span className="text-muted-foreground">{p.position}</span>
                  </span>
                  <span className="tabular-nums">{money(p.salary)}</span>
                </span>
                {p.note && <span className="text-footer text-muted-foreground">{p.note}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

function VerdictCard({ v }: { v: TeamVerdict }) {
  const ok = v.status === "legal";
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4">
      <h3 className="flex items-baseline justify-between gap-3">
        <span className="font-semibold text-ink">{v.team}</span>
        <span className={`text-link font-semibold ${ok ? "text-accent" : "text-low"}`}>
          {LABEL[v.status]}
        </span>
      </h3>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-blurb">
        {(ok ? [v.matching.explanation] : v.reasons).map((r) => (
          <li key={r}>{r}</li>
        ))}
        {v.hardCapAfter && ok && (
          <li>Hard-capped at the {v.hardCapAfter} apron for the rest of the season.</li>
        )}
      </ul>
      {v.rules.length > 0 && (
        <p className="text-footer text-muted-foreground">CBA: {v.rules.join(" · ")}</p>
      )}
    </section>
  );
}
