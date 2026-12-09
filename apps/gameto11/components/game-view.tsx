"use client";
/**
 * The game on screen. Everything here reads the event log through its beats: the court, the
 * scoreboard and Gus Glass's play-by-play. No randomness; the same link plays the same game.
 */
import { useEffect, useMemo, useState } from "react";
import type { GameLog, PlayByPlay, Side } from "@dwl/gameto11-engine";
import { buildBeats, type Pos } from "@/lib/beats";
import type { Kit } from "@/lib/colors";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { Court } from "./court";
import { Scoreboard } from "./scoreboard";

const PHASE_MS = [650, 550, 850];
const END_MS = [0, 0, 1400];

function Token({
  pos,
  kit,
  number,
  label,
  jumping,
  labelAbove = false,
}: {
  pos: Pos;
  kit: Kit;
  number: string | null;
  label: string;
  jumping: boolean;
  labelAbove?: boolean;
}) {
  return (
    <g
      style={{
        transform: `translate(${pos.x}px, ${pos.y}px)`,
        transition: "transform 520ms cubic-bezier(.3,1.4,.5,1)",
      }}
    >
      <g className={jumping ? "animate-bob" : undefined}>
        <ellipse cx={0.3} cy={0.4} rx={2.1} ry={1.7} fill="var(--ink)" opacity={0.25} />
        <circle
          r={1.9}
          fill={kit.jersey ?? "var(--accent)"}
          stroke="var(--ink)"
          strokeWidth={0.4}
        />
        <circle
          r={1.9}
          fill="none"
          stroke={kit.trim ?? "var(--pop)"}
          strokeWidth={0.25}
          strokeDasharray="0.6 0.5"
        />
        {number !== null && (
          <text
            y={0.75}
            textAnchor="middle"
            fontSize={2.1}
            fontFamily="var(--font-display)"
            fill={kit.numberInk === "white" ? "var(--court-line)" : "var(--ink)"}
          >
            {number}
          </text>
        )}
        <text
          y={labelAbove ? -2.6 : 4}
          textAnchor="middle"
          fontSize={1.7}
          fontWeight={800}
          fill="var(--ink)"
          stroke="var(--court-line)"
          strokeWidth={0.5}
          paintOrder="stroke"
        >
          {label}
        </text>
      </g>
    </g>
  );
}

function Ball({ pos, flying, duration }: { pos: Pos; flying: boolean; duration: number }) {
  return (
    <g
      style={{
        transform: `translate(${pos.x}px, ${pos.y}px)`,
        transition: `transform ${duration}ms ease-in-out`,
      }}
    >
      <g
        className={flying ? "ball-arc" : "animate-bob"}
        style={{ animationDuration: flying ? `${duration}ms` : "500ms" }}
      >
        <circle r={0.75} fill="var(--ball)" stroke="var(--ink)" strokeWidth={0.2} />
        <path d="M -0.75 0 H 0.75 M 0 -0.75 V 0.75" stroke="var(--ink)" strokeWidth={0.12} />
      </g>
    </g>
  );
}

