import type { ForecastTeam } from "@dwl/player-model/season";

/**
 * Forecast graphics, server-rendered. One hue (series-1) at three strengths: the likely range
 * (middle 50%) darkest, the plausible range (middle 80%) lighter, the tails faint. Every mark
 * has a text twin in a title or a label, so nothing is color alone.
 */

const GAMES = 82;

/** Final wins across every simulated season, with wins already banked and the preseason view. */
export function WinsDistribution({
  t,
  preseason,
  height = 88,
}: {
  t: ForecastTeam;
  preseason?: number;
  height?: number;
}) {
  const max = Math.max(...t.histogram, 1);
  const w = 6;
  const top = 14;
  const H = height + top + 16;
  const x = (wins: number) => wins * w + w / 2;
  return (
    <svg
      viewBox={`0 0 ${(GAMES + 1) * w} ${H}`}
      className="w-full"
      role="img"
      aria-label={`Final wins: median ${t.p50}, likely ${t.p25} to ${t.p75}, 8 in 10 between ${t.p10} and ${t.p90}; ${t.wins} already won`}
    >
      {t.histogram.map((n, i) => {
        if (!n) return null;
        const h = (n / max) * height;
        const tone =
          i >= t.p25 && i <= t.p75
            ? "fill-series-1"
            : i >= t.p10 && i <= t.p90
              ? "fill-series-1/45"
              : "fill-series-1/15";
        return (
          <rect
            key={i}
            x={i * w + 1}
            y={top + height - h}
            width={w - 2}
            height={h}
            rx={1}
            className={tone}
          >
            <title>{`${i} wins: ${((100 * n) / t.histogram.reduce((a, b) => a + b, 0)).toFixed(1)}% of seasons`}</title>
          </rect>
        );
      })}
      <line
        x1={0}
        x2={(GAMES + 1) * w}
        y1={top + height}
        y2={top + height}
        className="stroke-border"
      />
      {/* Wins already banked */}
      <line
        x1={x(t.wins)}
        x2={x(t.wins)}
        y1={top - 4}
        y2={top + height}
        className="stroke-muted-foreground"
        strokeDasharray="2 2"
      />
      <text
        x={x(t.wins)}
        y={top - 6}
        textAnchor="middle"
        className="fill-muted-foreground text-[8px]"
      >
        {t.wins} won
      </text>
      {/* Median */}
      <line
        x1={x(t.p50)}
        x2={x(t.p50)}
        y1={top - 4}
        y2={top + height}
        className="stroke-ink"
        strokeWidth={1.5}
      />
      <text
        x={x(t.p50)}
        y={top - 6}
        textAnchor="middle"
        className="fill-ink text-[8px] font-semibold"
      >
        {t.p50}
      </text>
      {preseason !== undefined && (
        <g>
          <path
            d={`M ${x(preseason) - 4} ${top + height + 7} L ${x(preseason) + 4} ${top + height + 7} L ${x(preseason)} ${top + height + 2} Z`}
            className="fill-muted-foreground"
          />
          <title>{`Preseason roster projection: ${preseason} wins`}</title>
        </g>
      )}
      {[0, 20, 41, 60, 82].map((v) => (
        <text
          key={v}
          x={x(v)}
          y={H - 1}
          textAnchor="middle"
          className="fill-muted-foreground text-[8px]"
        >
          {v}
        </text>
      ))}
    </svg>
  );
}

/** Chance of finishing at each conference seed: 1–6 playoffs, 7–10 play-in, 11–15 out. */
export function SeedOdds({ seeds }: { seeds: number[] }) {
  const max = Math.max(...seeds, 0.01);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex h-14 items-end gap-0.5" role="img" aria-label="Chance of each seed">
        {seeds.map((s, i) => (
          <div
            key={i}
            className="flex h-full flex-1 flex-col justify-end"
            title={`Seed ${i + 1}: ${(s * 100).toFixed(1)}%`}
          >
            <div
              className={`rounded-t-[2px] ${i < 6 ? "bg-series-1" : i < 10 ? "bg-series-1/45" : "bg-slot-border"}`}
              style={{ height: `${Math.max(s > 0 ? 2 : 0, (s / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-0.5 text-[0.625rem] tabular-nums text-muted-foreground">
        {seeds.map((_, i) => (
          <span key={i} className="flex-1 text-center">
            {i + 1}
          </span>
        ))}
      </div>
      <div className="flex gap-0.5 text-[0.625rem] text-muted-foreground">
        <span className="flex-[6] border-t border-series-1 pt-0.5 text-center">Playoffs</span>
        <span className="flex-[4] border-t border-series-1/45 pt-0.5 text-center">Play-in</span>
        <span className="flex-[5] border-t border-slot-border pt-0.5 text-center">Out</span>
      </div>
    </div>
  );
}

/** A team's range of final wins on a shared 0–82 axis, for tables. */
export function RangeBar({
  t,
  from = 10,
  to = 70,
}: {
  t: ForecastTeam;
  from?: number;
  to?: number;
}) {
  const pos = (w: number) => `${((Math.min(to, Math.max(from, w)) - from) / (to - from)) * 100}%`;
  const span = (a: number, b: number) => ({ left: pos(a), width: `calc(${pos(b)} - ${pos(a)})` });
  return (
    <div
      className="relative h-3 w-full min-w-24"
      title={`Median ${t.p50} · likely ${t.p25}–${t.p75} · 80% ${t.p10}–${t.p90}`}
    >
      <div className="absolute inset-y-[5px] inset-x-0 rounded-full bg-slot" />
      <div
        className="absolute inset-y-[3px] rounded-full bg-series-1/30"
        style={span(t.p10, t.p90)}
      />
      <div
        className="absolute inset-y-[2px] rounded-full bg-series-1/70"
        style={span(t.p25, t.p75)}
      />
      <div
        className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-ink"
        style={{ left: pos(t.p50) }}
      />
    </div>
  );
}
