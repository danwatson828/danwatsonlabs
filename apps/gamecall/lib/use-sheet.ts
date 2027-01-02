"use client";

import { useEffect, useRef, useState } from "react";
import { jobs, keyOf, type Cell, type Setup, type Try } from "./sheet";
import type { FromSheet, ToSheet } from "./sheet.worker";

const MOST_WORKERS = 4;
export type Found = Record<string, Cell | Try>;

/** The card's cells, filling in as the workers finish them. */
export function useSheet(setup: Setup) {
  const [card, setCard] = useState<{ setup: Setup; found: Found }>({ setup, found: {} });
  const [failed, setFailed] = useState(false);
  const pool = useRef<Worker[]>([]);
  const id = useRef(0);

  useEffect(() => {
    const workers = Math.max(1, Math.min(MOST_WORKERS, (navigator.hardwareConcurrency || 2) - 1));
    pool.current = Array.from({ length: workers }, () => {
      const w = new Worker(new URL("./sheet.worker.ts", import.meta.url), { type: "module" });
      w.onerror = () => setFailed(true);
      return w;
    });
    return () => {
      pool.current.forEach((w) => w.terminate());
      pool.current = [];
    };
  }, []);

  useEffect(() => {
    const asked = ++id.current;
    const found: Found = {};
    let drawn = 0;
    const draw = () => {
      cancelAnimationFrame(drawn);
      drawn = requestAnimationFrame(() => setCard({ setup, found: { ...found } }));
    };
    const all = jobs();
    pool.current.forEach((w, i) => {
      w.onmessage = ({ data }: MessageEvent<FromSheet>) => {
        if (data.type === "failed") return setFailed(true);
        if (data.id !== asked) return;
        found[keyOf(data.job)] = data.found;
        draw();
      };
      const mine = all.filter((_, k) => k % pool.current.length === i);
      w.postMessage({ id: asked, setup, jobs: mine } satisfies ToSheet);
    });
    return () => cancelAnimationFrame(drawn);
  }, [setup]);

  // A new setup starts blank, so no cell is ever from the last one.
  return { found: card.setup === setup ? card.found : {}, failed };
}
const TOTAL = jobs().length;
/** The share of the card whose certainty is worked out. */
export const doneOf = (found: Found) =>
  Object.values(found).filter((c) => c.clear !== null).length / TOTAL;
