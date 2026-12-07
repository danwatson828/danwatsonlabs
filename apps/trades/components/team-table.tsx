"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { TeamLogo } from "@/components/team-mark";
import { CapChip, m1, signed } from "@/components/ui";
import type { TeamSummary } from "@/lib/league";

export interface TeamRowView extends TeamSummary {
  rotationRank: number;
  overTax: number;
}

type Key =
  "name" | "record" | "rotationRank" | "netRank" | "payroll" | "overTax" | "next" | "surplus";
const COLS: { key: Key; label: string; num?: boolean; asc?: boolean; title?: string }[] = [
  { key: "record", label: "W–L", num: true, title: "Last season" },
  { key: "netRank", label: "Net rk", num: true, asc: true, title: "Net rating rank last season" },
  {
    key: "rotationRank",
    label: "Rot rk",
    num: true,
    asc: true,
    title: "Top 8 projected players, summed",
  },
  { key: "payroll", label: "26-27 $", num: true },
  { key: "overTax", label: "vs tax", num: true },
  { key: "next", label: "27-28 $", num: true, title: "Already committed" },
  { key: "surplus", label: "Deal value", num: true, title: "Worth minus pay over every contract" },
];

/** All 30 teams on one screen. Sort any column; click a team to open its workspace. */
export function TeamTable({ teams }: { teams: TeamRowView[] }) {
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: "payroll", desc: true });
  const [conf, setConf] = useState("");
  const rows = useMemo(() => {
    const val = (t: TeamRowView): number | string =>
      sort.key === "record"
        ? (t.wins ?? 0)
        : sort.key === "name"
          ? t.name
          : ((t[sort.key] as number) ?? 99);
    return teams
      .filter((t) => !conf || t.conference === conf)
      .toSorted((a, b) => {
        const x = val(a);
        const y = val(b);
        return (x < y ? -1 : x > y ? 1 : 0) * (sort.desc ? -1 : 1);
      });
  }, [teams, sort, conf]);

  return (
    <section className="panel">
      <div className="panel-head">
        <span>League · {rows.length} teams</span>
        <span className="flex gap-1 normal-case tracking-normal">
          {["", "East", "West"].map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={conf === c}
              onClick={() => setConf(c)}
              className="chip border-border text-muted-foreground aria-pressed:border-ink/40 aria-pressed:text-ink"
            >
              {c || "All"}
            </button>
          ))}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="dt">
          <thead>
            <tr>
              <th className="sticky left-0 bg-panel">Team</th>
              {COLS.map((c) => (
                <th key={c.key} className={c.num ? "num" : ""} title={c.title}>
                  <button
                    type="button"
                    className="uppercase hover:text-ink"
                    onClick={() =>
                      setSort((s) =>
                        s.key === c.key
                          ? { key: c.key, desc: !s.desc }
                          : { key: c.key, desc: !c.asc },
                      )
                    }
                  >
                    {c.label}
                    {sort.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
                  </button>
                </th>
              ))}
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.code}>
                <td className="sticky left-0 bg-panel">
                  <Link
                    href={`/team/${t.code}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-ink hover:underline"
                  >
                    <TeamLogo code={t.code} />
                    {t.name}
                  </Link>
                </td>
                <td className="num">{t.wins !== undefined ? `${t.wins}–${t.losses}` : "–"}</td>
                <td className="num">{t.netRank ?? "–"}</td>
                <td className="num">{t.rotationRank}</td>
                <td className="num">{m1(t.payroll)}</td>
                <td className={`num ${t.overTax > 0 ? "text-low" : ""}`}>{signed(t.overTax)}</td>
                <td className="num">{m1(t.next)}</td>
                <td className={`num ${t.surplus < 0 ? "text-low" : "text-accent"}`}>
                  {signed(t.surplus)}
                </td>
                <td className="whitespace-nowrap">
                  <CapChip position={t.position} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
