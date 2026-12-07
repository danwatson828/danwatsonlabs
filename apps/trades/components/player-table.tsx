"use client";

import { useMemo, useState } from "react";
import type { PlayerCard } from "@/lib/league";
import { usePlayerDrawer } from "@/components/player-drawer";
import { TeamMark } from "@/components/team-mark";
import { m1, one, signed, WindowChip } from "@/components/ui";

/**
 * The one player table: sortable, dense, every row opens the player drawer. Pages pick the
 * columns. Filters live above it, in the page.
 */

export type Col =
  | "team"
  | "pos"
  | "age"
  | "gs"
  | "rank"
  | "last"
  | "pts"
  | "reb"
  | "ast"
  | "mpg"
  | "salary"
  | "worth"
  | "surplus"
  | "thru"
  | "window";

const HEAD: Record<Col, { label: string; num?: boolean; title?: string }> = {
  team: { label: "Team" },
  pos: { label: "Pos" },
  age: { label: "Age", num: true },
  gs: { label: "Proj", num: true, title: "Projected Game Score per game next season" },
  rank: { label: "Rank", num: true },
  last: { label: "Last", num: true, title: "Game Score per game last season" },
  pts: { label: "Pts", num: true },
  reb: { label: "Reb", num: true },
  ast: { label: "Ast", num: true },
  mpg: { label: "Min", num: true },
  salary: { label: "26-27 $", num: true },
  worth: { label: "Worth", num: true, title: "Market value of his projection, 2026-27" },
  surplus: { label: "Deal +/−", num: true, title: "Worth minus pay over his contract" },
  thru: { label: "Thru" },
  window: { label: "Trade window" },
};

const value = (p: PlayerCard, c: Col): number | string | undefined => {
  switch (c) {
    case "worth":
      return p.worth?.[0];
    case "window":
      return p.window
        ? ({ later: 0, now: 1, negative: 2 } as Record<string, number>)[p.window.verdict]
        : undefined;
    case "salary":
      return p.salary || undefined;
    default:
      return p[c] as number | string | undefined;
  }
};

export function PlayerTable({
  players,
  cols,
  initialSort = "gs",
  limit,
  action,
  empty = "No players match.",
}: {
  players: PlayerCard[];
  cols: Col[];
  initialSort?: Col;
  limit?: number;
  action?: { label: string; run: (p: PlayerCard) => void };
  empty?: string;
}) {
  const { open } = usePlayerDrawer();
  const [sort, setSort] = useState<{ col: Col; desc: boolean }>({
    col: initialSort,
    desc: initialSort !== "rank" && initialSort !== "age",
  });
  const [shown, setShown] = useState(limit ?? Infinity);

  const rows = useMemo(() => {
    const dir = sort.desc ? -1 : 1;
    return [...players].sort((a, b) => {
      const x = value(a, sort.col);
      const y = value(b, sort.col);
      if (x === undefined) return 1;
      if (y === undefined) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [players, sort]);

  const cell = (p: PlayerCard, c: Col) => {
    switch (c) {
      case "gs":
      case "last":
      case "pts":
      case "reb":
      case "ast":
      case "mpg":
        return one(p[c]);
      case "rank":
        return p.rank ? `#${p.rank}` : "–";
      case "salary":
        return p.salary ? m1(p.salary) : "–";
      case "worth":
        return p.worth ? m1(p.worth[0]!) : "–";
      case "surplus":
        return p.surplus === undefined ? (
          "–"
        ) : (
          <span className={p.surplus < 0 ? "text-low" : "text-accent"}>{signed(p.surplus)}</span>
        );
      case "window":
        return <WindowChip verdict={p.window?.verdict} peak={p.window?.peak} />;
      case "team":
        return <TeamMark code={p.team} />;
      case "thru":
        return p.thru ? p.thru : "–";
      default:
        return p[c] ?? "–";
    }
  };

  if (!players.length)
    return <p className="px-3 py-4 text-footer text-muted-foreground">{empty}</p>;

  return (
    <div className="overflow-x-auto">
      <table className="dt">
        <thead>
          <tr>
            <th className="sticky left-0 bg-panel">Player</th>
            {cols.map((c) => (
              <th key={c} className={HEAD[c].num ? "num" : ""} title={HEAD[c].title}>
                <button
                  type="button"
                  onClick={() =>
                    setSort((s) =>
                      s.col === c
                        ? { col: c, desc: !s.desc }
                        : { col: c, desc: c !== "rank" && c !== "age" && c !== "thru" },
                    )
                  }
                  className="uppercase hover:text-ink"
                  aria-sort={sort.col === c ? (sort.desc ? "descending" : "ascending") : undefined}
                >
                  {HEAD[c].label}
                  {sort.col === c ? (sort.desc ? " ↓" : " ↑") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, shown).map((p) => (
            <tr key={p.key} className="cursor-pointer" onClick={() => open(p, action)}>
              <td className="sticky left-0 max-w-[13rem] truncate bg-panel">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    open(p, action);
                  }}
                  className={`font-semibold hover:underline ${p.dead ? "text-muted-foreground" : "text-ink"}`}
                >
                  {p.name}
                </button>
                {p.dead && <span className="ml-1 text-footer text-muted-foreground">waived</span>}
              </td>
              {cols.map((c) => (
                <td key={c} className={HEAD[c].num ? "num" : "whitespace-nowrap"}>
                  {cell(p, c)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > shown && (
        <button
          type="button"
          onClick={() => setShown((s) => s + (limit ?? 50))}
          className="w-full border-t px-3 py-2 text-link font-semibold text-ink hover:bg-slot"
        >
          Show more ({rows.length - shown} left)
        </button>
      )}
    </div>
  );
}
