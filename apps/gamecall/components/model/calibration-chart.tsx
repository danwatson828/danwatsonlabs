import type { Group } from "@/lib/model";

const LEFT = 44;
const TOP = 10;
const SIZE = 280;
const TICKS = [0, 25, 50, 75, 100];
const x = (v: number) => LEFT + (SIZE * v) / 100;
const y = (v: number) => TOP + SIZE - (SIZE * v) / 100;

/** What the model said against how often teams won. The table under it holds the same numbers. */
export function CalibrationChart({ groups }: { groups: Group[] }) {
  return (
    <figure className="max-w-md">
      <svg
        viewBox="0 0 340 340"
        className="w-full"
        role="img"
        aria-label="Chart: the chance of winning the model gave, against how often teams won. All ten points sit on or very near the line where the two are equal."
      >
        {TICKS.map((t) => (
          <g key={t} className="fill-muted-foreground text-sm">
            <line x1={x(t)} x2={x(t)} y1={y(0)} y2={y(100)} className="stroke-border" />
            <line x1={x(0)} x2={x(100)} y1={y(t)} y2={y(t)} className="stroke-border" />
            <text x={x(t)} y={y(0) + 18} textAnchor="middle">
              {t}
            </text>
            <text x={LEFT - 8} y={y(t) + 5} textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        <line
          x1={x(0)}
          y1={y(0)}
          x2={x(100)}
          y2={y(100)}
          strokeDasharray="5 5"
          className="stroke-muted-foreground"
        />
        {groups.map((g) => (
          <circle
            key={g.said}
            cx={x(g.said)}
            cy={y(g.won)}
            r={6}
            strokeWidth={2}
            className="fill-accent stroke-background"
          />
        ))}
        <text x={x(6)} y={y(91)} className="fill-ink text-sm">
          Teams won, %
        </text>
        <text x={x(50)} y={y(0) + 38} textAnchor="middle" className="fill-ink text-sm">
          The model said, %
        </text>
        <text x={x(96)} y={y(29)} textAnchor="end" className="fill-muted-foreground text-sm">
          Dashed line: perfect
        </text>
      </svg>
    </figure>
  );
}
