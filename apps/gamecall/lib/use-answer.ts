"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  lateWarning,
  line,
  summarize,
  toFourth,
  type BreakEven,
  type Flip,
  type Situation,
  type Summary,
  type Values,
  type Warning,
} from "@dwl/gamecall-engine";
import { league } from "./league";
import type { Endings, FromWorker, Main, ToWorker } from "./engine.worker";

export interface Shown {
  situation: Situation;
  summary: Summary;
  warning: Warning | null;
  next: Endings;
  breakEven: BreakEven | null;
  /** Null until they're first worked out, and when the call is too close to have any. */
  flips: Flip[] | null;
  /** The flips are still the last situation's: worth keeping in place, not worth pressing. */
  stale: boolean;
}

const MOST_WORKERS = 4;
/** How long the last full answer stays up while the ranges for a new one are worked out. */
const PATIENCE = 250;

interface Question {
  id: number;
  asked: number;
  situation: Situation;
  main?: Main;
  parts: Map<number, Values[]>;
}

/**
 * The answer for a possible situation. The ranges come from the workers a moment after the main
 * numbers, so those show alone only if the ranges are slow. During a drag, the question being
 * worked on is finished before the newest one is asked, so the answer keeps moving with the ball.
 * Pass null when it can't happen.
 */
export function useAnswer(situation: Situation | null) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [failed, setFailed] = useState<"main" | "draws" | null>(null);
  const pool = useRef<Worker[]>([]);
  const open = useRef<Question>(undefined);
  const waiting = useRef<Situation>(undefined);
  const count = useRef(0);

  const ask = useCallback((next: Situation) => {
    waiting.current = undefined;
    const id = ++count.current;
    open.current = { id, asked: performance.now(), situation: next, parts: new Map() };
    const state = toFourth(next, league);
    for (const w of pool.current) w.postMessage({ type: "value", id, state } satisfies ToWorker);
  }, []);

  useEffect(() => {
    const workers = Math.max(1, Math.min(MOST_WORKERS, (navigator.hardwareConcurrency || 2) - 1));

    const show = (draws: Values[] | null) => {
      const q = open.current;
      if (!q?.main) return;
      const warning = lateWarning(toFourth(q.situation, league));
      const summary = summarize(q.main.answer, draws, warning !== null);
      const { situation } = q;
      const { next, breakEven } = q.main;
      // A flip means nothing when the options can't be told apart, or in the model's weak spot.
      const flippable = !summary.close.length && !warning && summary.rows[0]!.usual === null;
      setShown((last) => ({
        situation,
        summary,
        warning,
        next,
        breakEven,
        flips: flippable ? (last?.flips ?? null) : null,
        stale: true,
      }));
      if (waiting.current) ask(waiting.current);
      else if (draws) {
        open.current = undefined;
        if (flippable)
          pool.current[0]!.postMessage({
            type: "flips",
            id: q.id,
            situation,
            line: line(situation, league),
          } satisfies ToWorker);
      }
    };
    pool.current = Array.from({ length: workers }, (_, worker) => {
      const w = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
      w.onerror = () => setFailed("main");
      w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === "failed") return setFailed((f) => (f === "main" ? f : data.part));
        if (data.type === "flips") {
          if (data.id === count.current)
            setShown((s) => s && { ...s, flips: data.flips, stale: false });
          return;
        }
        const q = open.current;
        if (!q || data.id !== q.id) return;
        if (data.type === "main") {
          q.main = data;
          setTimeout(
            () => {
              if (open.current === q && q.parts.size < workers) show(null);
            },
            Math.max(0, PATIENCE - (performance.now() - q.asked)),
          );
        } else q.parts.set(data.worker, data.values);
        if (q.main && q.parts.size === workers) {
          performance.measure("gamecall:answer", { start: q.asked, end: performance.now() });
          show([...q.parts.values()].flat());
        }
      };
      w.postMessage({ type: "start", worker, workers } satisfies ToWorker);
      return w;
    });
    return () => {
      pool.current.forEach((w) => w.terminate());
      pool.current = [];
    };
  }, [ask]);

  useEffect(() => {
    if (!situation) {
      open.current = waiting.current = undefined;
      return;
    }
    const q = open.current;
    if (q && performance.now() - q.asked < PATIENCE) waiting.current = situation;
    else ask(situation);
  }, [situation, ask]);

  return { shown, failed };
}
