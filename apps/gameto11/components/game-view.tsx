"use client";
/**
 * The game on screen, cut like a TV highlight package. Every play ticks through the scoreboard
 * and the play-by-play; the best ones play out on the court, with a replay wipe between them,
 * a highlight count in the corner, and Gus's call on a lower-third strip under the court.
 * Everything reads the event log through its beats. No randomness; the same link plays (and
 * sounds) the same game.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { GameLog, PlayByPlay, Side } from "@dwl/gameto11-engine";
import { buildBeats } from "@/lib/beats";
import { callClips, calloutParts, callText } from "@/lib/callouts";
import { lineSoFar, pickHighlights, REEL_LENGTH, startsAtTop, timeline } from "@/lib/highlights";
import type { Kit } from "@/lib/colors";
import { crowdLevel, cuesFor } from "@/lib/sound-cues";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { useSound } from "@/lib/use-sound";
import { hush, preloadClips, say } from "@/lib/voice";
import { Scoreboard } from "./scoreboard";
import { Stage, type StagePlayer } from "./stage";

/**
 * Setup, move, result: long enough to follow the play, and the result holds while Gus calls it.
 * Players glide between them (components/stage.tsx), so nothing jumps.
 */
const PHASE_MS = [520, 620, 750];
/** The check at the top of the key, before the dribble to the spot (phase 0). */
const CHECK_MS = 380;
const END_MS = [0, 0, 1200];
/**
 * Between highlights the scores in between land one at a time behind the replay wipe: a break
 * of about a second, each basket long enough to see the scoreboard tick. The strip under the
 * court holds one line for the whole break.
 */
const tickMs = (ticks: number) => (ticks === 1 ? 650 : Math.max(180, 1000 / ticks));

