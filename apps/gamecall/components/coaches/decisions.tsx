import Link from "next/link";
import { CHOICE, happened, situation, where } from "@/lib/coach-text";
import type { Choice, Decision } from "@/lib/coaches";

const percent = (x: number) => `${(100 * x).toFixed(1)}%`;

/** Calls, biggest first, with what each option was worth. */
export function Decisions(p: { title: string; list: Decision[]; by: "over" | "cost" }) {
  return (
    <div>
      <h3 className="font-display text-xl font-semibold text-ink">{p.title}</h3>
      {p.list.length === 0 && <p className="mt-2">None on a clear call.</p>}
      <ol className="mt-2">
        {p.list.map((d) => (
          <li key={`${d.game}${d.play}`} className="border-t py-3">
            <p className="flex justify-between gap-3">
              <span className="font-semibold text-ink">{situation(d)}</span>
              <span className="shrink-0 font-display text-xl font-semibold text-ink tabular-nums">
                {p.by === "cost" ? "−" : "+"}
                {d[p.by].toFixed(1)}
              </span>
            </p>
            <Link
              href={`/games?game=${d.game}&call=${d.play}`}
              prefetch={false}
              className="flex min-h-11 w-fit items-center text-sm underline underline-offset-4 hover:text-ink"
            >
              {where(d)}
            </Link>
            <p className="mt-1">
              {d.team} {happened(d)}, and {d.won === 1 ? "won" : d.won === 0 ? "lost" : "tied"}.
            </p>
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm tabular-nums">
              {(Object.entries(d.options) as [Choice, number][])
                .sort((a, b) => b[1] - a[1])
                .map(([option, chance]) => (
                  <span
                    key={option}
                    className={option === d.choice ? "font-semibold text-ink" : ""}
                  >
                    {CHOICE[option]} {percent(chance)}
                  </span>
                ))}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
