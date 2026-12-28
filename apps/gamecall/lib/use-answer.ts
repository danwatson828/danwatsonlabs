"use client";

import { useEffect, useRef, useState } from "react";
import {
  lateWarning,
  summarize,
  toFourth,
  type Answer,
  type Situation,
  type Summary,
  type Values,
  type Warning,
} from "@dwl/gamecall-engine";
import type { FromWorker, ToWorker } from "./engine.worker";

export interface Shown {
  situation: Situation;
  summary: Summary;
  warning: Warning | null;
}

const MOST_WORKERS = 4;
/** How long the last full answer stays up while the ranges for a new one are worked out. */
const PATIENCE = 250;

/**
 * The answer for a possible situation. The ranges come from the workers a moment after the main
 * numbers, so those show alone only if the ranges are slow. Pass null when it can't happen.
 */
export function useAnswer(situation: Situation | null) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [failed, setFailed] = useState<"main" | "draws" | null>(null);
  const pool = useRef<Worker[]>([]);
  const open = useRef<{
    id: number;
    asked: number;
    situation: Situation;
    main?: Answer;
    parts: Map<number, Values[]>;
  }>(undefined);
  const count = useRef(0);

  useEffect(() => {
    const workers = Math.max(1, Math.min(MOST_WORKERS, (navigator.hardwareConcurrency || 2) - 1));

    const show = (draws: Values[] | null) => {
      const q = open.current;
      if (!q?.main) return;
      const warning = lateWarning(toFourth(q.situation));
      setShown({
        situation: q.situation,
        summary: summarize(q.main, draws, warning !== null),
        warning,
      });
    };
    pool.current = Array.from({ length: workers }, (_, worker) => {
      const w = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
      w.onerror = () => setFailed("main");
      w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === "failed") return setFailed((f) => (f === "main" ? f : data.part));
        const q = open.current;
        if (!q || data.id !== q.id) return;
        if (data.type === "main") {
          q.main = data.answer;
          setTimeout(
            () => {
              if (open.current === q && q.parts.size < workers) show(null);
            },
            Math.max(0, PATIENCE - (performance.now() - q.asked)),
          );
        } else q.parts.set(data.worker, data.values);
        if (q.main && q.parts.size === workers) {
          show([...q.parts.values()].flat());
          performance.measure("gamecall:answer", { start: q.asked, end: performance.now() });
        }
      };
      w.postMessage({ type: "start", worker, workers } satisfies ToWorker);
      return w;
    });
    return () => {
      pool.current.forEach((w) => w.terminate());
      pool.current = [];
    };
  }, []);

  useEffect(() => {
    if (!situation) {
      open.current = undefined;
      return;
    }
    const id = ++count.current;
    open.current = { id, asked: performance.now(), situation, parts: new Map() };
    const state = toFourth(situation);
    for (const w of pool.current) w.postMessage({ type: "value", id, state } satisfies ToWorker);
  }, [situation]);

  return { shown, failed };
}
