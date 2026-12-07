/**
 * Payroll against the season's lines as one horizontal bar. With `after`, a second bar shows
 * where a move would leave it. Labels are words; color only repeats them.
 */
export function CapBar({
  payroll,
  after,
  lines,
  compact,
}: {
  payroll: number;
  after?: number;
  lines: { salaryCap: number; taxLevel: number; firstApron: number; secondApron: number };
  compact?: boolean;
}) {
  const max = Math.max(lines.secondApron * 1.08, payroll * 1.04, (after ?? 0) * 1.04);
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const marks = [
    { v: lines.salaryCap, label: "Cap" },
    { v: lines.taxLevel, label: "Tax" },
    { v: lines.firstApron, label: "1st" },
    { v: lines.secondApron, label: "2nd" },
  ];
  const tone = (v: number) =>
    v > lines.taxLevel ? "bg-low/80" : v > lines.salaryCap ? "bg-ink/70" : "bg-accent/80";
  const bar = (v: number, cls: string) => (
    <div className="relative h-2.5 rounded-sm bg-slot">
      <div className={`absolute inset-y-0 left-0 rounded-sm ${cls}`} style={{ width: pct(v) }} />
      {marks.map((mk) => (
        <div
          key={mk.label}
          className="absolute -inset-y-0.5 w-px bg-ink/50"
          style={{ left: pct(mk.v) }}
          aria-hidden
        />
      ))}
    </div>
  );
  // The tax and aprons sit close together, so labels alternate above and below the bar.
  const labels = (row: number) =>
    !compact && (
      <div className="relative h-3.5 text-[0.625rem] font-semibold uppercase text-muted-foreground">
        {marks
          .filter((_, i) => i % 2 === row)
          .map((mk) => (
            <span key={mk.label} className="absolute -translate-x-1/2" style={{ left: pct(mk.v) }}>
              {mk.label}
            </span>
          ))}
      </div>
    );
  return (
    <div
      className="flex flex-col gap-0.5"
      role="img"
      aria-label={`Payroll $${(payroll / 1e6).toFixed(1)}M against the cap, tax and aprons`}
    >
      {labels(0)}
      {bar(payroll, tone(payroll))}
      {after !== undefined &&
        after !== payroll &&
        bar(
          after,
          `${tone(after)} opacity-60 [background-image:repeating-linear-gradient(135deg,transparent_0_3px,rgb(255_255_255/0.45)_3px_5px)]`,
        )}
      {labels(1)}
    </div>
  );
}
