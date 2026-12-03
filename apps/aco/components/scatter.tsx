"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type PointerEvent } from "react";
import { line, tenths, type Point } from "@/lib/drivers";
import { useWidth } from "./use-width";

interface Series {
  key: string;
  label: string;
  unit: string;
  points: Point[];
}

const HEIGHT = 380;
const PAD = { left: 52, right: 14, top: 14, bottom: 44 };
const TICKS = [1, 1.5, 2, 3, 5, 7];
const pct = (n: number) => `${(n * 100).toFixed(1).replace("-", "−")}%`;

/** Every ACO, its rate against its savings rate, on a log scale so the extremes fit. */
export function UseAndSavings({ series, year }: { series: Series[]; year: number }) {
  const router = useRouter();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [key, setKey] = useState(series[0]!.key);
  const [hover, setHover] = useState<string | null>(null);
  const current = series.find((s) => s.key === key) ?? series[0]!;

  const plot = useMemo(() => {
    const p = current.points;
    const xs = p.map((d) => Math.log(d.x));
    const [x0, x1] = [Math.min(...xs) - 0.05, Math.max(...xs) + 0.05];
    const [y0, y1] = [Math.min(...p.map((d) => d.y)) - 0.01, Math.max(...p.map((d) => d.y)) + 0.01];
    const x = (v: number) =>
      PAD.left + ((Math.log(v) - x0) / (x1 - x0)) * (width - PAD.left - PAD.right);
    const y = (v: number) => PAD.top + ((y1 - v) / (y1 - y0)) * (HEIGHT - PAD.top - PAD.bottom);
    const fit = line(p);
    const straight = Array.from({ length: 61 }, (_, i) => Math.exp(x0 + ((x1 - x0) * i) / 60))
      .map((v) => ({ x: v, y: fit.intercept + fit.slope * v }))
      .filter((q) => q.y >= y0 && q.y <= y1);
    const magnitudes = [10, 100, 1000, 10_000].flatMap((m) => TICKS.map((t) => t * m));
    const inside = magnitudes.filter((t) => t >= Math.exp(x0) && t <= Math.exp(x1));
    let last = -Infinity;
    const xTicks = inside.filter((t) => {
      if (x(t) - last < 56) return false;
      last = x(t);
      return true;
    });
    const yTicks = Array.from({ length: 12 }, (_, i) => -0.2 + i * 0.05).filter(
      (t) => t > y0 && t < y1,
    );
    const path = (q: { x: number; y: number }[]) =>
      q.map((d, i) => `${i ? "L" : "M"}${x(d.x).toFixed(1)},${y(d.y).toFixed(1)}`).join("");
    const groups = tenths(p);
    return { x, y, straight: path(straight), groups, medians: path(groups), xTicks, yTicks };
  }, [current, width]);

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    let best: string | null = null;
    let distance = 16 ** 2;
    for (const p of current.points) {
      const d =
        (plot.x(p.x) - (e.clientX - box.left)) ** 2 + (plot.y(p.y) - (e.clientY - box.top)) ** 2;
      if (d < distance) [best, distance] = [p.id, d];
    }
    setHover(best);
  };
  const hit = current.points.find((p) => p.id === hover);
  const [first, final] = [plot.groups[0]!, plot.groups.at(-1)!];
  const homes = current.points.filter((p) => p.nursingHome).length;

  return (
    <figure>
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Measure">
        {series.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={s.key === key}
            onClick={() => {
              setKey(s.key);
              setHover(null);
            }}
            className="rounded-full border px-4 py-1.5 text-footer font-semibold text-muted-foreground transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          >
            {s.label}
          </button>
        ))}
      </div>
      <ul className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-footer text-muted-foreground">
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-6 bg-accent" aria-hidden="true" /> Median of each tenth of ACOs
        </li>
        <li className="flex items-center gap-2">
          <span className="w-6 border-t-2 border-dashed border-ink" aria-hidden="true" /> Straight
          line through every ACO
        </li>
        <li className="flex items-center gap-2">
          <span
            className="size-3 rounded-full border-2 border-ink bg-background"
            aria-hidden="true"
          />{" "}
          Nursing-home ACOs ({homes})
        </li>
      </ul>
      <div ref={ref} className="relative w-full min-w-0 overflow-x-clip select-none">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${current.label} against savings rate, ${current.points.length} ACOs, PY${year}. Median savings rate goes from ${pct(first.y)} in the lowest tenth to ${pct(final.y)} in the highest.`}
          className={`absolute top-0 left-0 ${hover ? "cursor-pointer" : ""}`}
          onPointerMove={move}
          onPointerLeave={() => setHover(null)}
          onClick={() => hover && router.push(`/aco/${hover}/${year}`)}
        >
          {plot.yTicks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={plot.y(t)}
                y2={plot.y(t)}
                className={Math.abs(t) < 1e-9 ? "stroke-subtle" : "stroke-border"}
              />
              <text
                x={PAD.left - 8}
                y={plot.y(t) + 4}
                textAnchor="end"
                className="fill-subtle text-[12px] tabular-nums"
              >
                {`${Math.round(t * 100)}%`.replace("-", "−")}
              </text>
            </g>
          ))}
          {plot.xTicks.map((t) => (
            <text
              key={t}
              x={plot.x(t)}
              y={HEIGHT - 24}
              textAnchor="middle"
              className="fill-subtle text-[12px] tabular-nums"
            >
              {t.toLocaleString("en-US")}
            </text>
          ))}
          <text
            x={width - PAD.right}
            y={HEIGHT - 5}
            textAnchor="end"
            className="fill-subtle text-[12px]"
          >
            {current.label}, {current.unit} (log scale) →
          </text>
          {current.points.map((p) => (
            <circle
              key={p.id}
              cx={plot.x(p.x)}
              cy={plot.y(p.y)}
              r={p.id === hover ? 6 : 4}
              strokeWidth={p.nursingHome ? 2 : 0}
              className={
                p.id === hover
                  ? "fill-ink"
                  : p.nursingHome
                    ? "fill-background stroke-ink"
                    : "fill-subtle/40"
              }
            />
          ))}
          <path
            d={plot.straight}
            className="fill-none stroke-ink"
            strokeWidth={2}
            strokeDasharray="6 5"
          />
          <path d={plot.medians} className="fill-none stroke-accent" strokeWidth={2.5} />
          {plot.groups.map((g, i) => (
            <circle
              key={i}
              cx={plot.x(g.x)}
              cy={plot.y(g.y)}
              r={5}
              strokeWidth={2}
              className="fill-accent stroke-background"
            />
          ))}
        </svg>
        <div style={{ height: HEIGHT }} aria-hidden="true" />
        {hit && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 w-48 -translate-x-1/2 rounded-md bg-ink px-3 py-2 text-footer text-background shadow"
            style={{
              left: Math.min(Math.max(plot.x(hit.x), 100), width - 100),
              top: plot.y(hit.y) > 110 ? plot.y(hit.y) - 92 : plot.y(hit.y) + 14,
            }}
          >
            <span className="block font-semibold">{hit.name}</span>
            {hit.x.toLocaleString("en-US", { maximumFractionDigits: 0 })} {current.unit}
            <span className="block">{pct(hit.y)} savings rate</span>
          </div>
        )}
      </div>
      <figcaption className="mt-3 max-w-3xl">
        The tenth of ACOs with the lowest{" "}
        {current.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())} had a median savings rate
        of <strong className="text-ink">{pct(first.y)}</strong>; the tenth with the highest,{" "}
        <strong className="text-ink">{pct(final.y)}</strong>.
      </figcaption>
    </figure>
  );
}