const other = (s: Side): Side => (s === "a" ? "b" : "a");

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
  const all = useMemo(() => buildBeats(log, pbp), [log, pbp]);
  const hops = useMemo(() => ({ a: players.a.body, b: players.b.body }), [players]);
  const reel = useMemo(() => pickHighlights(all, REEL_LENGTH, hops), [all, hops]);
  const steps = useMemo(() => timeline(all, reel), [all, reel]);
  const total = steps.length;
  const [step, setStep] = useState(0);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [playing, setPlaying] = useState(true);
  const [spokeAt, setSpokeAt] = useState(-1);
  const audio = useSound();
  const { arena } = audio;

  const st = steps[Math.min(step, total - 1)]!;
  const tick = st.kind === "tick";
  const j = st.j;
  const phase = st.phase;
  const beat = reel[j]!;
  const isEnd = beat.kind === "end";
  const base = tick ? tickMs(st.gap) : st.check ? CHECK_MS : (isEnd ? END_MS : PHASE_MS)[phase]!;
  const ms = base / speed / (reduced ? 1.5 : 1);

  // Gus calls each highlight as it lands, and finishes before the next one starts.
  const slugs = useMemo(() => ({ a: players.a.slug, b: players.b.slug }), [players]);
  const parts = useMemo(
    () => (!tick && phase === 2 ? calloutParts(beat, hops) : null),
    [beat, tick, phase, hops],
  );
  const call = useMemo(() => parts && callText(parts, names), [parts, names]);
  const clips = useMemo(() => parts && callClips(parts, slugs), [parts, slugs]);
  // Every clip this game's calls need, loaded while the first plays run.
  useEffect(() => {
    if (!audio.voice) return;
    preloadClips(
      reel.flatMap((h) => {
        const p = calloutParts(h, hops);
        return p ? callClips(p, slugs) : [];
      }),
    );
  }, [audio.voice, reel, hops, slugs]);
  const talking = audio.voice && playing && call !== null && spokeAt !== step;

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

  const latest = st.shown >= 0 ? all[st.shown]! : null;
  const score: [number, number] = latest ? latest.score : [0, 0];
  // In a break the ball marker already shows who has it in the next highlight, so it never flickers.
  const ball: Side = !tick && phase === 2 ? beat.next : beat.off;
  const tags = beat.tags;
  const note =
    !tick && phase === 2 && tags.includes("gamePoint") && !isEnd ? "GAME POINT" : undefined;
  const listed = all.slice(0, st.shown + 1);
  const starred = useMemo(() => new Set(reel.map((h) => h.line.i)), [reel]);

  // The lower third: Gus's call and the player's line, or the latest play as it ticks by.
  const statSide: Side = isEnd
    ? beat.next
    : beat.kind === "block" || beat.kind === "turnover"
      ? other(beat.off)
      : beat.off;
  const stat = lineSoFar(all, st.shown, statSide);
  // During a break the strip holds still: what happened since the last highlight, and what's next.
  const prev: [number, number] = j > 0 ? reel[j - 1]!.score : [0, 0];
  const since: [number, number] = [beat.before[0] - prev[0], beat.before[1] - prev[1]];
  const upNext = isEnd ? "UP NEXT · FINAL" : `UP NEXT · HIGHLIGHT ${j + 1} OF ${reel.length - 1}`;
  const strip = call
    ? {
        tag: "GUS",
        main: call,
        sub: `${names[statSide].toUpperCase()} · ${stat.pts} PTS · ${stat.made}-${stat.tried} FG`,
      }
    : tick
      ? {
          tag: "▸▸",
          main:
            since[0] + since[1] === 0
              ? j === 0
                ? "Feeling each other out"
                : "Both sides come up empty"
              : `${j === 0 ? "To open" : "Since then"}: ${names.a} ${since[0]}, ${names.b} ${since[1]}`,
          sub: upNext,
        }
      : {
          tag: "LIVE",
          main: isEnd ? "That's the game!" : `${names[beat.off]} with the ball`,
          sub: `${names.a.toUpperCase()} ${score[0]} · ${names.b.toUpperCase()} ${score[1]} · GAME TO 11`,
        };

  // The arena: a crowd under the whole game, louder late and close, and a sound for each play.
  const [sa, sb] = score;
  useEffect(() => {
    if (!arena) return;
    arena.startCrowd(crowdLevel([sa, sb]));
  }, [arena, sa, sb]);
  useEffect(() => () => arena?.stopCrowd(), [arena]);
  useEffect(() => {
    if (arena && playing && !tick) arena.play(cuesFor(beat, phase, tags));
    // Each step sounds once; the beat, phase and tags all follow from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, arena]);
  useEffect(() => {
    if (!arena) return;
    if (playing) void arena.resume();
    else void arena.suspend();
  }, [arena, playing]);

  // Gus, out loud, with the arena ducked under him. The next play waits for him to finish; a
  // call isn't cut off when the game moves on, only by his next call, a pause, or leaving.
  useEffect(() => {
    if (!talking || !call) return;
    let live = true;
    void say({ text: call, clips }, speed === 2, {
      onStart: () => arena?.duck(true),
      onEnd: () => arena?.duck(false),
    }).then(() => live && setSpokeAt(step));
    return () => {
      live = false;
    };
  }, [talking, call, clips, step, speed, arena]);
  useEffect(() => {
    if (playing && audio.voice) return;
    hush();
    arena?.duck(false);
  }, [playing, audio.voice, arena]);
  useEffect(() => () => hush(), []);

  // A replay wipe opens every highlight after the first, while the plays before it tick by.
  const wipe = j > 0 && !isEnd && (tick || phase === 0);

  return (
    <section aria-label="The game" className="space-y-3">
      <Scoreboard names={names} score={score} ball={ball} kits={kits} note={note} />
      <div className="cel overflow-hidden p-0">
        {!reduced && (
          <div className="relative">
            <Stage
              beat={beat}
              phase={phase}
              ms={ms}
              players={players}
              ball={ball}
              check={(tick || !!st.check) && startsAtTop(beat)}
            />
            <span
              aria-hidden
              className="absolute left-2 top-2 rounded border-2 border-ink bg-board px-1.5 py-0.5 font-display text-[10px] tracking-wider text-board-text sm:text-xs"
            >
              {isEnd ? "FINAL" : `HIGHLIGHT ${j + 1}/${reel.length - 1}`}
            </span>
            {wipe && (
              <div
                key={`wipe-${j}`}
                aria-hidden
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                <div className="tv-wipe absolute inset-y-[-20%] flex w-3/5 items-center justify-center border-x-4 border-ink bg-hot">
                  <span className="font-display text-2xl text-ink sm:text-4xl">GAME TO 11</span>
                </div>
              </div>
            )}
          </div>
        )}
        <div aria-hidden className="flex min-h-14 items-stretch border-t-[3px] border-ink bg-board">
          <span
            className={`flex w-12 shrink-0 items-center justify-center font-display text-xs text-ink ${call ? "bg-hot" : "bg-pop"}`}
          >
            {strip.tag}
          </span>
          <div className="min-w-0 flex-1 px-2 py-1">
            <p
              key={strip.main}
              className={`font-display text-sm leading-tight text-board-text sm:text-lg ${call ? "animate-bounce-in" : ""}`}
            >
              {strip.main}
            </p>
            <p className="truncate text-[10px] font-bold tracking-wider text-board-muted sm:text-xs">
              {strip.sub}
            </p>
          </div>
        </div>
      </div>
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
        {!tick && phase === 2 ? (latest?.line.text ?? "") : ""}
      </p>
      <section aria-labelledby="pbp" className="cel p-3">
        <h2 id="pbp" className="flex items-center justify-between font-display text-sm text-ink">
          Play-by-play{" "}
          <span className="text-xs font-sans font-bold text-muted-foreground">
            with Gus Glass · ★ highlight
          </span>
        </h2>
        <ol
          className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-sm"
          aria-label="Every play, newest first"
        >
          {[...listed].reverse().map((b, k) => (
            <li
              key={b.line.i}
              className={`flex gap-2 ${k === 0 ? "font-semibold text-ink animate-bounce-in" : ""}`}
            >
              <span className="w-12 shrink-0 font-display text-xs tabular-nums text-muted-foreground">
                {b.score[0]}–{b.score[1]}
              </span>
              <span>
                {starred.has(b.line.i) && (
                  <span aria-label="highlight" className="mr-1 text-ink">
                    ★
                  </span>
                )}
                {b.line.text}
              </span>
            </li>
          ))}
          {!listed.length && <li className="text-muted-foreground">{names.a} checks the ball…</li>}
        </ol>
      </section>
    </section>
  );
}
