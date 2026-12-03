import { ordinal, type Standing } from "@/lib/performance";
import { percent } from "@/lib/format";

export interface TrendPoint {
  year: number;
  standing: Standing | null;
  value: number;
  note: string;
}

/** Each year's savings rate against that year's peers: middle half shaded, median ticked. */
export function Trend({ points }: { points: TrendPoint[] }) {
  const ends = points.flatMap((p) =>
    p.standing ? [p.standing.p10, p.standing.p90, p.value] : [p.value],
  );
  const low = Math.min(...ends, 0) - 0.005;
  const high = Math.max(...ends, 0) + 0.005;
  const at = (v: number) => ((v - low) / (high - low)) * 100;
  return (
    <ul className="space-y-1">
      {points.map(({ year, standing: s, value, note }) => (
        <li
          key={year}
          className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-4 border-b py-4 last:border-0 sm:grid-cols-[11rem_1fr_9rem]"
        >
          <span>
            <span className="block font-serif text-2xl text-ink">{year}</span>
            <span className="block text-footer text-subtle">{note}</span>
          </span>
          <span className="relative block h-10" aria-hidden="true">
            <span
              className="absolute inset-y-0 w-px bg-slot-border"
              style={{ left: `${at(0)}%` }}
            />
            {s && (
              <>
                <span
                  className="absolute top-1/2 h-px bg-slot-border"
                  style={{ left: `${at(s.p10)}%`, width: `${at(s.p90) - at(s.p10)}%` }}
                />
                <span
                  className="absolute inset-y-2.5 rounded-sm bg-slot-stripe"
                  style={{ left: `${at(s.p25)}%`, width: `${at(s.p75) - at(s.p25)}%` }}
                />
                <span
                  className="absolute inset-y-1.5 w-0.5 bg-subtle"
                  style={{ left: `${at(s.median)}%` }}
                />
              </>
            )}
            <span
              className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background ${
                s && s.percentile < 25 ? "bg-low" : "bg-accent"
              }`}
              style={{ left: `${at(value)}%` }}
            />
          </span>
          <span className="text-right tabular-nums">
            <span className="block font-semibold text-ink">{percent(value)}</span>
            <span className="block text-footer text-subtle">
              {s ? `${ordinal(s.percentile)} percentile, ${s.peers.length} peers` : "Too few peers"}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
