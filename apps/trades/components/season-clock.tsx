import { daysBetween, type KeyDate } from "@dwl/cba-rules";

/**
 * The season on one line: what's played, the trade window, and the dates that change what a team
 * can do. Server-rendered SVG; every mark has its text in a label or a title.
 */

const START = "2026-10-20";
const END = "2027-04-17";
const W = 800;
const H = 104;
const PAD = 12;
const SHORT: Record<string, string> = {
  dec15: "Market opens",
  guarantee: "Guarantees",
  deadline: "Deadline",
  allstar: "All-Star",
  waiver: "Buyouts close",
  end: "Last game",
};
const MONTHS = [
  ["2026-11-01", "Nov"],
  ["2026-12-01", "Dec"],
  ["2027-01-01", "Jan"],
  ["2027-02-01", "Feb"],
  ["2027-03-01", "Mar"],
  ["2027-04-01", "Apr"],
] as const;

export function SeasonClock({ dates, today }: { dates: KeyDate[]; today: string }) {
  const span = daysBetween(START, END);
  const x = (d: string) =>
    PAD + (Math.min(span, Math.max(0, daysBetween(START, d))) / span) * (W - 2 * PAD);
  const at = (id: string) => dates.find((d) => d.id === id)!;
  const axis = 58;
  const marks = dates.filter((d) => SHORT[d.id]);
  return (
    <div tabIndex={0} role="region" aria-label="Season timeline" className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full min-w-[40rem]"
        role="img"
        aria-label={`Season timeline. Today ${today}; trade window ${at("dec15").date} to ${at("deadline").date}.`}
      >
        {/* trade window */}
        <rect
          x={x(at("dec15").date)}
          y={axis - 12}
          width={x(at("deadline").date) - x(at("dec15").date)}
          height={24}
          className="fill-series-1/15"
        />
        <text
          x={(x(at("dec15").date) + x(at("deadline").date)) / 2}
          y={axis + 4}
          textAnchor="middle"
          className="fill-series-1 text-[10px] font-semibold"
        >
          Trade window
        </text>
        {/* season line, played part darker */}
        <line
          x1={x(START)}
          x2={x(END)}
          y1={axis + 12}
          y2={axis + 12}
          className="stroke-border"
          strokeWidth={4}
        />
        <line
          x1={x(START)}
          x2={x(today)}
          y1={axis + 12}
          y2={axis + 12}
          className="stroke-ink/60"
          strokeWidth={4}
        />
        {MONTHS.map(([d, m]) => (
          <text
            key={d}
            x={x(d)}
            y={H - 4}
            textAnchor="middle"
            className="fill-muted-foreground text-[10px]"
          >
            {m}
          </text>
        ))}
        {/* key dates, labels on two rows so neighbors don't collide */}
        {marks.map((d, i) => {
          const cx = x(d.date);
          const row = i % 2 ? 26 : 12;
          const past = (d.end ?? d.date) < today;
          return (
            <g key={d.id} className={past ? "opacity-40" : undefined}>
              <title>{`${d.label}: ${d.what}`}</title>
              {d.end ? (
                <rect
                  x={cx}
                  y={axis + 8}
                  width={Math.max(3, x(d.end) - cx)}
                  height={8}
                  className="fill-low/60"
                  rx={2}
                />
              ) : (
                <line
                  x1={cx}
                  x2={cx}
                  y1={row + 4}
                  y2={axis + 16}
                  className="stroke-muted-foreground"
                  strokeDasharray="2 2"
                />
              )}
              <text
                x={cx}
                y={row}
                textAnchor={cx > W - 70 ? "end" : cx < 70 ? "start" : "middle"}
                className="fill-ink text-[10px] font-semibold"
              >
                {SHORT[d.id]}
              </text>
            </g>
          );
        })}
        {/* today */}
        <g>
          <line
            x1={x(today)}
            x2={x(today)}
            y1={axis - 16}
            y2={axis + 20}
            className="stroke-court"
            strokeWidth={2}
          />
          <circle
            cx={x(today)}
            cy={axis + 12}
            r={4.5}
            className="fill-court stroke-panel"
            strokeWidth={2}
          />
          <text
            x={x(today)}
            y={axis + 28}
            textAnchor="middle"
            className="fill-ink text-[10px] font-bold"
          >
            Today
          </text>
        </g>
      </svg>
    </div>
  );
}
