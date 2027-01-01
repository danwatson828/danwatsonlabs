"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export interface RaceLine {
  code: string;
  name: string;
  title: number[];
}

// The team last opened, as the sidebar saves it (see your-team.tsx).
const KEY = "fo-team";
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

const pct = (x: number) => `${Math.round(100 * x)}%`;
const short = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

const H = 220;
const PAD = { top: 10, right: 64, bottom: 22, left: 30 };

/**
 * Title odds over the season, one line per contender: the leader and the runner-up in the two
 * series colors, the rest in gray, your team (if saved) in ink. Labels sit at the line ends;
 * hover, tap or arrow keys show every shown team on a date.
 */
export function TitleRaceChart({
  dates,
  replayed,
  lines,
  top = 6,
}: {
  dates: string[];
  /** Dates worked out afterward rather than saved at the time: drawn over a shaded band. */
  replayed: boolean[];
  lines: RaceLine[];
  top?: number;
}) {
  const mine = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY),
    () => undefined,
  );
  const box = useRef<HTMLDivElement>(null);
  // Unknown until measured: the chart draws at the width it will keep, so nothing jumps.
  const [width, setWidth] = useState<number | null>(null);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const last = dates.length - 1;
  const ranked = lines.toSorted((a, b) => b.title[last]! - a.title[last]!);
  const shown = ranked.slice(0, top);
  // Your team joins the contenders if it has had a real chance at some point.
  const extra = mine
    ? ranked.find((l) => l.code === mine && !shown.includes(l) && Math.max(...l.title) >= 0.01)
    : undefined;
  const drawn = extra ? [...shown, extra] : shown;
  const role = (code: string) =>
    code === ranked[0]?.code
      ? "one"
      : code === ranked[1]?.code
        ? "two"
        : code === mine
          ? "mine"
          : "rest";
  const STROKE = {
    one: "stroke-series-1",
    two: "stroke-series-2",
    mine: "stroke-ink",
    rest: "stroke-muted-foreground/45",
  } as const;
  const FILL = {
    one: "fill-series-1",
    two: "fill-series-2",
    mine: "fill-ink",
    rest: "fill-muted-foreground/60",
  } as const;

  const max = Math.max(0.1, ...drawn.flatMap((l) => l.title));
  const ceil = Math.ceil(max * 10) / 10;
  const w = Math.max(280, width ?? 0);
  // Spaced by date, so weekly replays and daily saves sit at their true distance apart.
  const t = dates.map((d) => Date.parse(`${d}T12:00:00Z`));
  const span = Math.max(1, t[last]! - t[0]!);
  const x = (i: number) => PAD.left + ((t[i]! - t[0]!) / span) * (w - PAD.left - PAD.right);
  const lastReplayed = replayed.lastIndexOf(true);
  const y = (v: number) => PAD.top + (1 - v / ceil) * (H - PAD.top - PAD.bottom);
  const grid = Array.from({ length: Math.round(ceil * 10) + 1 }, (_, k) => k / 10).filter(
    (_, k, all) => all.length <= 6 || k % 2 === 0,
  );
  // Date labels at least 56px apart, opening night and today always shown.
  const ticks = dates
    .map((_, i) => i)
    .reduce<number[]>((out, i) => {
      const gap = (j: number) => Math.abs(x(i) - x(j)) >= 56;
      if (i === 0 || (gap(out.at(-1)!) && (i === last || gap(last)))) out.push(i);
      else if (i === last) out[out.length - 1] = i;
      return out;
    }, []);

  // End labels: by height, nudged apart so none overlap.
  const ends = drawn
    .map((l) => ({ l, y: y(l.title[last]!) }))
    .sort((a, b) => a.y - b.y)
    .reduce<{ l: RaceLine; y: number }[]>((out, e) => {
      const prev = out.at(-1);
      out.push({ l: e.l, y: prev ? Math.max(e.y, prev.y + 12) : e.y });
      return out;
    }, []);

  const hover = at ?? null;
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const px = clientX - r.left;
    let best = 0;
    for (let i = 1; i <= last; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setAt(best);
  };
  const tipRows = hover === null ? [] : drawn.toSorted((a, b) => b.title[hover]! - a.title[hover]!);
  const tipLeft = hover === null ? 0 : x(hover);

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={box}
        className="relative touch-pan-y outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
        style={{ height: H }}
        tabIndex={0}
        role="group"
        aria-roledescription="chart"
        aria-label={`Title odds by date, ${short(dates[0]!)} to ${short(dates[last]!)}: ${shown
          .map((l) => `${l.name} ${pct(l.title[0]!)} to ${pct(l.title[last]!)}`)
          .join("; ")}. Left and right arrows step through the dates.`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            const step = e.key === "ArrowLeft" ? -1 : 1;
            setAt((i) => Math.min(last, Math.max(0, (i ?? last) + step)));
          } else if (e.key === "Escape") setAt(null);
        }}
      >
        {width !== null && (
          <svg width={w} height={H} className="block max-w-full overflow-visible" aria-hidden>
            {lastReplayed >= 0 && (
              <g>
                <rect
                  x={PAD.left}
                  y={PAD.top}
                  width={Math.max(0, x(lastReplayed) - PAD.left)}
                  height={H - PAD.top - PAD.bottom}
                  className="fill-slot/70"
                />
                <text
                  x={PAD.left + 4}
                  y={PAD.top + 10}
                  className="fill-muted-foreground text-[10px] italic"
                >
                  Replayed
                </text>
              </g>
            )}
            {grid.map((g) => (
              <g key={g}>
                <line
                  x1={PAD.left}
                  x2={w - PAD.right}
                  y1={y(g)}
                  y2={y(g)}
                  className={g === 0 ? "stroke-border" : "stroke-border/60"}
                  strokeDasharray={g === 0 ? undefined : "2 3"}
                />
                <text
                  x={PAD.left - 6}
                  y={y(g)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-muted-foreground text-[10px] tabular-nums"
                >
                  {pct(g)}
                </text>
              </g>
            ))}
            {dates.map((d, i) =>
              ticks.includes(i) ? (
                <text
                  key={d}
                  x={x(i)}
                  y={H - 6}
                  textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
                  className="fill-muted-foreground text-[10px]"
                >
                  {i === 0 ? "Opening" : i === last ? "Today" : short(d)}
                </text>
              ) : null,
            )}
            {hover !== null && (
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.top}
                y2={H - PAD.bottom}
                className="stroke-ink/30"
              />
            )}
            {/* Gray first, so the colored lines sit on top. */}
            {drawn
              .toSorted(
                (a, b) => (role(a.code) === "rest" ? 0 : 1) - (role(b.code) === "rest" ? 0 : 1),
              )
              .map((l) => {
                const r = role(l.code);
                return (
                  <g key={l.code}>
                    <path
                      d={l.title.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("")}
                      fill="none"
                      strokeWidth={r === "rest" ? 1.5 : 2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      className={STROKE[r]}
                    />
                    <circle
                      cx={x(hover ?? last)}
                      cy={y(l.title[hover ?? last]!)}
                      r={r === "rest" ? 3 : 4}
                      strokeWidth={2}
                      className={`${FILL[r]} stroke-panel`}
                    />
                  </g>
                );
              })}
            {ends.map(({ l, y: ly }) => {
              const r = role(l.code);
              return (
                <text
                  key={l.code}
                  x={w - PAD.right + 8}
                  y={ly}
                  dy="0.32em"
                  className={`text-[10.5px] tabular-nums ${r === "rest" ? "fill-muted-foreground" : "fill-ink font-semibold"}`}
                >
                  {l.code} {pct(l.title[last]!)}
                </text>
              );
            })}
          </svg>
        )}
        {width !== null && hover !== null && (
          <div
            className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-md border bg-panel px-2.5 py-2 text-footer text-body shadow-md"
            style={tipLeft > w / 2 ? { right: w - tipLeft + 10 } : { left: tipLeft + 10 }}
          >
            <p className="mb-1 font-semibold text-ink">
              {hover === 0 ? "Opening night" : hover === last ? "Today" : short(dates[hover]!)}
              {replayed[hover] ? (
                <span className="font-normal text-muted-foreground"> · replayed</span>
              ) : null}
            </p>
            <ul className="flex flex-col gap-0.5">
              {tipRows.map((l) => (
                <li key={l.code} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5">
                    <svg width="10" height="10" aria-hidden>
                      <circle cx="5" cy="5" r="4" className={FILL[role(l.code)]} />
                    </svg>
                    {l.code}
                  </span>
                  <span className="font-semibold tabular-nums">{pct(l.title[hover]!)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-footer text-muted-foreground">
        {drawn
          .filter((l) => role(l.code) !== "rest")
          .map((l) => (
            <li key={l.code} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={`inline-block h-0.5 w-3.5 rounded-full ${
                  { one: "bg-series-1", two: "bg-series-2", mine: "bg-ink", rest: "" }[role(l.code)]
                }`}
              />
              {l.name}
              {role(l.code) === "mine" ? " (your team)" : ""}
            </li>
          ))}
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-0.5 w-3.5 rounded-full bg-muted-foreground/45"
          />
          Other top-{top} teams
        </li>
        {lastReplayed >= 0 && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block size-2.5 rounded-[2px] border bg-slot" />
            Replayed afterward
          </li>
        )}
      </ul>
      {/* A table is never narrower than its columns, so sr-only has to go around it. */}
      <div className="sr-only">
        <table>
          <caption>Title odds by date</caption>
          <thead>
            <tr>
              <th scope="col">Team</th>
              {dates.map((d) => (
                <th key={d} scope="col">
                  {short(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {drawn.map((l) => (
              <tr key={l.code}>
                <th scope="row">{l.name}</th>
                {l.title.map((v, i) => (
                  <td key={dates[i]}>{pct(v)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
