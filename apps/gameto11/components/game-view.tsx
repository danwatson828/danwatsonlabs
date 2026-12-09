"use client";
/**
 * The game on screen, as a highlight reel: the best plays in order, with the scoreboard jumping
 * between them. Everything here reads the event log through its beats: the court, the
 * scoreboard, the arena's sounds, Gus Glass's written play-by-play and his shouted calls.
 * No randomness; the same link plays (and sounds) the same game.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { GameLog, PlayByPlay, Side } from "@dwl/gameto11-engine";
import { buildBeats } from "@/lib/beats";
import { callout } from "@/lib/callouts";
import { pickHighlights } from "@/lib/highlights";
import type { Kit } from "@/lib/colors";
import { crowdLevel, cuesFor } from "@/lib/sound-cues";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { useSound } from "@/lib/use-sound";
import { hush, say } from "@/lib/voice";
import { Scoreboard } from "./scoreboard";
import { Stage, type StagePlayer } from "./stage";

/** Setup, move, result. The result holds while Gus calls it, never less than this. */
const PHASE_MS = [500, 550, 650];
const END_MS = [0, 0, 1400];

export function GameView({
  log,
  pbp,
  names,
  kits,
  players,
  onDone,
}: {
  log: GameLog;
  pbp: PlayByPlay[];
  names: { a: string; b: string };
  kits: [Kit, Kit];
  players: Record<Side, StagePlayer>;
  onDone: () => void;
}) {
  const reduced = useReducedMotion();
  const beats = useMemo(() => pickHighlights(buildBeats(log, pbp)), [log, pbp]);
  const total = beats.length * 3;
  const [step, setStep] = useState(0);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [playing, setPlaying] = useState(true);
  const [spokeAt, setSpokeAt] = useState(-1);
  const audio = useSound();
  const { arena } = audio;

  const bi = Math.min(Math.floor(step / 3), beats.length - 1);
  const phase = step % 3;
  const beat = beats[bi]!;
  const isEnd = beat.kind === "end";
  const ms = (isEnd ? END_MS : PHASE_MS)[phase]! / speed / (reduced ? 1.5 : 1);

  // Gus shouts a call as each play lands, and finishes it before the next one starts.
  const ha = players.a.body.heightIn;
  const hb = players.b.body.heightIn;
  const call = useMemo(
    () => (phase === 2 ? callout(beat, names, { a: ha, b: hb }) : null),
    [beat, phase, names, ha, hb],
  );
  const line = call;
  const talking = audio.voice && playing && line !== null && spokeAt !== step;

  // The step's clock starts when it appears (or play resumes), so Gus's call and the hold run
  // together: the next play comes when both are done, not one after the other.
  const startedAt = useRef(0);
  useEffect(() => {
    startedAt.current = performance.now();
  }, [step, playing]);

  useEffect(() => {
    if (!playing || talking) return;
    const left = (full: number) => Math.max(0, full - (performance.now() - startedAt.current));
    if (step >= total - 1) {
      const t = setTimeout(onDone, left(900 / speed));
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setStep((s) => s + 1), left(ms));
    return () => clearTimeout(t);
  }, [step, playing, talking, ms, total, onDone, speed]);

  const shown = beats.slice(0, phase === 2 ? bi + 1 : bi);
  const score: [number, number] = phase === 2 ? beat.score : beat.before;
  const ball: Side = phase === 2 ? beat.next : beat.off;
  const lastLine = shown[shown.length - 1]?.line.text ?? "";
  const tags = beat.tags;
  const note = phase === 2 && tags?.includes("gamePoint") && !isEnd ? "GAME POINT" : undefined;

  // The arena: a crowd under the whole game, louder late and close, and a sound for each play.
  const [sa, sb] = score;
  useEffect(() => {
    if (!arena) return;
    arena.startCrowd(crowdLevel([sa, sb]));
  }, [arena, sa, sb]);
  useEffect(() => () => arena?.stopCrowd(), [arena]);
  useEffect(() => {
    if (arena && playing) arena.play(cuesFor(beat, phase, tags ?? []));
    // Each step sounds once; the beat, phase and tags all follow from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, arena]);
  useEffect(() => {
    if (!arena) return;
    if (playing) void arena.resume();
    else void arena.suspend();
  }, [arena, playing]);

  // Gus, out loud.
  useEffect(() => {
    if (!talking || !line) return;
    let live = true;
    void say(line, speed === 2).then(() => live && setSpokeAt(step));
    return () => {
      live = false;
      hush();
    };
  }, [talking, line, step, speed]);

  return (
    <section aria-label="The game" className="space-y-3">
      <Scoreboard names={names} score={score} ball={ball} kits={kits} note={note} />
      {!reduced && (
        <div className="cel overflow-hidden p-0">
          <Stage beat={beat} phase={phase} ms={ms} players={players} ball={ball} />
        </div>
      )}
      <p
        aria-hidden
        className="min-h-8 text-center font-display text-lg leading-tight text-ink sm:text-xl"
      >
        {call ? <span className="inline-block animate-bounce-in">{call}</span> : null}
      </p>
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
        <button
          type="button"
          onClick={audio.toggleSound}
          aria-pressed={audio.sound && !audio.blocked}
          className="btn-ghost"
        >
          {audio.blocked ? "Tap for sound" : audio.sound ? "Sound on" : "Sound off"}
        </button>
        <button
          type="button"
          onClick={audio.toggleVoice}
          aria-pressed={audio.voice}
          className="btn-ghost"
        >
          {audio.voice ? "Gus on" : "Gus off"}
        </button>
        <button type="button" onClick={onDone} className="btn-ghost ml-auto">
          Skip to the end
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {lastLine}
      </p>
      <section aria-labelledby="pbp" className="cel p-3">
        <h2 id="pbp" className="flex items-center justify-between font-display text-sm text-ink">
          Highlights{" "}
          <span className="text-xs font-sans font-bold text-muted-foreground">
            Play {bi + 1} of {beats.length} · with Gus Glass
          </span>
        </h2>
        <ol
          className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-sm"
          aria-label="Highlights, newest first"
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
