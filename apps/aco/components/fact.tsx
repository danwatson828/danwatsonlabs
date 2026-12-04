import type { ReactNode } from "react";
import { summarize, type SeriesPoint } from "@/lib/series";
import { Spark } from "./spark";
import { Tip } from "./tip";

/** A run of years in a tip: the line, what a reader would ask of it, then every year. */
export function History({
  title,
  points,
  current,
  format,
  better,
  zero = false,
  note,
  typicalLabel = "typical ACO",
}: {
  title: string;
  points: SeriesPoint[];
  current?: string;
  format: (n: number) => string;
  better: "higher" | "lower" | null;
  zero?: boolean;
  note?: string;
  typicalLabel?: string | null;
}) {
  const s = summarize(points, better, current);
  const said = [
    s.best &&
      s.worst &&
      `Best year ${s.best.label}, at ${format(s.best.value!)}. Worst ${s.worst.label}, at ${format(s.worst.value!)}.`,
    s.compared > 1 &&
      better &&
      typicalLabel &&
      `Better than the ${typicalLabel} in ${s.beatTypical} of ${s.compared} years.`,
  ].filter(Boolean);
  const hasTypical = typicalLabel !== null && points.some((p) => p.typical !== null);
  return (
    <span className="block">
      <span className="block font-semibold text-ink">{title}</span>
      <span className="mt-3 block">
        <Spark points={points} current={current} zero={zero} />
      </span>
      {hasTypical && (
        <span className="mt-1 flex gap-4 text-xs text-subtle">
          <span>
            <span
              aria-hidden="true"
              className="mr-1 inline-block h-0.5 w-3 bg-accent align-middle"
            />
            This ACO
          </span>
          <span>
            <span
              aria-hidden="true"
              className="mr-1 inline-block w-3 border-t-2 border-dashed border-subtle align-middle"
            />
            {typicalLabel === "typical ACO" ? "Typical ACO" : typicalLabel}
          </span>
        </span>
      )}
      {said.map((line) => (
        <span key={line as string} className="mt-2 block">
          {line}
        </span>
      ))}
      <span className="mt-3 block max-h-44 overflow-y-auto border-t pt-2">
        {[...points].reverse().map((p) => (
          <span
            key={p.period}
            className={`grid grid-cols-[1fr_auto_auto] gap-3 py-0.5 tabular-nums ${p.period === current ? "font-semibold text-ink" : ""}`}
          >
            <span>{p.label}</span>
            <span className="text-right">{p.value === null ? "–" : format(p.value)}</span>
            {hasTypical && (
              <span className="w-14 text-right text-subtle">
                {p.typical === null ? "" : format(p.typical)}
              </span>
            )}
          </span>
        ))}
      </span>
      {note && <span className="mt-2 block text-xs text-subtle">{note}</span>}
    </span>
  );
}

/**
 * A headline number that answers its own follow-up questions: compared with what, and how has it
 * gone before. The history opens from the number.
 */
export function Fact({
  value,
  label,
  context,
  history,
  tone = "plain",
}: {
  value: string;
  label: ReactNode;
  /** One line that makes the number mean something: a typical value, a rank, a rule. */
  context?: ReactNode;
  history?: ReactNode;
  tone?: "plain" | "low";
}) {
  const big = (
    <span
      className={`font-serif text-stat tabular-nums ${tone === "low" ? "text-low" : "text-ink"}`}
    >
      {value}
    </span>
  );
  return (
    <div className="flex flex-col gap-1.5 rounded-card border p-5">
      <dt className="text-link font-medium text-ink">{label}</dt>
      <dd className="order-first">
        {history ? (
          <Tip content={history} wide underline={false} label={`${value}. Show its history`}>
            <span className="flex items-end gap-2">
              {big}
              <span className="mb-1 text-xs font-semibold text-accent">History</span>
            </span>
          </Tip>
        ) : (
          big
        )}
      </dd>
      {context && <dd className="text-footer text-muted-foreground">{context}</dd>}
    </div>
  );
}
