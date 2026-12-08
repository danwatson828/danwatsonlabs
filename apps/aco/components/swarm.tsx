"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type PointerEvent } from "react";
import { halfWidth, keepLabels } from "@/lib/labels";
import { useWidth } from "./use-width";

export interface Dot {
  id: string;
  name: string;
  value: number;
  muted?: boolean;
}

interface Props {
  dots: Dot[];
  /** Drawn large, on top. */
  me?: Dot;
  format: (n: number) => string;
  /** A main mark keeps its label when there isn't room for all of them. */
  marks?: { value: number; label: string; main?: boolean }[];
  /** Which end of the axis is better, said in words under it. */
  better: "higher" | "lower" | null;
  href: (id: string) => string;
  label: string;
  height?: number;
}

const PAD = 14;

/** Every ACO is a dot, stacked so none hides another. Hover for a name, click to open. */
export function Swarm({ dots, me, format, marks = [], better, href, label, height = 170 }: Props) {
  const router = useRouter();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);

  const layout = useMemo(() => {
    const values = [...dots.map((d) => d.value), ...(me ? [me.value] : [])];
    // Ends at the 1st and 99th percentile, so one outlier can't squash everyone else.
    const sorted = [...values].sort((a, b) => a - b);
    const trim = Math.floor(sorted.length * 0.01);
    let low = sorted[trim] ?? 0;
    let high = sorted[sorted.length - 1 - trim] ?? 1;
    if (me) [low, high] = [Math.min(low, me.value), Math.max(high, me.value)];
    const span = high - low || 1;
    const inner = width - PAD * 2;
    const x = (v: number) => PAD + Math.min(1, Math.max(0, (v - low) / span)) * inner;
    const base = dots.length > 250 ? 4 : dots.length > 100 ? 4.5 : dots.length > 50 ? 5.5 : 6.5;
    // A short chart gets smaller dots, so the crowd in the middle still reads as a shape.
    const r = Math.min(base, Math.max(2.5, height / 40));
    const gap = r * 2 + 0.8;
    const placed: { x: number; y: number; dot: Dot }[] = [];
    let start = 0;
    for (const dot of [...dots].sort((a, b) => a.value - b.value)) {
      const px = x(dot.value);
      while (start < placed.length && px - placed[start]!.x > gap) start++;
      const near = placed.slice(start);
      let y = 0;
      for (let step = 0; ; step++) {
        y = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (gap / 2);
        if (near.every((n) => (n.x - px) ** 2 + (n.y - y) ** 2 >= gap * gap)) break;
        if (step > 200) break;
      }
      placed.push({ x: px, y, dot });
    }
    const tall = Math.max(1, ...placed.map((p) => Math.abs(p.y)));
    const squeeze = Math.min(1, (height / 2 - 24) / tall);
    return { placed: placed.map((p) => ({ ...p, y: p.y * squeeze })), x, r };
  }, [dots, me, width, height]);

  const mid = height / 2;
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [px, py] = [e.clientX - box.left, e.clientY - box.top - mid];
    let best: string | null = null;
    let distance = 18 ** 2;
    for (const p of layout.placed) {
      const d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d < distance) [best, distance] = [p.dot.id, d];
    }
    setHover(best);
  };
  const hit = layout.placed.find((p) => p.dot.id === hover);
  const meX = me && layout.x(me.value);
  const flip = (x: number) => Math.min(Math.max(x, 90), width - 90);

  return (
    <div ref={ref} className="relative w-full min-w-0 overflow-x-clip select-none">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={label}
        className={`absolute top-0 left-0 ${hover ? "cursor-pointer" : ""}`}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onClick={() => hover && router.push(href(hover))}
      >
        {marks.map((m) => (
          <line
            key={m.label}
            x1={layout.x(m.value)}
            x2={layout.x(m.value)}
            y1={14}
            y2={height - 14}
            className="stroke-slot-border"
          />
        ))}
        {layout.placed.map((p) => (
          <circle
            key={p.dot.id}
            cx={p.x}
            cy={mid + p.y}
            r={p.dot.id === hover ? layout.r + 2 : layout.r}
            className={`transition-[fill] ${
              p.dot.id === hover
                ? "fill-ink"
                : p.dot.muted
                  ? "fill-slot-border"
                  : me
                    ? "fill-subtle/45"
                    : "fill-accent/70"
            }`}
          />
        ))}
        {me && (
          <>
            <line
              x1={meX}
              x2={meX}
              y1={10}
              y2={height - 10}
              className="stroke-accent"
              strokeWidth={2}
            />
            <circle
              cx={meX}
              cy={mid}
              r={10}
              className="fill-accent stroke-background"
              strokeWidth={3}
            />
          </>
        )}
      </svg>
      <div style={{ height }} aria-hidden="true" />
      <div
        className="relative h-5 text-footer text-muted-foreground tabular-nums"
        aria-hidden="true"
      >
        {/* A label that would run into the one before it is left off; its line stays. */}
        {keepLabels(
          marks.map((m) => ({
            ...m,
            x: Math.min(
              Math.max(layout.x(m.value), halfWidth(m.label)),
              width - halfWidth(m.label),
            ),
          })),
        ).map((m) => (
          <span
            key={m.label}
            className="absolute -translate-x-1/2 whitespace-nowrap"
            style={{ left: m.x }}
          >
            {m.label}
          </span>
        ))}
      </div>
      {better && (
        <div
          className="mt-1 flex justify-between text-footer text-muted-foreground"
          aria-hidden="true"
        >
          <span>{better === "higher" ? "Worse" : "← Better"}</span>
          <span>{better === "higher" ? "Better →" : "Worse"}</span>
        </div>
      )}
      {hit && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 z-10 w-44 -translate-x-1/2 rounded-md bg-ink px-3 py-2 text-footer text-background shadow"
          style={{ left: flip(hit.x) }}
        >
          <span className="block font-semibold">{hit.dot.name}</span>
          {format(hit.dot.value)}
        </div>
      )}
    </div>
  );
}
