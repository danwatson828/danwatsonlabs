export interface Squares {
  label: string;
  total: number;
  /** Counted in order: strongest first. */
  held: number;
  between: number;
}

const KINDS = [
  { key: "held", label: "Holds up every way", box: "bg-accent" },
  {
    key: "between",
    label: "Differs between ACOs only",
    box: "bg-accent-soft border border-accent",
  },
  { key: "none", label: "Not detected, or detected only one way", box: "bg-slot border" },
] as const;

/** One square per test, so the nulls take up the room they deserve. */
export function TestSquares({ rows }: { rows: Squares[] }) {
  return (
    <figure>
      <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-footer text-muted-foreground">
        {KINDS.map((k) => (
          <li key={k.key} className="flex items-center gap-2">
            <span className={`size-3 rounded-[3px] ${k.box}`} aria-hidden="true" /> {k.label}
          </li>
        ))}
      </ul>
      {rows.map((r) => (
        <div
          key={r.label}
          className="gap-x-6 border-t py-3 sm:grid sm:grid-cols-[11rem_1fr_9rem] sm:items-center"
        >
          <p className="text-sm font-medium text-ink">{r.label}</p>
          <div className="my-2 flex flex-wrap gap-1 sm:my-0" aria-hidden="true">
            {Array.from({ length: r.total }, (_, i) => (
              <span
                key={i}
                className={`size-3 rounded-[3px] ${
                  KINDS[i < r.held ? 0 : i < r.held + r.between ? 1 : 2].box
                }`}
              />
            ))}
          </div>
          <p className="text-footer text-subtle tabular-nums">
            {r.total} tests, {r.between + r.held} between ACOs, {r.held} held
          </p>
        </div>
      ))}
    </figure>
  );
}
