export interface Bar {
  label: string;
  value: number;
  text: string;
  note?: string;
  /** Draws a line above this bar: values above and below aren't comparable. */
  breakBefore?: string;
  muted?: boolean;
}

/** Horizontal bars from one zero line. Every bar carries its value, so color is never needed to read it. */
export function Bars({ bars, label }: { bars: Bar[]; label: string }) {
  const max = Math.max(0, ...bars.map((b) => b.value));
  const min = Math.min(0, ...bars.map((b) => b.value));
  const span = max - min || 1;
  const zero = (-min / span) * 100;
  return (
    <ul aria-label={label} className="space-y-2">
      {bars.map((b) => {
        const width = (Math.abs(b.value) / span) * 100;
        return (
          <li key={b.label}>
            {b.breakBefore && (
              <p className="mt-4 mb-3 border-t pt-2 text-footer text-subtle">{b.breakBefore}</p>
            )}
            <div
              className="group grid grid-cols-[7rem_1fr_6.5rem] items-center gap-3 sm:grid-cols-[13rem_1fr_7.5rem]"
              title={`${b.label}: ${b.text}${b.note ? ` (${b.note})` : ""}`}
            >
              <span className="text-sm text-ink">
                {b.label}
                {b.note && <span className="block text-footer text-subtle">{b.note}</span>}
              </span>
              <span className="relative block h-5" aria-hidden="true">
                <span
                  className="absolute inset-y-0 w-px bg-slot-border"
                  style={{ left: `${zero}%` }}
                />
                <span
                  className={`absolute inset-y-0.5 group-hover:opacity-80 ${
                    b.value < 0 ? "rounded-l-sm" : "rounded-r-sm"
                  } ${b.muted ? "bg-slot-border" : "bg-accent"}`}
                  style={{
                    left: `${b.value < 0 ? zero - width : zero}%`,
                    width: `${width}%`,
                  }}
                />
              </span>
              <span className="text-right text-sm font-medium text-ink tabular-nums">{b.text}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
