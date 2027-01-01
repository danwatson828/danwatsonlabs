import { money } from "@/lib/format";

/**
 * What each slot is worth: one bar per pick, 1-60, height = four-season surplus. A dashed line
 * splits the rounds. Server-safe SVG; every bar has its numbers in a title for hover, and a few
 * slots are labeled directly.
 */

const W = 640;
const H = 200;
const LEFT = 40;
const RIGHT = 8;
const TOP = 18;
const AXIS = 172;

const fmt = (n: number) => (n === 0 ? "$0" : money(n, Math.abs(n) >= 10e6 ? 0 : 1));

export function ValueCurve({
  values,
  label,
  marks = [1, 5, 14, 30, 45, 60],
}: {
  /** Surplus by slot, index 0 = No. 1. */
  values: number[];
  label: string;
  marks?: number[];
}) {
  const n = values.length;
  const bw = (W - LEFT - RIGHT) / n;
  const max = Math.max(...values, 1);
  const min = Math.min(0, ...values);
  const step = max > 40e6 ? 20e6 : max > 16e6 ? 10e6 : 5e6;
  const top = Math.ceil(max / step) * step;
  const y = (v: number) => AXIS - ((v - min) / (top - min)) * (AXIS - TOP);
  const grid = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
      {grid.map((g) => (
        <g key={g}>
          <line
            x1={LEFT}
            x2={W - RIGHT}
            y1={y(g)}
            y2={y(g)}
            className="stroke-border"
            strokeWidth={g === 0 ? 1 : 0.5}
          />
          <text
            x={LEFT - 6}
            y={y(g) + 3}
            textAnchor="end"
            className="fill-muted-foreground text-[10px] tabular-nums"
          >
            {fmt(g)}
          </text>
        </g>
      ))}
      {n > 30 && (
        <g>
          <line
            x1={LEFT + 30 * bw}
            x2={LEFT + 30 * bw}
            y1={TOP - 12}
            y2={AXIS}
            className="stroke-border"
            strokeDasharray="3 3"
          />
          <text x={LEFT + 30 * bw + 4} y={TOP - 4} className="fill-subtle text-[10px]">
            Second round
          </text>
        </g>
      )}
      {values.map((v, i) => {
        const y0 = y(Math.max(0, v));
        const h = Math.abs(y(v) - y(0));
        return (
          <g key={i}>
            <rect
              x={LEFT + i * bw + 1}
              y={y0}
              width={Math.max(1, bw - 2)}
              height={Math.max(1, h)}
              rx={1.5}
              className={i < 30 ? "fill-series-1" : "fill-series-1/45"}
            />
            {/* A taller, invisible target so thin bars are easy to hover. */}
            <rect
              x={LEFT + i * bw}
              y={TOP}
              width={bw}
              height={AXIS - TOP}
              className="fill-transparent"
            >
              <title>{`No. ${i + 1}: ${fmt(v)} over four seasons, net of salary`}</title>
            </rect>
          </g>
        );
      })}
      {marks
        .filter((m) => m <= n)
        .map((m) => (
          <g key={m}>
            <text
              x={LEFT + (m - 0.5) * bw}
              y={y(Math.max(0, values[m - 1]!)) - 4}
              textAnchor="middle"
              className="fill-ink text-[10px] font-semibold tabular-nums"
            >
              {fmt(values[m - 1]!)}
            </text>
            <text
              x={LEFT + (m - 0.5) * bw}
              y={AXIS + 13}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px] tabular-nums"
            >
              {m}
            </text>
          </g>
        ))}
    </svg>
  );
}
