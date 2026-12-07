import { readable, type KeyDate } from "@dwl/cba-rules";
import { DaysTo } from "@/components/countdown";
import { Panel } from "@/components/ui";

const KIND: Record<KeyDate["kind"], { label: string; className: string }> = {
  trade: { label: "Trades", className: "border-series-1/40 bg-series-1/10 text-series-1" },
  money: { label: "Money", className: "border-low/40 bg-low-soft text-low" },
  roster: { label: "Roster", className: "border-accent/40 bg-accent-soft text-accent" },
  season: { label: "Season", className: "border-border text-muted-foreground" },
};

const day = (iso: string) => readable(iso).replace(/, \d{4}$/, "");

/** Every key date, what it changes, and (with `notes`) what it means for one team. */
export function KeyDates({
  dates,
  today,
  notes = {},
  title = "Key dates",
}: {
  dates: KeyDate[];
  today: string;
  notes?: Record<string, React.ReactNode>;
  title?: string;
}) {
  const ahead = dates.filter((d) => (d.end ?? d.date) >= today);
  const past = dates.filter((d) => (d.end ?? d.date) < today);
  return (
    <Panel title={title} bodyClass="divide-y">
      {ahead.map((d) => (
        <article key={d.id} className="grid gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[9rem_1fr]">
          <div className="flex flex-col">
            <span className="text-link font-semibold text-ink">
              {day(d.date)}
              {d.end && `–${day(d.end).replace(/^[A-Z][a-z]{2} /, "")}`}
            </span>
            <span className="text-footer tabular-nums text-muted-foreground">
              <DaysTo date={d.date} fallback={today} />
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-link font-semibold text-ink">{d.label}</span>
              <span className={`chip ${KIND[d.kind].className}`}>{KIND[d.kind].label}</span>
            </p>
            <p className="text-footer text-body">{d.what}</p>
            {notes[d.id] && (
              <div className="rounded-sm border-l-2 border-court bg-slot px-2 py-1 text-footer text-ink">
                {notes[d.id]}
              </div>
            )}
            <p className="text-footer text-muted-foreground">Source: {d.source}</p>
          </div>
        </article>
      ))}
      {past.length > 0 && (
        <details className="px-3 py-2">
          <summary className="cursor-pointer text-footer font-semibold text-muted-foreground">
            Already passed ({past.length})
          </summary>
          <ul className="flex flex-col gap-1 pt-2">
            {past.map((d) => (
              <li key={d.id} className="text-footer text-muted-foreground">
                <strong className="text-ink">{day(d.date)}</strong> · {d.label}: {d.what}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}
