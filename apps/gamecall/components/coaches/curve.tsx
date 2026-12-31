import { standing } from "@/lib/coach-text";

const TONE = {
  above: "fill-accent stroke-accent",
  below: "fill-low stroke-low",
  average: "fill-muted-foreground stroke-muted-foreground",
};
/** 90% of a normal curve is within this many of its standard deviations. */
const WITHIN = 1.645;
const REACH = 2.7;

export interface Scale {
  from: number;
  to: number;
}
/** One scale for a whole list, so its curves can be compared. */
export const scaleOf = (list: { low: number; high: number }[]): Scale => {
  const [low, high] = [
    Math.min(0, ...list.map((g) => g.low)),
    Math.max(0, ...list.map((g) => g.high)),
  ];
  const room = 0.06 * (high - low || 1);
  return { from: low - room, to: high + room };
};

/**
 * How sure the model is about a score, as on the call page: darker inside the 90% range, a line at
 * the estimate, and black at the league's average. The files hold the estimate and its range, so
 * each side is a normal curve that puts its end of the range where the file does.
 */
export function Curve(p: {
  value: number;
  low: number;
  high: number;
  scale: Scale;
  tall?: boolean;
}) {
  const { from, to } = p.scale;
  const x = (v: number) => (100 * (v - from)) / (to - from);
  const at = (z: number) => p.value + (z * (z < 0 ? p.value - p.low : p.high - p.value)) / WITHIN;
  const line = (reach: number) =>
    Array.from({ length: 41 }, (_, i) => {
      const z = -reach + (i * reach) / 20;
      return `${x(at(z)).toFixed(2)},${(98 - 94 * Math.exp(-0.5 * z * z)).toFixed(2)}`;
    }).join(" ");
  const area = (reach: number) => `${x(at(-reach))},98 ${line(reach)} ${x(at(reach))},98`;
  return (
    <span aria-hidden className={`relative block w-full ${p.tall ? "h-20" : "h-11"}`}>
      <span className="absolute inset-x-0 bottom-0 h-px bg-border" />
      <span className="absolute inset-y-0 w-px bg-ink" style={{ left: `${x(0)}%` }} />
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className={`absolute inset-0 size-full ${TONE[standing(p)]}`}
      >
        <polygon stroke="none" fillOpacity={0.12} points={area(REACH)} />
        <polygon stroke="none" fillOpacity={0.26} points={area(WITHIN)} />
        <polyline
          fill="none"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          points={line(REACH)}
        />
        <line
          x1={x(p.value)}
          x2={x(p.value)}
          y1={4}
          y2={98}
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}
