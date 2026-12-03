export interface Mark {
  value: number;
  low?: number;
  high?: number;
  kind: "solid" | "hollow" | "muted";
  name: string;
}
interface Props {
  rows: { label: string; note?: string; marks: Mark[] }[];
  min: number;
  max: number;
  format: (n: number) => string;
  /** Vertical reference lines. */
  lines?: { value: number; label: string }[];
  legend: { kind: Mark["kind"]; label: string }[];
  label: string;
}

const DOT: Record<Mark["kind"], string> = {
  solid: "bg-accent border-accent",
  hollow: "bg-background border-ink",
  muted: "bg-subtle border-subtle",
};
const Dot = ({ kind }: { kind: Mark["kind"] }) => (
  <span className={`inline-block size-3 rounded-full border-2 ${DOT[kind]}`} aria-hidden="true" />
);

/** Estimates with their intervals, one line per mark. Numbers are printed, so color isn't needed. */
export function DotRows({ rows, min, max, format, lines = [], legend, label }: Props) {
  const at = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`;
  const named = rows.some((r) => r.marks.length > 1);
  const grid = named
    ? "grid grid-cols-[7.5rem_1fr_3rem] items-center gap-x-3 sm:grid-cols-[9.5rem_1fr_10rem]"
    : "grid grid-cols-[1fr_3rem] items-center gap-x-3 sm:grid-cols-[1fr_10rem]";
  return (
    <figure aria-label={label}>
      <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-footer text-muted-foreground">
        {legend.map((l) => (
          <li key={l.label} className="flex items-center gap-2">
            <Dot kind={l.kind} /> {l.label}
          </li>
        ))}
      </ul>
      <div className="sm:grid sm:grid-cols-[11rem_1fr]" aria-hidden="true">
        <div className={`${grid} sm:col-start-2`}>
          {named && <span />}
          <span className="relative block h-5 text-footer text-subtle">
            {lines.map((l) => (
              <span
                key={l.label}
                className="absolute -translate-x-1/2 whitespace-nowrap"
                style={{ left: at(l.value) }}
              >
                {l.label}
              </span>
            ))}
          </span>
        </div>
      </div>
      {rows.map((r) => (
        <div key={r.label} className="border-t py-2 sm:grid sm:grid-cols-[11rem_1fr]">
          <p className="text-sm font-medium text-ink sm:pr-5">
            {r.label}
            {r.note && <span className="block text-footer font-normal text-subtle">{r.note}</span>}
          </p>
          <ul>
            {r.marks.map((m) => (
              <li key={m.name} className={grid}>
                <span className={named ? "text-footer leading-tight" : "sr-only"}>{m.name}</span>
                <span className="relative block h-6" aria-hidden="true">
                  {lines.map((l) => (
                    <span
                      key={l.label}
                      className="absolute inset-y-0 w-px bg-slot-border"
                      style={{ left: at(l.value) }}
                    />
                  ))}
                  {m.low !== undefined && m.high !== undefined && (
                    <span
                      className={`absolute top-1/2 h-0.5 -translate-y-1/2 ${m.kind === "solid" ? "bg-accent" : m.kind === "muted" ? "bg-subtle" : "bg-ink"}`}
                      style={{ left: at(m.low), right: `calc(100% - ${at(m.high)})` }}
                    />
                  )}
                  <span
                    className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${DOT[m.kind]}`}
                    style={{ left: at(m.value) }}
                  />
                </span>
                <span className="text-right text-footer whitespace-nowrap tabular-nums">
                  <span className="font-semibold text-ink">{format(m.value)}</span>
                  {m.low !== undefined && m.high !== undefined && (
                    <span className="hidden text-subtle sm:inline">
                      {" "}
                      {format(m.low)} to {format(m.high)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </figure>
  );
}
