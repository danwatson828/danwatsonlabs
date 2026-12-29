"use client";

import { useState } from "react";

export interface Point {
  key: string;
  /** Under the chart: shown for the first, the last and the one picked. */
  label: string;
  value: number;
  low?: number;
  high?: number;
  /** The full reading, shown when picked. */
  text: string;
}

const tone = ({ value, low = value, high = value }: Point) =>
  low > 0 ? "bg-accent" : high < 0 ? "bg-low" : "bg-muted-foreground";

/** One value a season: a dot with its range, or a bar when there's no range. Hover, tap or use the
 * arrow keys to read one. */
export function Trend(p: { title: string; points: Point[]; min: number; max: number }) {
  const [on, setOn] = useState(p.points.length - 1);
  const at = (x: number) => (100 * (Math.min(Math.max(x, p.min), p.max) - p.min)) / (p.max - p.min);
  const now = p.points[Math.min(on, p.points.length - 1)]!;
  return (
    <figure>
      <div className="relative flex h-40 touch-pan-y" role="group" aria-label={p.title}>
        <span
          className="pointer-events-none absolute inset-x-0 h-px bg-slot-border"
          style={{ bottom: `${at(0)}%` }}
        />
        {p.points.map((x, i) => (
          <button
            key={x.key}
            type="button"
            tabIndex={i === on ? 0 : -1}
            aria-label={x.text}
            aria-pressed={i === on}
            onPointerEnter={() => setOn(i)}
            onFocus={() => setOn(i)}
            onClick={() => setOn(i)}
            onKeyDown={(e) => {
              const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
              const next = by && e.currentTarget.parentElement?.querySelectorAll("button")[i + by];
              if (next) next.focus();
            }}
            className={`relative h-full max-w-12 min-w-0 flex-1 rounded-sm ${i === on ? "bg-slot" : ""}`}
          >
            {x.low === undefined || x.high === undefined ? (
              <span
                className={`absolute inset-x-px rounded-t-sm ${i === on ? "bg-accent" : "bg-muted-foreground"}`}
                style={{ bottom: `${at(0)}%`, height: `${at(x.value) - at(0)}%` }}
              />
            ) : (
              <>
                <span
                  className={`absolute left-1/2 w-1 -translate-x-1/2 rounded-full opacity-45 ${tone(x)}`}
                  style={{ bottom: `${at(x.low)}%`, top: `${100 - at(x.high)}%` }}
                />
                <span
                  className={`absolute left-1/2 size-2 -translate-x-1/2 translate-y-1/2 rounded-full ${tone(x)}`}
                  style={{ bottom: `${at(x.value)}%` }}
                />
              </>
            )}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-sm text-muted-foreground">
        <span>{p.points[0]!.label}</span>
        {p.points.length > 1 && p.points.length > 6 && <span>{p.points.at(-1)!.label}</span>}
      </div>
      <figcaption className="mt-1 min-h-12 text-ink" aria-live="polite">
        {now.text}
      </figcaption>
    </figure>
  );
}
