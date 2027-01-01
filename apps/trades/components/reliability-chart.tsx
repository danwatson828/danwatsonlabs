import type { CalibrationBin } from "@dwl/player-model/stats";

const pct = (x: number) => `${Math.round(100 * x)}%`;
const S = 280;
const PAD = { top: 8, right: 8, bottom: 30, left: 36 };
const W = S - PAD.left - PAD.right;
const H = S - PAD.top - PAD.bottom;
const x = (v: number) => PAD.left + v * W;
const y = (v: number) => PAD.top + (1 - v) * H;
const TICKS = [0, 0.25, 0.5, 0.75, 1];

/**
 * Calibration: one dot per band of odds, at the odds given (across) and how often it happened
 * (up), with the range chance allows for that many cases. An honest forecast's dots sit on the
 * diagonal, within their ranges. Hover or focus a dot for its numbers; the table has them all.
 */
export function ReliabilityChart({ bins, label }: { bins: CalibrationBin[]; label: string }) {
  const band = (b: CalibrationBin) => `${pct(b.lo)}–${pct(b.hi)}`;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <svg
        viewBox={`0 0 ${S} ${S}`}
        className="w-full max-w-[20rem] overflow-visible"
        role="group"
        aria-label={`Calibration, ${label}: ${bins
          .map((b) => `given ${band(b)}, happened ${pct(b.observed)} of ${b.n}`)
          .join("; ")}.`}
      >
        {TICKS.map((t) => (
          <g key={t}>
            <line
              x1={x(0)}
              x2={x(1)}
              y1={y(t)}
              y2={y(t)}
              className={t === 0 ? "stroke-border" : "stroke-border/60"}
              strokeDasharray={t === 0 ? undefined : "2 3"}
            />
            <text
              x={x(0) - 6}
              y={y(t)}
              dy="0.32em"
              textAnchor="end"
              className="fill-muted-foreground text-[10px] tabular-nums"
            >
              {pct(t)}
            </text>
            <text
              x={x(t)}
              y={S - PAD.bottom + 14}
              textAnchor={t === 0 ? "start" : t === 1 ? "end" : "middle"}
              className="fill-muted-foreground text-[10px] tabular-nums"
            >
              {pct(t)}
            </text>
          </g>
        ))}
        <text
          x={x(0.5)}
          y={S - 2}
          textAnchor="middle"
          className="fill-muted-foreground text-[10px]"
        >
          Odds given
        </text>
        <text
          transform={`translate(9 ${y(0.5)}) rotate(-90)`}
          textAnchor="middle"
          className="fill-muted-foreground text-[10px]"
        >
          How often it happened
        </text>
        {/* Where an honest forecast's dots fall. */}
        <line
          x1={x(0)}
          y1={y(0)}
          x2={x(1)}
          y2={y(1)}
          strokeDasharray="4 3"
          className="stroke-ink/40"
        />
        {bins.map((b) => (
          <g key={b.lo} tabIndex={0} className="outline-none focus-visible:[&>circle]:stroke-ink">
            <title>
              {`Given ${band(b)} (${pct(b.predicted)} on average): happened ${pct(b.observed)}, ${b.hits} of ${b.n}. Chance alone allows ${pct(b.low)}–${pct(b.high)}.`}
            </title>
            {/* A wide invisible target, so the dot is easy to hover or tap. */}
            <rect
              x={x(b.predicted) - 10}
              y={y(b.high) - 4}
              width={20}
              height={y(b.low) - y(b.high) + 8}
              className="fill-transparent"
            />
            <line
              x1={x(b.predicted)}
              x2={x(b.predicted)}
              y1={y(b.low)}
              y2={y(b.high)}
              strokeWidth={2}
              strokeLinecap="round"
              className="stroke-series-1/40"
            />
            <circle
              cx={x(b.predicted)}
              cy={y(b.observed)}
              r={4.5}
              strokeWidth={2}
              className="fill-series-1 stroke-panel"
            />
          </g>
        ))}
      </svg>
      <details className="text-footer text-muted-foreground">
        <summary className="cursor-pointer font-semibold text-ink">The numbers</summary>
        <div tabIndex={0} role="group" aria-label="The numbers" className="overflow-x-auto">
          <table className="dt mt-1">
            <thead>
              <tr>
                <th>Odds given</th>
                <th className="num">Calls</th>
                <th className="num">Average</th>
                <th className="num">Happened</th>
                <th className="num">Chance allows</th>
              </tr>
            </thead>
            <tbody>
              {bins.map((b) => (
                <tr key={b.lo}>
                  <td>{band(b)}</td>
                  <td className="num">{b.n}</td>
                  <td className="num">{pct(b.predicted)}</td>
                  <td className="num">{pct(b.observed)}</td>
                  <td className="num whitespace-nowrap">
                    {pct(b.low)}–{pct(b.high)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
