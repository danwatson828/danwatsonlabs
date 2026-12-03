import { BAND_TEXT, bandOf, ordinal } from "@/lib/performance";

/** 0 to 100 with quarters shaded. Position, number and words say the same thing. */
export function PercentileStrip({
  percentile,
  judged = true,
  words = true,
  spread,
}: {
  percentile: number;
  /** Lowest and highest percentile across the ways of comparing. */
  spread?: { low: number; high: number } | null;
  judged?: boolean;
  words?: boolean;
}) {
  const band = bandOf(percentile);
  const color = !judged
    ? "bg-muted-foreground"
    : band === "bottom"
      ? "bg-low"
      : band === "top"
        ? "bg-accent"
        : "bg-ink";
  return (
    <span className="flex items-center gap-3">
      <span className="relative block h-2.5 min-w-20 flex-1" aria-hidden="true">
        <span className="absolute inset-0 flex gap-px overflow-hidden rounded-full">
          <span className={`flex-1 ${judged ? "bg-low/25" : "bg-slot-border/60"}`} />
          <span className="flex-1 bg-slot-border/60" />
          <span className="flex-1 bg-slot-border/60" />
          <span className={`flex-1 ${judged ? "bg-accent/25" : "bg-slot-border/60"}`} />
        </span>
        {spread && (
          <span
            className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-ink/60"
            style={{ left: `${spread.low}%`, width: `${spread.high - spread.low}%` }}
          />
        )}
        <span
          className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background transition-[left] duration-500 motion-reduce:transition-none ${color}`}
          style={{ left: `${Math.min(98, Math.max(2, percentile))}%` }}
        />
      </span>
      <span className="w-28 shrink-0 text-right leading-tight whitespace-nowrap">
        <span className="block font-semibold text-ink tabular-nums">
          {ordinal(percentile)} <span className="font-normal text-subtle">pctl</span>
        </span>
        {words && (
          <span
            className={`block text-footer ${judged && band === "bottom" ? "text-low" : "text-subtle"}`}
          >
            {judged ? BAND_TEXT[band] : "Not scored"}
          </span>
        )}
      </span>
    </span>
  );
}
