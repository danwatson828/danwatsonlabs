/**
 * Where a pick may land: one bar per slot, height = chance. Bars in the accent color are slots
 * where this team makes the pick; muted red ones are slots where it goes to someone else.
 * Server-safe SVG; each bar has its numbers in a title for hover.
 */

const W = 300;
const H = 76;
const TOP = 6;
const AXIS = 58;
const PAD = 4;

export function SlotChart({
  odds,
  round = 1,
  mine,
  label,
  compact = false,
}: {
  /** Chance of each slot in the round, index 0 = first pick of the round. */
  odds: number[];
  round?: number;
  /** Slots (same index) this team keeps; omit to color every bar as its own. */
  mine?: boolean[];
  label: string;
  compact?: boolean;
}) {
  const n = odds.length;
  const bw = (W - 2 * PAD) / n;
  const max = Math.max(0.05, ...odds);
  const base = round === 1 ? 0 : 30;
  const ticks = round === 1 ? [1, 5, 10, 14, 20, 25, 30] : [31, 35, 40, 45, 50, 55, 60];
  const y = (p: number) => AXIS - (p / max) * (AXIS - TOP);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={`h-auto w-full ${compact ? "max-w-[18rem]" : "max-w-[32rem]"}`}
      role="img"
      aria-label={label}
    >
      {round === 1 && (
        <g>
          <line
            x1={PAD + 14 * bw}
            x2={PAD + 14 * bw}
            y1={TOP - 2}
            y2={AXIS}
            className="stroke-border"
            strokeDasharray="2 2"
          />
          <text
            x={PAD + 14 * bw - 3}
            y={TOP + 6}
            textAnchor="end"
            className="fill-subtle text-[8px]"
          >
            Lottery
          </text>
        </g>
      )}
      {odds.map((p, i) => {
        const keep = mine ? mine[i] : true;
        return (
          <rect
            key={i}
            x={PAD + i * bw + 0.5}
            y={y(p)}
            width={Math.max(1, bw - 1)}
            height={Math.max(p > 0 ? 1 : 0, AXIS - y(p))}
            rx={1}
            className={keep ? "fill-series-1" : "fill-low/45"}
          >
            <title>{`No. ${i + 1 + base}: ${(p * 100).toFixed(1)}%${mine ? (keep ? " (theirs)" : " (goes elsewhere)") : ""}`}</title>
          </rect>
        );
      })}
      <line x1={PAD} x2={W - PAD} y1={AXIS} y2={AXIS} className="stroke-border" />
      {ticks.map((t) => (
        <text
          key={t}
          x={PAD + (t - base - 0.5) * bw}
          y={AXIS + 11}
          textAnchor="middle"
          className="fill-muted-foreground text-[9px] tabular-nums"
        >
          {t}
        </text>
      ))}
    </svg>
  );
}