export function GameView({
  log,
  pbp,
  names,
  kits,
  numbers,
  onDone,
}: {
  log: GameLog;
  pbp: PlayByPlay[];
  names: { a: string; b: string };
  kits: [Kit, Kit];
  numbers: [string | null, string | null];
  onDone: () => void;
}) {
  const reduced = useReducedMotion();
  const beats = useMemo(() => buildBeats(log, pbp), [log, pbp]);
  const total = beats.length * 3;
  const [step, setStep] = useState(0);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [playing, setPlaying] = useState(true);

  const bi = Math.min(Math.floor(step / 3), beats.length - 1);
  const phase = step % 3;
  const beat = beats[bi]!;
  const isEnd = beat.kind === "end";
  const ms = (isEnd ? END_MS : PHASE_MS)[phase]! / speed / (reduced ? 1.5 : 1);

  useEffect(() => {
    if (!playing) return;
    if (step >= total - 1) {
      const t = setTimeout(onDone, 900 / speed);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setStep((s) => s + 1), ms);
    return () => clearTimeout(t);
  }, [step, playing, ms, total, onDone, speed]);

  const shown = beats.slice(0, phase === 2 ? bi + 1 : bi);
  const score: [number, number] = shown.length ? shown[shown.length - 1]!.score : [0, 0];
  const ball: Side = phase === 2 ? beat.next : beat.off;
  const lastLine = shown[shown.length - 1]?.line.text ?? "";
  const tags = beat.line && log.events[beat.line.i]?.tags;
  const note = phase === 2 && tags?.includes("gamePoint") && !isEnd ? "GAME POINT" : undefined;

  // Who stands where: the offense at its spot, the defense between it and the rim.
  const offSide = beat.off;
  const defSide: Side = offSide === "a" ? "b" : "a";
  const pos: Record<Side, Pos> = { a: beat.offPos, b: beat.defPos };
  if (offSide === "b") {
    pos.b = beat.offPos;
    pos.a = beat.defPos;
  }
  const ballPos =
    phase === 0
      ? { x: beat.offPos.x + 1.4, y: beat.offPos.y + 0.9 }
      : phase === 1
        ? beat.ballTo
        : beat.ballEnd;

  return (
    <section aria-label="The game" className="space-y-3">
      <Scoreboard names={names} score={score} ball={ball} kits={kits} note={note} />
      {!reduced && (
        <div className="cel overflow-hidden p-0">
          <Court label="The half court" className="mx-auto block max-h-[50dvh] w-full">
            <Token
              pos={pos[defSide]}
              kit={kits[defSide === "a" ? 0 : 1]}
              number={numbers[defSide === "a" ? 0 : 1]}
              label={names[defSide]}
              jumping={phase === 1 && beat.kind === "block"}
              labelAbove
            />
            <Token
              pos={pos[offSide]}
              kit={kits[offSide === "a" ? 0 : 1]}
              number={numbers[offSide === "a" ? 0 : 1]}
              label={names[offSide]}
              jumping={phase === 1 && beat.kind !== "turnover"}
            />
            <Ball
              key={`${bi}-${phase}`}
              pos={ballPos}
              flying={phase === 1}
              duration={Math.max(120, ms * 0.9)}
            />
            {phase === 2 && (
              <g
                key={`pop-${bi}`}
                style={{ transform: `translate(${beat.pop.at.x}px, ${beat.pop.at.y}px)` }}
              >
                <g
                  className="animate-pop-up"
                  style={{ animationDuration: `${Math.max(400, ms)}ms` }}
                >
                  <text
                    textAnchor="middle"
                    fontSize={3.4}
                    fontFamily="var(--font-display)"
                    fill="var(--pop)"
                    stroke="var(--ink)"
                    strokeWidth={0.55}
                    paintOrder="stroke"
                  >
                    {beat.pop.main}
                  </text>
                  {beat.pop.sub && (
                    <text
                      y={2.6}
                      textAnchor="middle"
                      fontSize={1.9}
                      fontFamily="var(--font-display)"
                      fill="var(--court-line)"
                      stroke="var(--ink)"
                      strokeWidth={0.45}
                      paintOrder="stroke"
                    >
                      {beat.pop.sub}
                    </text>
                  )}
                </g>
              </g>
            )}
          </Court>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setPlaying((p) => !p)} className="btn-ghost">
          {playing ? "Pause" : "Play"}
        </button>
        <div
          role="radiogroup"
          aria-label="Speed"
          className="inline-flex rounded-full border-2 border-ink bg-panel p-0.5 text-sm font-extrabold"
        >
          {([1, 2] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={speed === s}
              onClick={() => setSpeed(s)}
              className={`rounded-full px-3 py-1 ${speed === s ? "bg-ink text-panel" : "text-ink"}`}
            >
              {s}x
            </button>
          ))}
        </div>
        <button type="button" onClick={onDone} className="btn-ghost ml-auto">
          Skip to the end
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {lastLine}
      </p>
      <section aria-labelledby="pbp" className="cel p-3">
        <h2 id="pbp" className="flex items-center justify-between font-display text-sm text-ink">
          Play-by-play{" "}
          <span className="text-xs font-sans font-bold text-muted-foreground">with Gus Glass</span>
        </h2>
        <ol
          className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-sm"
          aria-label="Plays, newest first"
        >
          {[...shown].reverse().map((b, k) => (
            <li
              key={b.line.i}
              className={`flex gap-2 ${k === 0 ? "font-semibold text-ink animate-bounce-in" : ""}`}
            >
              <span className="w-12 shrink-0 font-display text-xs tabular-nums text-muted-foreground">
                {b.score[0]}–{b.score[1]}
              </span>
              <span>{b.line.text}</span>
            </li>
          ))}
          {!shown.length && <li className="text-muted-foreground">{names.a} checks the ball…</li>}
        </ol>
      </section>
    </section>
  );
}
