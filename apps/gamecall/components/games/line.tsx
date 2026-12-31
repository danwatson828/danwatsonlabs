"use client";

import { useRef } from "react";
import { clockText, type GameFile, type Play } from "@/lib/games";

const QUARTER = 900;

/** Seconds played before each play. Overtime runs on from the end of regulation. */
export function elapsed(plays: Play[]): number[] {
  const start = plays.find((p) => p.quarter === 5)?.clock ?? QUARTER;
  return plays.map((p) =>
    p.quarter <= 4
      ? p.quarter * QUARTER - p.clock
      : 4 * QUARTER + (p.quarter - 5) * QUARTER + (start - p.clock),
  );
}

/** The home team's chance of winning through the game. Drag across it, or use the slider's keys. */
export function WinLine(p: {
  game: GameFile;
  plays: Play[];
  marked: Play[];
  at: number;
  onPick: (index: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const times = elapsed(p.plays);
  const end = Math.max(4 * QUARTER, times.at(-1)! + 5);
  const x = (i: number) => (100 * times[i]!) / end;
  const known = p.plays.filter((q) => q.chance !== null);
  const [home] = p.game.score;
  const result = home === p.game.score[1] ? 50 : home > p.game.score[1] ? 100 : 0;
  const path =
    known.map((q, i) => `${i ? "L" : "M"}${x(q.index)},${100 - q.chance!}`).join("") +
    `L100,${100 - result}`;
  const now = p.plays[p.at]!;
  const pick = (e: React.PointerEvent) => {
    const { left, width } = box.current!.getBoundingClientRect();
    const time = ((e.clientX - left) / width) * end;
    let best = 0;
    times.forEach((t, i) => {
      if (Math.abs(t - time) < Math.abs(times[best]! - time)) best = i;
    });
    p.onPick(best);
  };
  return (
    <div>
      <div className="flex justify-between text-sm text-muted-foreground">
        <span>{p.game.home} wins</span>
        <span>100%</span>
      </div>
      <div
        ref={box}
        className="relative h-28 cursor-crosshair touch-pan-y overflow-hidden bg-panel max-md:-mx-4 md:h-64"
        onPointerDown={pick}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && pick(e)}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          aria-hidden
        >
          {[25, 50, 75].map((q) => (
            <line
              key={q}
              x1={(q * 4 * QUARTER) / end}
              x2={(q * 4 * QUARTER) / end}
              y1="0"
              y2="100"
              className="stroke-border"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <line
            x1="0"
            x2="100"
            y1="50"
            y2="50"
            className="stroke-slot-border"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={path}
            fill="none"
            strokeWidth="2"
            strokeLinejoin="round"
            className="stroke-ink"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {p.marked.map(
          (q) =>
            q.chance !== null && (
              <span
                key={q.index}
                className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-panel"
                style={{ left: `${x(q.index)}%`, top: `${100 - q.chance}%` }}
              />
            ),
        )}
        <span
          className="pointer-events-none absolute inset-y-0 w-px bg-ink"
          style={{ left: `${x(now.index)}%` }}
        />
        {now.chance !== null && (
          <span
            className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-accent"
            style={{ left: `${x(now.index)}%`, top: `${100 - now.chance}%` }}
          />
        )}
      </div>
      <div className="flex justify-between text-sm text-muted-foreground">
        <span>{p.game.away} wins</span>
        <span>Drag to any play</span>
      </div>
      <input
        type="range"
        min={0}
        max={p.plays.length - 1}
        value={p.at}
        onChange={(e) => p.onPick(Number(e.target.value))}
        aria-label="Play"
        aria-valuetext={`${clockText(now)}, play ${p.at + 1} of ${p.plays.length}`}
        style={
          { "--along": `${(100 * p.at) / Math.max(p.plays.length - 1, 1)}%` } as React.CSSProperties
        }
        className="slider mt-1"
      />
    </div>
  );
}
