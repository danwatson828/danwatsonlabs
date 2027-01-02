/// <reference lib="webworker" />
/**
 * Runs the three Monte Carlo jobs off the main thread: the 10,000-game win probability, the
 * "why" (one factor evened at a time) and the data range. Progress is real: the engine reports it.
 */
import { dataRange, whyFactors, winProbability } from "@dwl/gameto11-engine";
import type { SimMessage, SimRequest, Stage } from "./messages";

/** Games per edge. At 2,000 an edge moved about a point from seed to seed; at 5,000, half a point. */
const WHY_GAMES = 5_000;

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const send = (m: SimMessage) => ctx.postMessage(m);

ctx.onmessage = (ev: MessageEvent<SimRequest>) => {
  const { id, a, b, seed } = ev.data;
  const progress = (stage: Stage) => {
    let last = -1;
    return (done: number) => {
      // About 50 updates per stage is plenty for a progress bar.
      if (done - last < 0.02 && done < 1) return;
      last = done;
      send({ id, type: "progress", stage, done });
    };
  };
  send({ id, type: "wp", wp: winProbability(a, b, { seed, onProgress: progress("stretch") }) });
  send({
    id,
    type: "why",
    why: whyFactors(a, b, { seed, games: WHY_GAMES, onProgress: progress("shootaround") }),
  });
  send({ id, type: "range", range: dataRange(a, b, { seed, onProgress: progress("film") }) });
};
