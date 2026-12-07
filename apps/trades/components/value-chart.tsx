import { money } from "@/lib/format";

/**
 * Salary against market value by season: two lines on one dollar axis, direct-labeled, with a
 * native tooltip on every point. The table beside it carries the same numbers.
 */
export function ValueChart({
  rows,
}: {
  rows: { season: string; value: number; salary?: number }[];
}) {
  const W = 520;
  const H = 260;
  const pad = { l: 52, r: 64, t: 16, b: 32 };
  // Round tick steps ($5M, $10M, $20M, $25M or $50M), at most five of them.
  const top = Math.max(...rows.flatMap((r) => [r.value, r.salary ?? 0]), 1);
  const step = [5e6, 10e6, 20e6, 25e6, 50e6].find((s) => top / s <= 4.5) ?? 50e6;
  const max = Math.ceil(top / step) * step;
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, rows.length - 1);
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);

  const line = (pts: [number, number][]) =>
    pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
  const valuePts = rows.map((r, i) => [x(i), y(r.value)] as [number, number]);
  const paid = rows.flatMap((r, i) =>
    r.salary === undefined ? [] : [[i, r.salary] as [number, number]],
  );
  const salaryPts = paid.map(([i, s]) => [x(i), y(s)] as [number, number]);
  const last = rows.length - 1;
  // Keep the two end labels from overlapping when the lines end close together.
  const paidEnd = salaryPts.at(-1);
  let worthY = y(rows[last]!.value);
  if (paidEnd && paidEnd[0] === x(last) && Math.abs(paidEnd[1] - worthY) < 16)
    worthY = paidEnd[1] + (worthY <= paidEnd[1] ? -16 : 16);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Salary and market value by season"
      className="w-full max-w-2xl"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-border" />
          <text
            x={pad.l - 8}
            y={y(t)}
            dy="0.32em"
            textAnchor="end"
            className="fill-muted-foreground text-[14px] tabular-nums"
          >
            {t === 0 ? "$0" : `$${t / 1e6}M`}
          </text>
        </g>
      ))}
      {rows.map((r, i) => (
        <text
          key={r.season}
          x={x(i)}
          y={H - 8}
          textAnchor="middle"
          className="fill-muted-foreground text-[14px]"
        >
          {r.season.slice(2)}
        </text>
      ))}

      <path d={line(valuePts)} fill="none" strokeWidth={2} className="stroke-series-1" />
      {salaryPts.length > 1 && (
        <path d={line(salaryPts)} fill="none" strokeWidth={2} className="stroke-series-2" />
      )}
      {rows.map((r, i) => (
        <g key={r.season}>
          <circle
            cx={x(i)}
            cy={y(r.value)}
            r={4}
            className="fill-series-1 stroke-background"
            strokeWidth={2}
          >
            <title>{`${r.season}: worth ${money(r.value)}`}</title>
          </circle>
          {r.salary !== undefined && (
            <circle
              cx={x(i)}
              cy={y(r.salary)}
              r={4}
              className="fill-series-2 stroke-background"
              strokeWidth={2}
            >
              <title>{`${r.season}: paid ${money(r.salary)}`}</title>
            </circle>
          )}
        </g>
      ))}

      <text
        x={x(last) + 10}
        y={worthY}
        dy="0.32em"
        className="fill-ink text-[14px] font-semibold"
      >
        Worth
      </text>
      {salaryPts.length > 0 && (
        <text
          x={salaryPts.at(-1)![0] + 10}
          y={salaryPts.at(-1)![1]}
          dy="0.32em"
          className="fill-ink text-[14px] font-semibold"
        >
          Paid
        </text>
      )}
    </svg>
  );
}
