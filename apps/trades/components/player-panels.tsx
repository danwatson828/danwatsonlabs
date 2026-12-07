import { m1 } from "@/components/ui";
import type { RankBar, StatProjection } from "@/lib/profiles";
import { goodness, ordinal, tone } from "@/lib/ranks";
import { Th } from "@/components/tip";

/**
 * Where his last season ranks, stat by stat: bar = league percentile, tick = among his position.
 * Blue is good for him, orange bad, whichever way the stat runs.
 */
export function RankBars({ bars, groupLabel }: { bars: RankBar[]; groupLabel?: string }) {
  return (
    <div className="flex flex-col gap-1 p-2.5">
      {bars.map((b) => {
        const g = goodness(b.lg, b.better);
        return (
          <div
            key={b.label}
            className="grid cursor-help grid-cols-[6.5rem_2.75rem_1fr_2.25rem] items-center gap-1.5 text-footer"
            title={`${b.title}. League: ${b.lg === undefined ? "–" : ordinal(b.lg)} percentile${b.pos !== undefined && groupLabel ? `; among ${groupLabel}: ${ordinal(b.pos)}` : ""}${b.better === "low" ? ". Lower is better." : ""}`}
          >
            <span className="truncate text-body">{b.label}</span>
            <span className="num text-ink">{b.value}</span>
            <span className="relative h-2.5 rounded-sm bg-slot">
              <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
              {b.lg !== undefined && (
                <span
                  className="absolute inset-y-0 left-0 rounded-sm"
                  style={{ width: `${Math.max(2, b.lg)}%`, background: tone(g), opacity: 0.85 }}
                />
              )}
              {b.pos !== undefined && (
                <span
                  className="absolute -inset-y-0.5 w-0.5 bg-ink"
                  style={{ left: `calc(${b.pos}% - 1px)` }}
                />
              )}
            </span>
            <span className="num font-semibold text-ink">
              {b.lg === undefined ? "–" : ordinal(b.lg)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Next season stat by stat: last season (ring), projection (tick), 80% range (bar). */
export function StatProjections({
  rows,
  lastLabel = "Last",
}: {
  rows: StatProjection[];
  lastLabel?: string;
}) {
  return (
    <table className="dt">
      <thead>
        <tr>
          <Th tip="Per-game stat line.">Per game</Th>
          <Th num tip="What the player averaged in that season.">
            {lastLabel}
          </Th>
          <Th num term="projection">
            Proj
          </Th>
          <Th className="w-full" term="range80">
            80% range
          </Th>
          <Th
            num
            tip="Percent of projected rotation players (15+ minutes) this player projects above."
          >
            Rank
          </Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const top = Math.max(r.high, r.last ?? 0, 0.5) * 1.08;
          const x = (v: number) => `${(Math.max(0, v) / top) * 100}%`;
          const g = goodness(r.rank, r.better);
          return (
            <tr key={r.key}>
              <td className="whitespace-nowrap">{r.label}</td>
              <td className="num text-muted-foreground">
                {r.last === undefined ? "–" : r.last.toFixed(1)}
              </td>
              <td className="num font-semibold text-ink">{r.projected.toFixed(1)}</td>
              <td title={`80% likely between ${r.low.toFixed(1)} and ${r.high.toFixed(1)}`}>
                <span className="relative block h-3 min-w-24">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
                  <span
                    className="absolute inset-y-0.5 rounded-sm bg-series-1/30"
                    style={{ left: x(r.low), width: `calc(${x(r.high)} - ${x(r.low)})` }}
                  />
                  <span
                    className="absolute inset-y-0 w-0.5 bg-ink"
                    style={{ left: `calc(${x(r.projected)} - 1px)` }}
                  />
                  {r.last !== undefined && (
                    <span
                      className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-series-2 bg-panel"
                      style={{ left: x(r.last) }}
                    />
                  )}
                </span>
              </td>
              <td
                className="num"
                style={{ color: g !== undefined && Math.abs(g) > 0.2 ? tone(g) : undefined }}
              >
                {r.rank === undefined ? "–" : ordinal(r.rank)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * The market line his worth is read from: every player's projected Game Score against his
 * 2026-27 salary, the fitted line, and this player's salary and worth.
 */
export function MarketChart({
  points,
  line,
  me,
}: {
  points: { id: number; name: string; gameScore: number; salary: number }[];
  line: { replacement: number; floor: number; dollarsPerPoint: number; max: number };
  me: { id: number; gameScore: number; worth: number; salary?: number };
}) {
  const W = 360;
  const H = 200;
  const P = { l: 34, r: 8, t: 8, b: 30 };
  const xMax = Math.max(26, ...points.map((p) => p.gameScore)) + 1;
  const xMin = Math.min(0, ...points.map((p) => p.gameScore));
  const yMax = Math.ceil((Math.max(line.max, ...points.map((p) => p.salary)) * 1.05) / 1e7) * 1e7;
  const sx = (v: number) => P.l + ((v - xMin) / (xMax - xMin)) * (W - P.l - P.r);
  const sy = (v: number) => H - P.b - (v / yMax) * (H - P.t - P.b);
  const capAt = line.replacement + (line.max - line.floor) / Math.max(1, line.dollarsPerPoint);
  const path = [
    [xMin, line.floor],
    [line.replacement, line.floor],
    [
      Math.min(capAt, xMax),
      Math.min(line.max, line.floor + (xMax - line.replacement) * line.dollarsPerPoint),
    ],
    [xMax, Math.min(line.max, line.floor + (xMax - line.replacement) * line.dollarsPerPoint)],
  ]
    .map(([x, y], i) => `${i ? "L" : "M"}${sx(x!).toFixed(1)},${sy(y!).toFixed(1)}`)
    .join(" ");
  const yTicks = Array.from({ length: Math.floor(yMax / 1e7) + 1 }, (_, i) => i * 1e7).filter(
    (_, i, a) => a.length <= 8 || i % 2 === 0,
  );
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      role="img"
      aria-label="Salary against projected Game Score, with the market line"
    >
      {yTicks.map((t) => (
        <g key={t}>
          <line
            x1={P.l}
            x2={W - P.r}
            y1={sy(t)}
            y2={sy(t)}
            className="stroke-border"
            strokeWidth={0.5}
          />
          <text
            x={P.l - 4}
            y={sy(t) + 3}
            textAnchor="end"
            className="fill-muted-foreground text-[8px]"
          >
            ${t / 1e6}M
          </text>
        </g>
      ))}
      {[0, 5, 10, 15, 20, 25, 30]
        .filter((t) => t >= xMin && t <= xMax)
        .map((t) => (
          <text
            key={t}
            x={sx(t)}
            y={H - P.b + 10}
            textAnchor="middle"
            className="fill-muted-foreground text-[8px]"
          >
            {t}
          </text>
        ))}
      <text
        x={(P.l + W - P.r) / 2}
        y={H - 4}
        textAnchor="middle"
        className="fill-muted-foreground text-[8px]"
      >
        Projected Game Score per game →
      </text>
      {points.map((p) => (
        <circle
          key={p.id}
          cx={sx(p.gameScore)}
          cy={sy(p.salary)}
          r={p.id === me.id ? 0 : 1.7}
          className="fill-muted-foreground/40"
        >
          <title>{`${p.name}: ${p.gameScore.toFixed(1)} GS, paid ${m1(p.salary)}`}</title>
        </circle>
      ))}
      <path d={path} className="fill-none stroke-ink" strokeWidth={1.5} />
      {me.salary !== undefined && (
        <line
          x1={sx(me.gameScore)}
          x2={sx(me.gameScore)}
          y1={sy(me.salary)}
          y2={sy(me.worth)}
          className={me.worth >= me.salary ? "stroke-series-1" : "stroke-series-2"}
          strokeWidth={2}
        />
      )}
      <circle
        cx={sx(me.gameScore)}
        cy={sy(me.worth)}
        r={4}
        className="fill-panel stroke-ink"
        strokeWidth={1.5}
      >
        <title>{`Worth ${m1(me.worth)} at ${me.gameScore.toFixed(1)} GS`}</title>
      </circle>
      {me.salary !== undefined && (
        <circle
          cx={sx(me.gameScore)}
          cy={sy(me.salary)}
          r={4}
          className="fill-series-2 stroke-panel"
          strokeWidth={1}
        >
          <title>{`Paid ${m1(me.salary)}`}</title>
        </circle>
      )}
    </svg>
  );
}
