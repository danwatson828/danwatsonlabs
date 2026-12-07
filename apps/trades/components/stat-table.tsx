"use client";

import { useState } from "react";
import { TeamMark } from "@/components/team-mark";
import type { Cell, Column, GameType, StatRow, StatTables, View } from "@/lib/profiles";
import { goodness, ordinal, shade, tone } from "@/lib/ranks";
import { Th } from "@/components/tip";

const VIEWS: { key: View; label: string }[] = [
  { key: "perGame", label: "Per game" },
  { key: "per36", label: "Per 36" },
  { key: "totals", label: "Totals" },
  { key: "advanced", label: "Advanced" },
];

interface Tip {
  row: StatRow;
  col: Column;
  cell: Cell;
  x: number;
  y: number;
}

export function StatTable({
  tables,
  missCount,
  qualify,
  advancedNote,
}: {
  tables: StatTables;
  missCount: number;
  qualify: Record<GameType, number>;
  /** Shown under the advanced view, e.g. which season's numbers are estimates. */
  advancedNote?: string;
}) {
  const [view, setView] = useState<View>("perGame");
  const [type, setType] = useState<GameType>("regular");
  const [tip, setTip] = useState<Tip | null>(null);
  const rows = tables.rows[type][view];
  const cols = tables.columns[view];
  const hasPlayoffs = tables.rows.playoff.perGame.length > 0;

  const show = (e: React.SyntheticEvent<HTMLElement>, row: StatRow, col: Column) => {
    const cell = row.cells[col.key];
    if (!cell || (cell.lg === undefined && cell.lo === undefined)) return setTip(null);
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ row, col, cell, x: r.left + r.width / 2, y: r.top });
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-2.5 py-1.5">
        <div role="tablist" aria-label="Stat view" className="flex gap-1">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              role="tab"
              aria-selected={view === v.key}
              onClick={() => setView(v.key)}
              className="rounded-sm px-2 py-0.5 text-link text-muted-foreground hover:bg-slot aria-selected:bg-ink aria-selected:text-panel"
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Season type">
          {(["regular", "playoff"] as const).map((t) => (
            <button
              key={t}
              role="radio"
              aria-checked={type === t}
              disabled={t === "playoff" && !hasPlayoffs}
              onClick={() => setType(t)}
              className="rounded-sm border px-2 py-0.5 text-link text-muted-foreground hover:bg-slot disabled:opacity-40 aria-checked:border-ink aria-checked:text-ink"
            >
              {t === "regular" ? "Regular season" : "Playoffs"}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto" onScroll={() => setTip(null)}>
        <table className="dt">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-panel">Season</th>
              <th>Team</th>
              {cols.map((c) => (
                <Th key={c.key} num tip={c.title}>
                  {c.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.key}
                className={
                  r.kind === "projection"
                    ? "bg-series-1/5 italic"
                    : r.kind === "career"
                      ? "border-t-2 font-semibold"
                      : ""
                }
              >
                <td className="sticky left-0 z-10 whitespace-nowrap bg-panel font-semibold text-ink">
                  {r.label}
                  {r.short && (
                    <span
                      className="cursor-help text-muted-foreground"
                      title={`Under ${qualify[type]} minutes: ranked anyway, read with care`}
                    >
                      †
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap">
                  {r.kind === "season" ? (
                    <span className="inline-flex items-center gap-1">
                      <TeamMark code={r.team} size={14} />
                      {r.teams > 1 && (
                        <span
                          className="text-[0.625rem] text-muted-foreground"
                          title={`Played for ${r.teams} teams; this one the most minutes`}
                        >
                          +{r.teams - 1}
                        </span>
                      )}
                    </span>
                  ) : (
                    ""
                  )}
                </td>
                {cols.map((c) => {
                  const cell = r.cells[c.key] ?? { t: "–" };
                  const interactive = cell.lg !== undefined || cell.lo !== undefined;
                  return (
                    <td
                      key={c.key}
                      className={`num ${interactive ? "cursor-help" : ""}`}
                      style={{ background: shade(goodness(cell.lg, c.better)) }}
                      tabIndex={interactive ? 0 : undefined}
                      onMouseEnter={(e) => show(e, r, c)}
                      onFocus={(e) => show(e, r, c)}
                      onMouseLeave={() => setTip(null)}
                      onBlur={() => setTip(null)}
                    >
                      {cell.t}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5 text-footer text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-2.5 rounded-sm bg-series-1/35" /> better than most of
          the league
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-2.5 rounded-sm bg-series-2/35" /> worse
        </span>
        <span>
          Hover a number for its league and position rank (last three seasons; {qualify.regular}+
          regular-season or {qualify.playoff}+ playoff minutes). Projection row: hover for the 80%
          range from {missCount.toLocaleString()} past misses.
        </span>
        {view === "advanced" && advancedNote && <span>{advancedNote}</span>}
      </p>
      {tip && <TipBox tip={tip} type={type} groupLabel={tables.groupLabel} qualify={qualify} />}
    </div>
  );
}

function TipBox({
  tip,
  type,
  groupLabel,
  qualify,
}: {
  tip: Tip;
  type: GameType;
  groupLabel?: string;
  qualify: Record<GameType, number>;
}) {
  const { row, col, cell } = tip;
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 w-60 -translate-x-1/2 -translate-y-full rounded-md border bg-panel p-2 text-footer shadow-lg"
      style={{ left: tip.x, top: tip.y - 6 }}
    >
      <p className="font-semibold text-ink">
        {col.title.split(".")[0]} · {row.label}
        {type === "playoff" ? " playoffs" : ""}
      </p>
      {row.kind === "projection" ? (
        <p className="pt-1 text-body">
          Projected <b className="text-ink">{cell.t}</b>. 80% likely between{" "}
          <b className="text-ink">{cell.lo}</b> and <b className="text-ink">{cell.hi}</b>: the
          spread of this stat&apos;s own past misses.
        </p>
      ) : (
        <div className="flex flex-col gap-1 pt-1">
          <RankLine
            label="League"
            pct={cell.lg}
            better={col.better}
            n={row.poolAll}
            value={cell.t}
          />
          {groupLabel && (
            <RankLine
              label={groupLabel[0]!.toUpperCase() + groupLabel.slice(1)}
              pct={cell.pos}
              better={col.better}
              n={row.poolPos}
              value={cell.t}
            />
          )}
          <p className="text-[0.625rem] text-muted-foreground">
            Percent of players he&apos;s above: {row.poolAll ?? "all"} with{" "}
            {row.qualify ?? qualify[type]}+ {type === "playoff" ? "playoff " : ""}minutes that
            season
            {row.poolPos && groupLabel ? `, ${row.poolPos} of them ${groupLabel}` : ""}.
            {col.better === "low" ? " Lower is better here." : ""}
            {!col.better ? " Neither high nor low is better here." : ""}
          </p>
        </div>
      )}
    </div>
  );
}

function RankLine({
  label,
  pct,
  better,
  n,
}: {
  label: string;
  pct?: number;
  better?: Column["better"];
  n?: number;
  value: string;
}) {
  if (pct === undefined) return null;
  const g = goodness(pct, better);
  return (
    <div className="grid grid-cols-[4.5rem_1fr_3rem] items-center gap-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="relative h-1.5 rounded-full bg-slot">
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `${Math.max(2, pct)}%`,
            background: tone(g),
          }}
        />
      </span>
      <span className="num font-semibold text-ink" title={n ? `of ${n}` : undefined}>
        {ordinal(pct)}
      </span>
    </div>
  );
}
