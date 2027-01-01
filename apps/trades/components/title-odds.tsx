import Link from "next/link";
import { TeamLogo } from "@/components/team-mark";
import { TipText } from "@/components/tip";
import { pct } from "@/lib/briefing";

interface Row {
  code: string;
  name: string;
  playoffs: number;
  round2: number;
  confFinals: number;
  finals: number;
  title: number;
  pre: number;
}

const change = (now: number, pre: number) => {
  const d = Math.round(100 * (now - pre));
  return d === 0 ? "even" : `${d > 0 ? "+" : "−"}${Math.abs(d)} pts`;
};

/**
 * Title odds as one bar per team, longest first: the share of simulated seasons each team wins
 * it all. Hover or focus a bar for the road there, round by round.
 */
export function TitleOdds({ rows, top = 8 }: { rows: Row[]; top?: number }) {
  const shown = rows.slice(0, top);
  const max = Math.max(...shown.map((r) => r.title), 0.01);
  const rest = rows.slice(top).reduce((a, r) => a + r.title, 0);
  return (
    <div className="flex flex-col">
      <ol className="flex flex-col">
        {shown.map((r, i) => (
          <li
            key={r.code}
            className="grid grid-cols-[1rem_1.5rem_minmax(0,6.5rem)_1fr_2.75rem] items-center gap-x-2 py-1 sm:grid-cols-[1rem_1.5rem_7rem_1fr_2.75rem_4.5rem]"
          >
            <span className="text-footer tabular-nums text-muted-foreground">{i + 1}</span>
            <TeamLogo code={r.code} size={22} />
            <Link
              href={`/team/${r.code}`}
              className="truncate text-link font-semibold text-ink hover:underline"
            >
              {r.name}
            </Link>
            <span
              tabIndex={0}
              role="img"
              aria-label={`${r.name}: ${pct(r.title)} to win the title`}
              className="group/tip relative flex h-4 items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className="h-3 min-w-0.5 rounded-r-[4px] bg-series-1 transition-[filter] group-hover/tip:brightness-110"
                style={{ width: `${(100 * r.title) / max}%` }}
              />
              <TipText>
                <span className="block font-semibold">{r.name}, the road there</span>
                Playoffs {pct(r.playoffs)} · 2nd round {pct(r.round2)} · Conference finals{" "}
                {pct(r.confFinals)} · Finals {pct(r.finals)} · Title {pct(r.title)}
              </TipText>
            </span>
            <span className="text-right text-link font-semibold tabular-nums text-ink">
              {pct(r.title)}
            </span>
            <span className="hidden text-right text-footer tabular-nums text-muted-foreground sm:block">
              {change(r.title, r.pre)}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-1 flex justify-between gap-3 border-t pt-1.5 text-footer text-muted-foreground">
        <span>
          The other {rows.length - shown.length} teams: {pct(rest)} combined
        </span>
        <span className="hidden sm:inline">Change since opening night</span>
      </p>
    </div>
  );
}
