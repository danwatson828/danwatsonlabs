"use client";

import { dealWorth } from "@/lib/deal-worth";
import { useMemo, useState } from "react";
import type { PlayerCard } from "@/lib/league";
import { usePlayerDrawer } from "@/components/player-drawer";
import { Tip, TipText } from "@/components/tip";
import { nextCall } from "@/lib/contract-calls";
import { GLOSSARY } from "@/lib/glossary";
import { TeamMark } from "@/components/team-mark";
import { m1, one, plus, signed, WindowChip } from "@/components/ui";

/**
 * The one player table: sortable, dense, every row opens the player drawer. Pages pick the
 * columns. Filters live above it, in the page.
 */

export type Col =
  | "team"
  | "pos"
  | "age"
  | "gs"
  | "now"
  | "nowRank"
  | "impact"
  | "last"
  | "pts"
  | "reb"
  | "ast"
  | "mpg"
  | "salary"
  | "worth"
  | "surplus"
  | "thru"
  | "next"
  | "window";

const HEAD: Record<Col, { label: string; num?: boolean; title: string }> = {
  team: { label: "Team", title: "Team the player is under contract with." },
  pos: { label: "Pos", title: "Position: G guard, F forward, C center." },
  age: { label: "Age", num: true, title: "His age as of the latest games." },
  now: { label: "Current GS", num: true, title: GLOSSARY.currentGs.short },
  gs: {
    label: "Proj GS",
    num: true,
    title: `Projected Game Score per game this season. ${GLOSSARY.gameScore.short}`,
  },
  nowRank: { label: "Rank", num: true, title: "League rank by current Game Score." },
  impact: {
    label: "Impact",
    num: true,
    title: `${GLOSSARY.impact.short} In points per 100 possessions against an average player.`,
  },
  last: { label: "Last GS", num: true, title: "Game Score per game last season." },
  pts: { label: "Pts", num: true, title: "Points per game we expect this season." },
  reb: { label: "Reb", num: true, title: "Rebounds per game we expect this season." },
  ast: { label: "Ast", num: true, title: "Assists per game we expect this season." },
  mpg: { label: "Min", num: true, title: "Minutes per game we expect this season." },
  salary: { label: "Salary 26-27", num: true, title: "Salary on the books this season." },
  worth: { label: "Worth", num: true, title: GLOSSARY.worth.short },
  surplus: { label: "Contract value", num: true, title: GLOSSARY.surplus.short },
  thru: { label: "Signed thru", title: "Last season of the contract, options included." },
  next: {
    label: "Next decision",
    title:
      "The next contract call and when it's due: the Jan 10 guarantee date, an option for next season, or free agency.",
  },
  window: {
    label: "Trade window",
    title:
      "When this contract's trade value peaks: now (worth falls from here), later (it grows), or paid over value (paid at least what his play is worth all the way through).",
  },
};

const CALL_ORDER: Record<string, number> = {
  guarantee: 0,
  teamOption: 1,
  playerOption: 2,
  notGuaranteedNext: 3,
  fa: 4,
};

const value = (p: PlayerCard, c: Col): number | string | undefined => {
  switch (c) {
    case "worth":
      return p.worth?.[0];
    case "surplus":
      return dealWorth(p);
    case "window":
      return p.window
        ? ({ later: 0, now: 1, negative: 2 } as Record<string, number>)[p.window.verdict]
        : undefined;
    case "impact":
      return p.impact?.enough ? p.impact.off + p.impact.def : undefined;
    case "salary":
      return p.salary || undefined;
    case "next": {
      const call = nextCall(p);
      return call ? CALL_ORDER[call.kind] : undefined;
    }
    default:
      return p[c] as number | string | undefined;
  }
};

export function PlayerTable({
  players,
  cols,
  initialSort = "now",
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
    desc: initialSort !== "nowRank" && initialSort !== "age",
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
      case "now":
      case "gs":
      case "last":
      case "pts":
      case "reb":
      case "ast":
      case "mpg":
        return one(p[c]);
      case "impact":
        return p.impact?.enough ? plus(p.impact.off + p.impact.def) : "–";
      case "nowRank":
        return p.nowRank ? `#${p.nowRank}` : "–";
      case "salary":
        return p.salary ? m1(p.salary) : "–";
      case "worth":
        return p.worth ? m1(p.worth[0]!) : "–";
      case "surplus": {
        const v = dealWorth(p);
        return v === undefined ? (
          "–"
        ) : (
          <span className={v < 0 ? "text-low" : "text-accent"}>
            {signed(v)}
            {p.rookie ? "*" : ""}
          </span>
        );
      }
      case "window":
        return <WindowChip verdict={p.window?.verdict} peak={p.window?.peak} />;
      case "team":
        return <TeamMark code={p.team} />;
      case "thru":
        return p.thru ? p.thru : "–";
      case "next": {
        const call = nextCall(p);
        return call ? (
          <Tip tip={call.tip} side="bottom" align="end" className="text-footer">
            {call.short}
          </Tip>
        ) : (
          "–"
        );
      }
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
            {cols.map((c, i) => (
              <th
                key={c}
                className={HEAD[c].num ? "num" : ""}
                aria-sort={sort.col === c ? (sort.desc ? "descending" : "ascending") : undefined}
              >
                <button
                  type="button"
                  onClick={() =>
                    setSort((s) =>
                      s.col === c
                        ? { col: c, desc: !s.desc }
                        : { col: c, desc: c !== "nowRank" && c !== "age" && c !== "thru" },
                    )
                  }
                  className="group/tip relative cursor-help uppercase underline decoration-muted-foreground/50 decoration-dotted underline-offset-[3px] hover:text-ink"
                >
                  {HEAD[c].label}
                  {sort.col === c ? (sort.desc ? " ↓" : " ↑") : ""}
                  <TipText side="bottom" align={i < cols.length / 2 ? "start" : "end"}>
                    {HEAD[c].title} Click to sort.
                  </TipText>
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
