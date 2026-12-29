import { between, signed, standing } from "@/lib/coach-text";

const FILL = { above: "bg-accent", below: "bg-low", average: "bg-muted-foreground" };

/** A value and its 90% range on a line with zero in the middle. `max` is where the line ends. */
export function RangeBar(p: { value: number; low: number; high: number; max: number }) {
  const at = (x: number) => 50 + 50 * Math.min(Math.max(x / p.max, -1), 1);
  const fill = FILL[standing(p)];
  return (
    <span
      className="relative block h-3 w-full"
      title={`${signed(p.value)}, 90% range ${between(p.low, p.high)}`}
      aria-hidden
    >
      <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
      <span className="absolute inset-y-0 left-1/2 w-px bg-slot-border" />
      <span
        className={`absolute top-1/2 h-1 -translate-y-1/2 rounded-full opacity-45 ${fill}`}
        style={{ left: `${at(p.low)}%`, right: `${100 - at(p.high)}%` }}
      />
      <span
        className={`absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background ${fill}`}
        style={{ left: `${at(p.value)}%` }}
      />
    </span>
  );
}
