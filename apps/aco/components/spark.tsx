import type { SeriesPoint } from "@/lib/series";

/**
 * A small line of one figure over the years. The solid line is the ACO, the dashed one the typical
 * ACO, and the dot the year on screen. Gaps stay gaps. Meant to sit inside a tip or a tile, with
 * the numbers in words beside it.
 */
export function Spark({
  points,
  current,
  height = 44,
  zero = false,
}: {
  points: SeriesPoint[];
  current?: string;
  height?: number;
  /** Draw a line at zero, for figures that can be negative. */
  zero?: boolean;
}) {
  const W = 240;
  const pad = 5;
  const values = points.flatMap((p) => [p.value, p.typical]).filter((v): v is number => v !== null);
  if (values.length === 0 || points.length < 2) return null;
  const lo = Math.min(...values, ...(zero ? [0] : []));
  const hi = Math.max(...values, ...(zero ? [0] : []));
  const span = hi - lo || 1;
  const x = (i: number) => pad + (i / (points.length - 1)) * (W - pad * 2);
  const y = (v: number) => pad + (1 - (v - lo) / span) * (height - pad * 2);
  const path = (pick: (p: SeriesPoint) => number | null) => {
    let d = "";
    let pen = false;
    points.forEach((p, i) => {
      const v = pick(p);
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const at = points.findIndex((p) => p.period === current);
  const dot = at >= 0 ? points[at]!.value : null;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${W} ${height}`}
      className="block h-auto w-full overflow-visible"
    >
      {zero && lo < 0 && hi > 0 && (
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="stroke-slot-border" strokeWidth={1} />
      )}
      <path
        d={path((p) => p.typical)}
        fill="none"
        className="stroke-subtle"
        strokeWidth={1.5}
        strokeDasharray="3 3"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={path((p) => p.value)}
        fill="none"
        className="stroke-accent"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {dot !== null && (
        <circle
          cx={x(at)}
          cy={y(dot)}
          r={3.5}
          className="fill-accent stroke-background"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}
